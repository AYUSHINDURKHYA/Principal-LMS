import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User as FirebaseUser } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase/config';
import { createSchoolRecord, getSchoolById } from '../services/firestoreService';
import { getDemoSchoolId, seedDemoSchoolWorkspace } from '../services/demoSeedService';
import { triggerSignupAutomation } from '../services/automationService';
import type { AppUser, School, UserInvite } from '../types/models';

export type AuthGateState =
  | 'loading'
  | 'unauthenticated'
  | 'needs_bootstrap'
  | 'access_pending'
  | 'disabled'
  | 'authorized';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  appUser: AppUser | null;
  activeSchool: School | null;
  operationalSchool: School | null;
  isDemoMode: boolean;
  gateState: AuthGateState;
  authError: string | null;
  signingIn: boolean;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  completeBootstrapSchool: (params: {
    schoolName: string;
    schoolCode: string;
    board: string;
    academicSession: string;
    address: string;
    phone: string;
    alsoSeedDemo: boolean;
  }) => Promise<void>;
  switchWorkspace: (mode: 'operational' | 'demo') => Promise<void>;
  initializeOrResetDemo: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [operationalSchool, setOperationalSchool] = useState<School | null>(null);
  const [activeSchool, setActiveSchool] = useState<School | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [gateState, setGateState] = useState<AuthGateState>('loading');
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const resolveUserAndSchool = useCallback(async (fbUser: FirebaseUser) => {
    setGateState('loading');
    setAuthError(null);

    try {
      // 1. Check existing user record in Firestore
      const userRef = doc(db, 'users', fbUser.uid);
      const userSnap = await getDoc(userRef);

      let profile: AppUser | null = null;

      const latestName = (fbUser.displayName || (fbUser.email ? fbUser.email.split('@')[0] : 'School User')).slice(0, 120);
      const latestPhoto = (fbUser.photoURL || '').slice(0, 512);
      const emailLower = (fbUser.email || '').toLowerCase();
      const registrationMethod =
        fbUser.providerData?.some((p) => p.providerId === 'google.com')
          ? 'Google Sign-In'
          : fbUser.providerData?.[0]?.providerId || 'Google Sign-In';

      if (userSnap.exists()) {
        profile = userSnap.data() as AppUser;

        // If a previously self-registered pending user now has a pending admin invite, activate via updateDoc (no duplicate create event)
        if (profile.status === 'pending_approval' && emailLower && fbUser.emailVerified) {
          try {
            const inviteRef = doc(db, 'userInvites', emailLower);
            const inviteSnap = await getDoc(inviteRef);
            if (inviteSnap.exists()) {
              const invite = inviteSnap.data() as UserInvite;
              if (invite.status === 'pending') {
                await updateDoc(userRef, {
                  schoolId: invite.schoolId,
                  schoolName: '',
                  role: invite.role,
                  status: 'active',
                  assignedClassIds: invite.assignedClassIds || [],
                  displayName: latestName,
                  photoURL: latestPhoto,
                  updatedAt: serverTimestamp(),
                });
                await updateDoc(inviteRef, {
                  status: 'accepted',
                  updatedAt: serverTimestamp(),
                });
                profile = {
                  ...profile,
                  schoolId: invite.schoolId,
                  role: invite.role,
                  status: 'active',
                  assignedClassIds: invite.assignedClassIds || [],
                  displayName: latestName,
                  photoURL: latestPhoto,
                };
              }
            }
          } catch {
            // No accessible pending invite yet; remain in pending_approval
          }
        }

        // Sync latest Google displayName & photoURL safely for existing users (updateDoc never re-triggers onDocumentCreated)
        if (latestName !== profile.displayName || latestPhoto !== (profile.photoURL || '')) {
          try {
            await updateDoc(userRef, {
              displayName: latestName,
              photoURL: latestPhoto,
              updatedAt: serverTimestamp(),
            });
            profile = { ...profile, displayName: latestName, photoURL: latestPhoto };
          } catch {
            // Non-fatal profile sync error
          }
        }
      } else if (emailLower && fbUser.emailVerified) {
        // 2. Brand-new user registration: check if admin pre-created an invite for this verified email
        try {
          const inviteRef = doc(db, 'userInvites', emailLower);
          const inviteSnap = await getDoc(inviteRef);
          if (inviteSnap.exists()) {
            const invite = inviteSnap.data() as UserInvite;
            if (invite.status === 'pending') {
              const newProfile: Omit<AppUser, 'createdAt' | 'updatedAt'> = {
                uid: fbUser.uid,
                email: emailLower,
                displayName: latestName,
                photoURL: latestPhoto,
                schoolId: invite.schoolId,
                schoolName: '',
                registrationMethod,
                role: invite.role,
                status: 'active',
                assignedClassIds: invite.assignedClassIds || [],
              };
              await setDoc(userRef, {
                ...newProfile,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              await updateDoc(inviteRef, {
                status: 'accepted',
                updatedAt: serverTimestamp(),
              });
              profile = newProfile;
            }
          }
        } catch {
          // No invite accessible -> continue to bootstrap check or pending self-registration
        }

        // 3. If not invited and not the bootstrap admin, create an unprivileged pending_approval profile ONCE
        //    and trigger the secure Vercel Serverless signup automation workflow.
        if (!profile && emailLower !== BOOTSTRAP_ADMIN_EMAIL) {
          const pendingProfile: Omit<AppUser, 'createdAt' | 'updatedAt'> = {
            uid: fbUser.uid,
            email: emailLower,
            displayName: latestName,
            photoURL: latestPhoto,
            schoolId: 'unassigned',
            schoolName: '',
            registrationMethod,
            role: 'pending',
            status: 'pending_approval',
            assignedClassIds: [],
          };
          await setDoc(userRef, {
            ...pendingProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          profile = pendingProfile;
        }
      }

      // Safely trigger Vercel /api/signup-automation (idempotent: executes once per UID; recovers interrupted signups)
      if (profile && fbUser.emailVerified) {
        void triggerSignupAutomation(fbUser);
      }

      if (!profile) {
        if (fbUser.emailVerified && emailLower === BOOTSTRAP_ADMIN_EMAIL) {
          setAppUser(null);
          setActiveSchool(null);
          setOperationalSchool(null);
          setGateState('needs_bootstrap');
          return;
        }
        setAppUser(null);
        setActiveSchool(null);
        setOperationalSchool(null);
        setGateState('access_pending');
        return;
      }

      if (profile.status === 'pending_approval' || profile.role === 'pending') {
        setAppUser(profile);
        setActiveSchool(null);
        setOperationalSchool(null);
        setGateState('access_pending');
        return;
      }

      if (profile.status !== 'active') {
        setAppUser(profile);
        setActiveSchool(null);
        setOperationalSchool(null);
        setGateState('disabled');
        return;
      }

      setAppUser(profile);
      const opSchool = await getSchoolById(profile.schoolId);
      setOperationalSchool(opSchool);

      // Restore workspace preference if demo school exists and user is admin/principal
      const preferredDemo =
        localStorage.getItem(`psms_workspace_${fbUser.uid}`) === 'demo' &&
        (profile.role === 'school_admin' || profile.role === 'principal');

      if (preferredDemo) {
        const demoSchool = await getSchoolById(getDemoSchoolId(fbUser.uid));
        if (demoSchool) {
          setActiveSchool(demoSchool);
          setIsDemoMode(true);
          setGateState('authorized');
          return;
        }
      }

      setActiveSchool(opSchool);
      setIsDemoMode(false);
      setGateState('authorized');
    } catch (error) {
      console.error('Auth resolution error:', error);
      setAuthError(error instanceof Error ? error.message : 'Unable to verify school access.');
      setGateState('access_pending');
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      if (!fbUser) {
        setAppUser(null);
        setActiveSchool(null);
        setOperationalSchool(null);
        setIsDemoMode(false);
        setGateState('unauthenticated');
        return;
      }
      void resolveUserAndSchool(fbUser);
    });
    return unsub;
  }, [resolveUserAndSchool]);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: unknown) {
      const code = (error as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Sign-in window was closed before completing Google authentication.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Browser blocked the Google Sign-In popup. Please allow popups and try again.');
      } else {
        setAuthError(error instanceof Error ? error.message : 'Google Sign-In failed. Please try again.');
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (firebaseUser) {
      await resolveUserAndSchool(firebaseUser);
    }
  }, [firebaseUser, resolveUserAndSchool]);

  const completeBootstrapSchool = useCallback(
    async (params: {
      schoolName: string;
      schoolCode: string;
      board: string;
      academicSession: string;
      address: string;
      phone: string;
      alsoSeedDemo: boolean;
    }) => {
      if (!firebaseUser || !firebaseUser.email) {
        throw new Error('Authenticated Google account is required.');
      }
      const schoolId = `sch_${Date.now().toString(36)}`;
      const displayName = (firebaseUser.displayName || 'School Administrator').slice(0, 120);

      // Step 1: Create operational school document
      await createSchoolRecord(schoolId, {
        name: params.schoolName.trim().slice(0, 160),
        code: params.schoolCode.trim().toUpperCase().slice(0, 32),
        board: params.board.trim().slice(0, 64),
        academicSession: params.academicSession.trim().slice(0, 32),
        address: params.address.trim().slice(0, 240),
        phone: params.phone.trim().slice(0, 32),
        email: firebaseUser.email.toLowerCase(),
        principalName: displayName,
        minAttendancePct: 75,
        minPassMarksPct: 40,
        consecutiveAbsenceDays: 3,
        isDemo: false,
        ownerUid: firebaseUser.uid,
      });

      // Step 2: Create bootstrap school_admin user document
      try {
        const registrationMethod =
          firebaseUser.providerData?.some((p) => p.providerId === 'google.com')
            ? 'Google Sign-In'
            : firebaseUser.providerData?.[0]?.providerId || 'Google Sign-In';
        await setDoc(doc(db, 'users', firebaseUser.uid), {
          uid: firebaseUser.uid,
          email: firebaseUser.email.toLowerCase(),
          displayName,
          photoURL: (firebaseUser.photoURL || '').slice(0, 512),
          schoolId,
          schoolName: params.schoolName.trim().slice(0, 160),
          registrationMethod,
          role: 'school_admin',
          status: 'active',
          assignedClassIds: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `users/${firebaseUser.uid}`);
      }

      // Trigger idempotent signup automation for the bootstrap School Administrator profile too
      void triggerSignupAutomation(firebaseUser);

      if (params.alsoSeedDemo) {
        await seedDemoSchoolWorkspace({
          uid: firebaseUser.uid,
          actorName: displayName,
          actorRole: 'school_admin',
        });
        localStorage.setItem(`psms_workspace_${firebaseUser.uid}`, 'demo');
      } else {
        localStorage.setItem(`psms_workspace_${firebaseUser.uid}`, 'operational');
      }

      await resolveUserAndSchool(firebaseUser);
    },
    [firebaseUser, resolveUserAndSchool]
  );

  const initializeOrResetDemo = useCallback(async () => {
    if (!firebaseUser || !appUser) return;
    if (appUser.role !== 'school_admin' && appUser.role !== 'principal') {
      throw new Error('Only School Administrator or Principal can manage the Demo School workspace.');
    }
    const demoId = await seedDemoSchoolWorkspace({
      uid: firebaseUser.uid,
      actorName: appUser.displayName,
      actorRole: appUser.role,
    });
    const demoSchool = await getSchoolById(demoId);
    if (demoSchool) {
      setActiveSchool(demoSchool);
      setIsDemoMode(true);
      localStorage.setItem(`psms_workspace_${firebaseUser.uid}`, 'demo');
    }
  }, [firebaseUser, appUser]);

  const switchWorkspace = useCallback(
    async (mode: 'operational' | 'demo') => {
      if (!firebaseUser || !appUser) return;
      if (mode === 'operational') {
        const opSchool = await getSchoolById(appUser.schoolId);
        setOperationalSchool(opSchool);
        setActiveSchool(opSchool);
        setIsDemoMode(false);
        localStorage.setItem(`psms_workspace_${firebaseUser.uid}`, 'operational');
        return;
      }

      if (appUser.role !== 'school_admin' && appUser.role !== 'principal') return;
      const demoId = getDemoSchoolId(firebaseUser.uid);
      let demoSchool = await getSchoolById(demoId);
      if (!demoSchool) {
        await seedDemoSchoolWorkspace({
          uid: firebaseUser.uid,
          actorName: appUser.displayName,
          actorRole: appUser.role,
        });
        demoSchool = await getSchoolById(demoId);
      }
      if (demoSchool) {
        setActiveSchool(demoSchool);
        setIsDemoMode(true);
        localStorage.setItem(`psms_workspace_${firebaseUser.uid}`, 'demo');
      }
    },
    [firebaseUser, appUser]
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        appUser,
        activeSchool,
        operationalSchool,
        isDemoMode,
        gateState,
        authError,
        signingIn,
        signInWithGoogle,
        logout,
        refreshProfile,
        completeBootstrapSchool,
        switchWorkspace,
        initializeOrResetDemo,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
