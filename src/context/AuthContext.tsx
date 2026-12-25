import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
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
import {
  clearPendingSignupDraft,
  readPendingSignupDraft,
  triggerSignupWebhook,
  type SignupProfileDetails,
} from '../services/automationService';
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
  signInWithEmail: (params: { email: string; password: string }) => Promise<boolean>;
  signUpWithEmail: (params: {
    email: string;
    password: string;
    profileDetails: SignupProfileDetails;
  }) => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<{ ok: boolean; message: string }>;
  resendVerificationEmail: () => Promise<{ ok: boolean; message: string }>;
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

  const formatAuthError = (error: unknown, fallback: string): string => {
    const code = (error as { code?: string })?.code;
    switch (code) {
      case 'auth/popup-closed-by-user':
        return 'Sign-in window was closed before completing Google authentication.';
      case 'auth/popup-blocked':
        return 'Browser blocked the Google Sign-In popup. Please allow popups and try again.';
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Invalid email address or password. Please check your credentials and try again.';
      case 'auth/email-already-in-use':
        return 'An account with this email already exists. Please switch to Sign In instead.';
      case 'auth/weak-password':
        return 'Password is too weak. Use at least 8 characters.';
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/too-many-requests':
        return 'Too many attempts. Please wait a moment and try again.';
      case 'auth/operation-not-allowed':
        return 'Email & Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → Email/Password).';
      default:
        return error instanceof Error ? error.message : fallback;
    }
  };

  const resolveUserAndSchool = useCallback(async (fbUser: FirebaseUser) => {
    setGateState('loading');
    setAuthError(null);

    try {
      // Email/Password users must verify their email before firestore.rules allows reading/creating users/{uid}
      if (!fbUser.emailVerified) {
        setAppUser(null);
        setActiveSchool(null);
        setOperationalSchool(null);
        setGateState('access_pending');
        return;
      }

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
          : fbUser.providerData?.some((p) => p.providerId === 'password')
          ? 'Email & Password'
          : fbUser.providerData?.[0]?.providerId || 'Firebase Auth';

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
              const draft = readPendingSignupDraft();
              void triggerSignupWebhook(
                fbUser,
                draft
                  ? { profileDetails: draft, profileSubmitted: true }
                  : undefined
              ).then((res) => {
                if (res.ok) clearPendingSignupDraft();
              });
              profile = newProfile;
            }
          }
        } catch {
          // No invite accessible -> continue to bootstrap check or pending self-registration
        }

        // 3. If not invited and not the bootstrap admin, create an unprivileged pending_approval profile ONCE
        //    so server-side Cloud Functions (onDocumentCreated users/{uid}) execute automatically.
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
          // If the user filled out the Sign Up tab on the login screen, send their complete
          // details to Make.com immediately; otherwise AccessPendingPage collects them.
          const draft = readPendingSignupDraft();
          if (draft?.fullName && draft.age && draft.gender && draft.phone) {
            void triggerSignupWebhook(fbUser, {
              profileDetails: draft,
              requireCompleteProfile: true,
              profileSubmitted: true,
            }).then((res) => {
              if (res.ok) clearPendingSignupDraft();
            });
          }
          profile = pendingProfile;
        }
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
      setAuthError(formatAuthError(error, 'Google Sign-In failed. Please try again.'));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signInWithEmail = useCallback(async (params: { email: string; password: string }) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, params.email.trim(), params.password);
      return true;
    } catch (error: unknown) {
      setAuthError(formatAuthError(error, 'Sign in failed. Please try again.'));
      return false;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signUpWithEmail = useCallback(
    async (params: {
      email: string;
      password: string;
      profileDetails: SignupProfileDetails;
    }) => {
      setSigningIn(true);
      setAuthError(null);
      try {
        const cleanEmail = params.email.trim().toLowerCase();
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
        const displayName = (params.profileDetails.fullName || cleanEmail.split('@')[0] || 'New User').slice(0, 120);
        try {
          await updateProfile(cred.user, { displayName });
        } catch {
          // Non-fatal
        }
        // Send verification email so the user can unlock Firestore profile access
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Non-fatal if rate-limited; user can resend on AccessPendingPage
        }
        // Immediately forward full signup details (name, age, gender, phone, etc.) to Make.com webhook
        const webhookRes = await triggerSignupWebhook(cred.user, {
          profileDetails: { ...params.profileDetails, fullName: displayName },
          requireCompleteProfile: true,
          profileSubmitted: true,
        });
        if (webhookRes.ok) {
          clearPendingSignupDraft();
        }
        return true;
      } catch (error: unknown) {
        setAuthError(formatAuthError(error, 'Account creation failed. Please try again.'));
        return false;
      } finally {
        setSigningIn(false);
      }
    },
    []
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      return { ok: false, message: 'Enter your email address first.' };
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      return {
        ok: true,
        message: `Password reset link sent to ${cleanEmail}. Check your inbox and spam folder.`,
      };
    } catch (error: unknown) {
      return {
        ok: false,
        message: formatAuthError(error, 'Unable to send password reset email.'),
      };
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) return { ok: false, message: 'You are not signed in.' };
    try {
      await sendEmailVerification(user);
      return {
        ok: true,
        message: `Verification email sent to ${user.email}. Click the link, then press "I've Verified My Email".`,
      };
    } catch (error: unknown) {
      return {
        ok: false,
        message: formatAuthError(error, 'Could not resend verification email. Please wait a moment and try again.'),
      };
    }
  }, []);

  const logout = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
  }, []);

  const refreshProfile = useCallback(async () => {
    const user = auth.currentUser ?? firebaseUser;
    if (user) {
      try {
        await user.reload();
        await user.getIdToken(true);
      } catch {
        // Non-fatal reload error
      }
      const refreshedUser = auth.currentUser ?? user;
      setFirebaseUser(refreshedUser);
      await resolveUserAndSchool(refreshedUser);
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
        void triggerSignupWebhook(firebaseUser, {
          profileDetails: {
            fullName: displayName,
            schoolName: params.schoolName.trim().slice(0, 160),
            phone: params.phone.trim().slice(0, 32),
            address: params.address.trim().slice(0, 240),
            requestedRole: 'School Administrator',
          },
          profileSubmitted: true,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `users/${firebaseUser.uid}`);
      }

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
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        resendVerificationEmail,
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
