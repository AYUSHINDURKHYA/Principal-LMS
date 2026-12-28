import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  GraduationCap,
  IndianRupee,
  Lock,
  LogIn,
  MessageSquareWarning,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { savePendingSignupDraft } from '../services/automationService';
import { BRAND_LOGO_URL, BRAND_NAME, BRAND_TAGLINE } from '../constants/branding';
import campusHeroImg from '../assets/images/login_campus_hero_1797930551862.jpg';
import { EASE_SETTLE, SPRING_CARD, StaggerGrid, StaggerItem } from '../components/ui/VisualKit';

const CORE_CAPABILITIES = [
  { icon: Users, title: 'Staff & Leaves', detail: 'Attendance & substitutes' },
  { icon: GraduationCap, title: 'Student Insights', detail: 'Early flags & PDFs' },
  { icon: MessageSquareWarning, title: 'Parent Queries', detail: 'Deadlines & escalations' },
  { icon: IndianRupee, title: 'Fee Overview', detail: 'INR dues & receipts' },
];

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

const GoogleIcon: React.FC = () => (
  <svg className="w-4 h-4 bg-white rounded-full p-0.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
    />
  </svg>
);

export const LoginPage: React.FC = () => {
  const { signInWithGoogle, signInWithEmail, signUpWithEmail, sendPasswordReset, signingIn, authError } =
    useAuth();
  const [heroLoaded, setHeroLoaded] = useState(true);
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [formError, setFormError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [showSignInPass, setShowSignInPass] = useState(false);
  const [showSignUpPass, setShowSignUpPass] = useState(false);
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);

  // Sign In fields
  const [signInEmail, setSignInEmail] = useState('');
  const [signInPassword, setSignInPassword] = useState('');

  // Sign Up fields
  const [fullName, setFullName] = useState('');
  const [signUpEmail, setSignUpEmail] = useState('');
  const [signUpPassword, setSignUpPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState('');
  const [phone, setPhone] = useState('');
  const [requestedRole, setRequestedRole] = useState('Teacher');
  const [schoolName, setSchoolName] = useState('');
  const [department, setDepartment] = useState('');
  const [city, setCity] = useState('');
  const [notes, setNotes] = useState('');

  const switchMode = (next: 'signin' | 'signup') => {
    setMode(next);
    setFormError(null);
    setInfoMsg(null);
  };

  const validateProfileFields = () => {
    const trimmedName = fullName.trim();
    const numericAge = Number(age);
    const trimmedPhone = phone.trim();

    if (trimmedName.length < 2) {
      setFormError('Please enter your full name.');
      return null;
    }
    if (!Number.isInteger(numericAge) || numericAge < 5 || numericAge > 120) {
      setFormError('Please enter a valid age between 5 and 120.');
      return null;
    }
    if (!gender) {
      setFormError('Please select your gender.');
      return null;
    }
    if (!/^[0-9+\-()\s]{6,32}$/.test(trimmedPhone)) {
      setFormError('Please enter a valid phone number.');
      return null;
    }

    return {
      fullName: trimmedName,
      age: numericAge,
      gender,
      phone: trimmedPhone,
      requestedRole,
      schoolName: schoolName.trim(),
      department: department.trim(),
      city: city.trim(),
      notes: notes.trim(),
    };
  };

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setInfoMsg(null);
    if (!signInEmail.trim() || !signInPassword) {
      setFormError('Please enter your email address and password.');
      return;
    }
    await signInWithEmail({ email: signInEmail, password: signInPassword });
  };

  const handleForgotPassword = async () => {
    setFormError(null);
    setInfoMsg(null);
    const res = await sendPasswordReset(signInEmail);
    if (res.ok) {
      setInfoMsg(res.message);
    } else {
      setFormError(res.message);
    }
  };

  const handleEmailSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setInfoMsg(null);

    const profileDetails = validateProfileFields();
    if (!profileDetails) return;

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(signUpEmail.trim())) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (signUpPassword.length < 8) {
      setFormError('Password must be at least 8 characters long.');
      return;
    }
    if (signUpPassword !== confirmPassword) {
      setFormError('Passwords do not match.');
      return;
    }

    savePendingSignupDraft(profileDetails);
    await signUpWithEmail({
      email: signUpEmail,
      password: signUpPassword,
      profileDetails,
    });
  };

  const handleGoogleSignUp = async () => {
    setFormError(null);
    setInfoMsg(null);
    const profileDetails = validateProfileFields();
    if (!profileDetails) return;
    savePendingSignupDraft(profileDetails);
    await signInWithGoogle();
  };

  const activeError = formError || authError;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Left Architectural Visual Hero Panel */}
      <div className="relative lg:w-[46%] lg:min-h-screen bg-[#0B1220] text-white overflow-hidden flex flex-col justify-between p-5 sm:p-10 lg:p-14">
        {heroLoaded && (
          <motion.img
            src={campusHeroImg}
            alt="Contemporary school campus courtyard in morning sunlight"
            referrerPolicy="no-referrer"
            onError={() => setHeroLoaded(false)}
            initial={{ scale: 1.06, opacity: 0.7 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 1.1, ease: EASE_SETTLE }}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#09101E]/95 via-[#0B1220]/75 to-[#0F766E]/45"
        />
        <div aria-hidden="true" className="absolute inset-0 bg-arch-grid opacity-45" />

        {/* Brand Header */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={SPRING_CARD}
          className="relative z-10 flex items-center gap-3"
        >
          <div className="h-12 sm:h-14 rounded-2xl bg-white px-3 py-1.5 flex items-center justify-center shadow-lg shadow-black/25 shrink-0 overflow-hidden">
            <img
              src={BRAND_LOGO_URL}
              alt={`${BRAND_NAME} logo`}
              className="h-full w-auto object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="text-lg sm:text-xl font-extrabold tracking-[0.08em] text-white leading-tight font-display">
              {BRAND_NAME}
            </div>
            <div className="text-[10px] sm:text-[11px] font-semibold tracking-[0.12em] text-teal-300 leading-tight mt-0.5">
              {BRAND_TAGLINE}
            </div>
          </div>
        </motion.div>

        {/* Crisp Hero Copy & Glass Capability Grid */}
        <div className="relative z-10 mt-4 sm:mt-8 lg:mt-0 max-w-lg">
          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING_CARD, delay: 0.06 }}
            className="text-2xl sm:text-4xl lg:text-[40px] font-bold tracking-tight leading-[1.14] text-white"
          >
            Your school, at a glance.
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING_CARD, delay: 0.12 }}
            className="mt-1.5 sm:mt-3 text-slate-200/90 text-xs sm:text-base"
          >
            Attendance, staff, parent queries, and fees — unified in real time.
          </motion.p>

          <StaggerGrid staggerDelay={0.055} className="hidden sm:grid mt-7 grid-cols-2 gap-3">
            {CORE_CAPABILITIES.map((item) => {
              const Icon = item.icon;
              return (
                <StaggerItem key={item.title}>
                  <motion.div
                    whileHover={{ y: -2, backgroundColor: 'rgba(255,255,255,0.14)' }}
                    className="glass-dark rounded-2xl p-3.5 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-teal-400/20 text-teal-300 flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">{item.title}</div>
                        <div className="text-[11px] text-slate-300 truncate">{item.detail}</div>
                      </div>
                    </div>
                  </motion.div>
                </StaggerItem>
              );
            })}
          </StaggerGrid>
        </div>

        {/* Footer attribution */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5, delay: 0.28 }}
          className="hidden sm:flex relative z-10 mt-8 flex-wrap items-center gap-3 text-xs text-slate-300/90"
        >
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
            Role-based access
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-teal-400" />
            Isolated school data
          </span>
        </motion.div>
      </div>

      {/* Right Glassmorphic Sign-In / Sign-Up Surface */}
      <div className="flex-1 flex items-start sm:items-center justify-center p-4 sm:p-8 lg:p-10 relative overflow-y-auto safe-pb">
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ ...SPRING_CARD, delay: 0.08 }}
          className={`w-full glass-panel rounded-2xl sm:rounded-3xl p-5 sm:p-8 relative overflow-hidden transition-all ${
            mode === 'signup' ? 'max-w-xl' : 'max-w-md'
          }`}
        >
          <div className="absolute inset-x-0 top-0 h-0.5 mesh-hairline" aria-hidden="true" />

          {/* Sign In / Sign Up Switcher */}
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 border border-slate-200 mb-5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              onClick={() => switchMode('signin')}
              className={`min-h-[40px] sm:min-h-0 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                mode === 'signin'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => switchMode('signup')}
              className={`min-h-[40px] sm:min-h-0 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                mode === 'signup'
                  ? 'bg-white text-teal-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign Up
            </button>
          </div>

          {activeError && (
            <motion.div
              role="alert"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-4 p-3 rounded-xl bg-red-50/90 border border-red-200 text-xs text-red-800 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{activeError}</span>
            </motion.div>
          )}

          {infoMsg && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {mode === 'signin' ? (
            <div className="space-y-5">
              <div>
                <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Sign in</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Sign in with your email and password or Google account.
                </p>
              </div>

              <form onSubmit={handleEmailSignIn} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={signInEmail}
                    onChange={(e) => setSignInEmail(e.target.value)}
                    placeholder="you@school.edu"
                    className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-700">Password</label>
                    <button
                      type="button"
                      onClick={() => void handleForgotPassword()}
                      className="text-[11px] font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showSignInPass ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={signInPassword}
                      onChange={(e) => setSignInPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full px-3.5 py-2.5 pr-11 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                    />
                    <button
                      type="button"
                      aria-label={showSignInPass ? 'Hide password' : 'Show password'}
                      onClick={() => setShowSignInPass((v) => !v)}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showSignInPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <motion.button
                  type="submit"
                  disabled={signingIn}
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.98 }}
                  className="w-full min-h-[44px] flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-gradient-to-r from-teal-700 to-teal-600 hover:from-teal-800 hover:to-teal-700 disabled:opacity-60 rounded-xl shadow-md shadow-teal-900/15 transition-all cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  {signingIn ? 'Signing in...' : 'Sign in'}
                </motion.button>
              </form>

              <div className="flex items-center gap-3 text-[11px] font-medium text-slate-400">
                <div className="flex-1 h-px bg-slate-200" />
                <span>OR</span>
                <div className="flex-1 h-px bg-slate-200" />
              </div>

              <button
                type="button"
                disabled={signingIn}
                onClick={() => void signInWithGoogle()}
                className="w-full min-h-[44px] flex items-center justify-center gap-2.5 px-5 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-xl transition-all cursor-pointer"
              >
                <GoogleIcon />
                Continue with Google
              </button>

              <p className="text-xs text-slate-600 text-center">
                New user?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="font-semibold text-teal-700 hover:text-teal-800 underline underline-offset-2 cursor-pointer"
                >
                  Create an account
                </button>
              </p>
            </div>
          ) : (
            <form onSubmit={handleEmailSignUp} className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                    Create an account
                  </h2>
                  <p className="text-xs text-slate-600">
                    Register with Email &amp; Password or sign up with Google.
                  </p>
                </div>
              </div>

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
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={signUpEmail}
                    onChange={(e) => setSignUpEmail(e.target.value)}
                    placeholder="you@school.edu"
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Password *
                  </label>
                  <div className="relative">
                    <input
                      type={showSignUpPass ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={signUpPassword}
                      onChange={(e) => setSignUpPassword(e.target.value)}
                      placeholder="Min. 8 characters"
                      className="w-full px-3 py-2.5 sm:py-2 pr-10 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                    />
                    <button
                      type="button"
                      aria-label={showSignUpPass ? 'Hide password' : 'Show password'}
                      onClick={() => setShowSignUpPass((v) => !v)}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showSignUpPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Confirm Password *
                  </label>
                  <input
                    type={showSignUpPass ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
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
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Gender *</label>
                  <select
                    required
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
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
                    placeholder="+91 98765 43210"
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Role / Designation
                  </label>
                  <select
                    value={requestedRole}
                    onChange={(e) => setRequestedRole(e.target.value)}
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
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
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg border border-slate-200 bg-slate-50/80 hover:bg-slate-100/80 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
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
                        School / Institution
                      </label>
                      <input
                        type="text"
                        maxLength={160}
                        value={schoolName}
                        onChange={(e) => setSchoolName(e.target.value)}
                        placeholder="Optional"
                        className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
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
                        className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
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
                        className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Additional Notes
                      </label>
                      <textarea
                        rows={2}
                        maxLength={500}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Any other information (optional)"
                        className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700 resize-none"
                      />
                    </div>
                  </>
                )}
              </div>

              <motion.button
                type="submit"
                disabled={signingIn}
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.98 }}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-gradient-to-r from-teal-700 to-teal-600 hover:from-teal-800 hover:to-teal-700 disabled:opacity-60 rounded-xl shadow-md shadow-teal-900/15 transition-all cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                {signingIn ? 'Creating account...' : 'Create Account'}
              </motion.button>

              <div className="flex items-center gap-3 text-[11px] font-medium text-slate-400">
                <div className="flex-1 h-px bg-slate-200" />
                <span>OR</span>
                <div className="flex-1 h-px bg-slate-200" />
              </div>

              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleGoogleSignUp()}
                className="w-full min-h-[44px] flex items-center justify-center gap-2.5 px-5 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-xl transition-all cursor-pointer"
              >
                <GoogleIcon />
                Sign up with Google
              </button>

              <p className="text-[11px] text-slate-500 text-center">
                Already registered?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="font-semibold text-teal-700 hover:text-teal-800 underline underline-offset-2 cursor-pointer"
                >
                  Sign in
                </button>
              </p>
            </form>
          )}
        </motion.div>
      </div>
    </div>
  );
};
