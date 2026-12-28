import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  LogOut,
  MailCheck,
  RefreshCw,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  clearPendingSignupDraft,
  fetchSignupProfileStatus,
  readPendingSignupDraft,
  triggerSignupWebhook,
} from '../services/automationService';

const GENDER_OPTIONS = ['Male', 'Female', 'Other', 'Prefer not to say'] as const;
const ROLE_OPTIONS = [
  'Teacher',
  'Principal',
  'School Administrator',
  'Accounts Staff',
  'Parent / Guardian',
  'Student',
  'Other',
] as const;

export const AccessPendingPage: React.FC = () => {
  const {
    firebaseUser,
    gateState,
    logout,
    refreshProfile,
    resendVerificationEmail,
    switchToCreateNewSchool,
  } = useAuth();
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const [loadingStatus, setLoadingStatus] = useState(true);
  const [profileSubmitted, setProfileSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState('');
  const [phone, setPhone] = useState('');
  const [requestedRole, setRequestedRole] = useState('Teacher');
  const [department, setDepartment] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [city, setCity] = useState('');
  const [notes, setNotes] = useState('');
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);

  const isDisabled = gateState === 'disabled';

  useEffect(() => {
    if (!firebaseUser) return;
    const draft = readPendingSignupDraft();
    setFullName((prev) => prev || draft?.fullName || firebaseUser.displayName || '');
    if (draft?.age) setAge((prev) => prev || String(draft.age));
    if (draft?.gender) setGender((prev) => prev || draft.gender || '');
    if (draft?.phone) setPhone((prev) => prev || draft.phone || '');
    if (draft?.requestedRole) setRequestedRole(draft.requestedRole);
    if (draft?.department) setDepartment((prev) => prev || draft.department || '');
    if (draft?.schoolName) setSchoolName((prev) => prev || draft.schoolName || '');
    if (draft?.city) setCity((prev) => prev || draft.city || '');
    if (draft?.notes) setNotes((prev) => prev || draft.notes || '');

    if (isDisabled) {
      setLoadingStatus(false);
      return;
    }

    let cancelled = false;
    (async () => {
      const status = await fetchSignupProfileStatus(firebaseUser);
      if (cancelled) return;
      if (
        status?.profileSubmitted &&
        (status.webhookStatus === 'completed' || status.webhookStatus === 'processing')
      ) {
        if (status.webhookStatus === 'completed') clearPendingSignupDraft();
        setProfileSubmitted(true);
      }
      setLoadingStatus(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [firebaseUser, isDisabled]);

  const handleRecheck = async () => {
    setChecking(true);
    try {
      await refreshProfile();
    } finally {
      setChecking(false);
    }
  };

  const handleResendVerification = async () => {
    setResending(true);
    setVerifyMessage(null);
    try {
      const res = await resendVerificationEmail();
      setVerifyMessage({ ok: res.ok, text: res.message });
    } finally {
      setResending(false);
    }
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;

    const trimmedName = fullName.trim();
    const numericAge = Number(age);
    const trimmedPhone = phone.trim();

    if (trimmedName.length < 2) {
      setFormError('Please enter your full name.');
      return;
    }
    if (!Number.isInteger(numericAge) || numericAge < 5 || numericAge > 120) {
      setFormError('Please enter a valid age between 5 and 120.');
      return;
    }
    if (!gender) {
      setFormError('Please select your gender.');
      return;
    }
    if (!/^[0-9+\-()\s]{6,32}$/.test(trimmedPhone)) {
      setFormError('Please enter a valid phone number.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    setSubmitNotice(null);

    try {
      const result = await triggerSignupWebhook(firebaseUser, {
        profileDetails: {
          fullName: trimmedName,
          age: numericAge,
          gender,
          phone: trimmedPhone,
          requestedRole,
          department: department.trim(),
          schoolName: schoolName.trim(),
          city: city.trim(),
          notes: notes.trim(),
        },
        requireCompleteProfile: true,
        profileSubmitted: true,
      });

      if (!result.ok) {
        setFormError(
          result.error ||
            'Could not submit your registration details right now. Please try again.'
        );
        return;
      }

      clearPendingSignupDraft();
      setProfileSubmitted(true);
      setSubmitNotice(
        'Your registration details have been submitted successfully and sent for administrator review.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-3.5 sm:p-6 safe-pb">
      <div className="max-w-xl w-full bg-white border border-slate-200 rounded-2xl p-4 sm:p-8 shadow-xs">
        <div className="flex items-center gap-3 mb-5">
          <div
            className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
              isDisabled
                ? 'bg-red-50 text-red-700'
                : profileSubmitted
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-teal-50 text-teal-700'
            }`}
          >
            {isDisabled ? (
              <ShieldAlert className="w-5 h-5" />
            ) : profileSubmitted ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : (
              <Clock className="w-5 h-5" />
            )}
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              {isDisabled
                ? 'Account Access Disabled'
                : profileSubmitted
                ? 'Registration Submitted — Pending Approval'
                : 'Complete Your First-Time Signup'}
            </h1>
            <p className="text-xs font-semibold tracking-wide text-slate-500">
              SCOLVYA · LESS CHASING MORE LEADING
            </p>
          </div>
        </div>

        {/* Signed-in Google Profile Details */}
        {firebaseUser && (
          <div className="flex items-center gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200 mb-5">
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

        {/* Email Verification Notice for Email & Password signups */}
        {firebaseUser && !firebaseUser.emailVerified && !isDisabled && (
          <div className="mb-5 p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2.5">
            <div className="flex items-start gap-2 font-semibold">
              <MailCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>Verify your email address to activate your account</span>
            </div>
            <p className="text-amber-900 leading-relaxed">
              We sent a verification link to{' '}
              <span className="font-display tabular-nums font-semibold">{firebaseUser.email}</span>. Click that link,
              then press <strong>I&apos;ve Verified My Email</strong> below.
            </p>
            {verifyMessage && (
              <div
                className={`p-2 rounded border text-[11px] ${
                  verifyMessage.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                {verifyMessage.text}
              </div>
            )}
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
              <button
                type="button"
                disabled={checking}
                onClick={() => void handleRecheck()}
                className="w-full sm:w-auto min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 font-semibold text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
                {checking ? 'Checking...' : "I've Verified My Email"}
              </button>
              <button
                type="button"
                disabled={resending}
                onClick={() => void handleResendVerification()}
                className="w-full sm:w-auto min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 font-medium text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {resending ? 'Sending...' : 'Resend Verification Email'}
              </button>
            </div>
          </div>
        )}

        {isDisabled ? (
          <p className="text-sm text-slate-600 leading-relaxed">
            Your account has been deactivated by your School Administrator. Contact your school
            office if you believe this is an error.
          </p>
        ) : loadingStatus ? (
          <div className="py-8 text-center text-xs text-slate-500">
            Checking your registration status...
          </div>
        ) : !profileSubmitted ? (
          <form onSubmit={handleProfileSubmit} className="space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              Please fill in your profile details below to complete your signup. All details are
              sent automatically to the school administrator via Make.com for approval.
            </p>

            {formError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Age *</label>
                <input
                  type="number"
                  required
                  min={5}
                  max={120}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="e.g. 28"
                  className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Gender *</label>
                <select
                  required
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                >
                  <option value="">Select gender</option>
                  {GENDER_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  maxLength={32}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. +91 98765 43210"
                  className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Role / Designation
                </label>
                <select
                  value={requestedRole}
                  onChange={(e) => setRequestedRole(e.target.value)}
                  className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                >
                  {ROLE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setShowOptionalDetails((v) => !v)}
                  aria-expanded={showOptionalDetails}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
                >
                  <span>Add optional details (school, dept, city, notes)</span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 transition-transform ${
                      showOptionalDetails ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </div>

              {showOptionalDetails && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      School / Institution Name
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={schoolName}
                      onChange={(e) => setSchoolName(e.target.value)}
                      placeholder="Optional"
                      className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Department / Subject
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="e.g. Mathematics"
                      className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      City / Location
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. Indore, Madhya Pradesh"
                      className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Additional Information / Notes
                    </label>
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Any additional information for your School Administrator (optional)"
                      className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700 resize-none"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="pt-2 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3">
              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <Send className="w-4 h-4" />
                {submitting ? 'Submitting Details...' : 'Submit Registration'}
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </form>
        ) : (
          <>
            {submitNotice && (
              <div className="mb-4 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                {submitNotice}
              </div>
            )}
            <p className="text-sm text-slate-600 leading-relaxed">
              Your registration has been recorded and your profile details were sent to your
              School Administrator for review. For student privacy and financial security, new
              accounts cannot self-assign permissions.
            </p>
            <div className="mt-5 p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1.5">
              <div className="font-semibold text-slate-800">What happens next:</div>
              <p>
                1. Ask your School Administrator to assign your role under{' '}
                <strong>School &amp; Settings &rarr; Users &amp; Role Permissions</strong>{' '}
                (Principal, Teacher, or Accounts Staff) for{' '}
                <span className="font-display tabular-nums text-slate-900">{firebaseUser?.email}</span>.
              </p>
              <p>
                2. Click <strong>Check Access Again</strong> below once your email has been
                authorized.
              </p>
            </div>
          </>
        )}

        {(isDisabled || (!loadingStatus && profileSubmitted)) && (
          <div className="mt-6 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3">
            {!isDisabled && (
              <button
                type="button"
                disabled={checking}
                onClick={() => void handleRecheck()}
                className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
                {checking ? 'Checking...' : 'Check Access Again'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        )}
        {firebaseUser?.emailVerified && !isDisabled && (
          <div className="mt-5 pt-4 border-t border-slate-100 text-center">
            <button
              type="button"
              onClick={switchToCreateNewSchool}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800 hover:text-teal-900 transition-colors cursor-pointer"
            >
              <Building2 className="w-3.5 h-3.5" />
              Create your own separate school workspace instead
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
