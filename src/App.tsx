/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { BRAND_LOGO_URL, BRAND_NAME, BRAND_TAGLINE } from './constants/branding';
import { BrandIntroSplash, INTRO_STORAGE_PREFIX } from './components/BrandIntroSplash';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SchoolDataProvider } from './context/SchoolDataContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/Toast';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { AccessPendingPage } from './pages/AccessPendingPage';
import { BootstrapSetupPage } from './pages/BootstrapSetupPage';
import { DashboardPage } from './pages/DashboardPage';
import { StaffManagementPage } from './pages/StaffManagementPage';
import { StudentsPage } from './pages/StudentsPage';
import { ComplaintsPage } from './pages/ComplaintsPage';
import { FeesPage } from './pages/FeesPage';
import { SettingsPage } from './pages/SettingsPage';
import { Campus3DPage } from './pages/Campus3DPage';
import type { UserRole } from './types/models';

const RoleGuard: React.FC<{ allowedRoles: UserRole[]; children: React.ReactNode }> = ({
  allowedRoles,
  children,
}) => {
  const { appUser } = useAuth();
  if (!appUser || !allowedRoles.includes(appUser.role)) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
};

const AuthenticatedRoutes: React.FC = () => {
  const { gateState, appUser, activeSchool, isDemoMode } = useAuth();

  // Clear per-session intro flags on sign-out so every fresh login replays the intro animation
  useEffect(() => {
    if (gateState === 'unauthenticated' && typeof window !== 'undefined') {
      try {
        for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
          const key = sessionStorage.key(i);
          if (key && (key.startsWith(INTRO_STORAGE_PREFIX) || key.startsWith('scolvya_intro_seen_v1:'))) {
            sessionStorage.removeItem(key);
          }
        }
      } catch {
        // Ignore sessionStorage errors
      }
    }
  }, [gateState]);

  if (gateState === 'loading') {
    return (
      <div className="min-h-screen bg-[#F3F6FA] flex flex-col items-center justify-center gap-4 px-4">
        <div className="h-20 rounded-2xl bg-white px-5 py-2.5 flex items-center justify-center shadow-md border border-slate-200/80">
          <img
            src={BRAND_LOGO_URL}
            alt={`${BRAND_NAME} logo`}
            className="h-full w-auto object-contain"
          />
        </div>
        <div className="flex flex-col items-center gap-2">
          <p className="text-[11px] font-bold tracking-[0.14em] text-[#001845] font-display">
            {BRAND_TAGLINE}
          </p>
          <div className="w-32 h-1 bg-slate-200 rounded-full overflow-hidden">
            <div className="h-full w-1/2 bg-teal-600 rounded-full animate-pulse" />
          </div>
          <p className="text-xs font-medium text-slate-500">Loading your school workspace...</p>
        </div>
      </div>
    );
  }

  if (gateState === 'unauthenticated') {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  if (gateState === 'needs_bootstrap') {
    return <BootstrapSetupPage />;
  }

  if (gateState === 'access_pending' || gateState === 'disabled') {
    return <AccessPendingPage />;
  }

  return (
    <>
      {appUser && activeSchool && (
        <BrandIntroSplash
          uid={appUser.uid}
          schoolId={activeSchool.id}
          schoolName={activeSchool.name}
          academicSession={activeSchool.academicSession}
          displayName={appUser.displayName}
          role={appUser.role}
          isDemo={isDemoMode}
        />
      )}
      <Routes>
        <Route path="/campus-3d" element={<Campus3DPage />} />
      <Route
        path="*"
        element={
          <Layout>
            <Routes>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route
                path="/staff"
                element={
                  <RoleGuard allowedRoles={['school_admin', 'principal', 'teacher']}>
                    <StaffManagementPage />
                  </RoleGuard>
                }
              />
              <Route
                path="/students"
                element={
                  <RoleGuard allowedRoles={['school_admin', 'principal', 'teacher']}>
                    <StudentsPage />
                  </RoleGuard>
                }
              />
              <Route
                path="/complaints"
                element={
                  <RoleGuard allowedRoles={['school_admin', 'principal', 'teacher', 'accounts_staff']}>
                    <ComplaintsPage />
                  </RoleGuard>
                }
              />
              <Route
                path="/fees"
                element={
                  <RoleGuard allowedRoles={['school_admin', 'principal', 'accounts_staff']}>
                    <FeesPage />
                  </RoleGuard>
                }
              />
              <Route
                path="/settings"
                element={
                  <RoleGuard allowedRoles={['school_admin', 'principal']}>
                    <SettingsPage />
                  </RoleGuard>
                }
              />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </Layout>
        }
      />
    </Routes>
    </>
  );
};

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <ToastProvider>
          <AuthProvider>
            <SchoolDataProvider>
              <BrowserRouter>
                <AuthenticatedRoutes />
              </BrowserRouter>
            </SchoolDataProvider>
          </AuthProvider>
        </ToastProvider>
      </ErrorBoundary>
    </MotionConfig>
  );
}
