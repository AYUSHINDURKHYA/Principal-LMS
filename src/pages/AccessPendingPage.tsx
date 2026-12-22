import React, { useState } from 'react';
import { Clock, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const AccessPendingPage: React.FC = () => {
  const { firebaseUser, gateState, logout, refreshProfile } = useAuth();
  const [checking, setChecking] = useState(false);

  const isDisabled = gateState === 'disabled';

  const handleRecheck = async () => {
    setChecking(true);
    try {
      await refreshProfile();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8">
        <div className="flex items-center gap-3 mb-5">
          <div
            className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
              isDisabled ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'
            }`}
          >
            {isDisabled ? <ShieldAlert className="w-5 h-5" /> : <Clock className="w-5 h-5" />}
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              {isDisabled ? 'Account Access Disabled' : 'School Access Pending Approval'}
            </h1>
            <p className="text-xs text-slate-500">Principal&apos;s School Management System</p>
          </div>
        </div>

        {/* Signed-in Google Profile Details */}
        {firebaseUser && (
          <div className="flex items-center gap-3 p-4 rounded-lg bg-slate-50 border border-slate-200 mb-5">
            {firebaseUser.photoURL ? (
              <img
                src={firebaseUser.photoURL}
                alt={firebaseUser.displayName || 'Google account'}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-full object-cover border border-slate-200"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-slate-900 text-white text-sm font-semibold flex items-center justify-center">
                {(firebaseUser.displayName || firebaseUser.email || 'U')[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 truncate">
                {firebaseUser.displayName || 'Authenticated Google User'}
              </div>
              <div className="text-xs text-slate-600 truncate">{firebaseUser.email}</div>
            </div>
          </div>
        )}

        <p className="text-sm text-slate-600 leading-relaxed">
          {isDisabled
            ? 'Your account has been deactivated by your School Administrator. Contact your school office if you believe this is an error.'
            : 'Your registration has been recorded with Principal’s School Management System, and your account is currently pending administrator approval. For student privacy and financial security, new accounts cannot self-assign permissions.'}
        </p>

        {!isDisabled && (
          <div className="mt-5 p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1.5">
            <div className="font-semibold text-slate-800">What happens next:</div>
            <p>
              1. Your signup details are logged automatically and a welcome email is triggered for <span className="font-mono text-slate-900">{firebaseUser?.email}</span>.
            </p>
            <p>
              2. Ask your School Administrator to assign your role under <strong>School &amp; Settings &rarr; Users &amp; Role Permissions</strong> (Principal, Teacher, or Accounts Staff).
            </p>
            <p>3. Click <strong>Check Access Again</strong> below once your email has been authorized.</p>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          {!isDisabled && (
            <button
              type="button"
              disabled={checking}
              onClick={() => void handleRecheck()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
              {checking ? 'Checking...' : 'Check Access Again'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};
