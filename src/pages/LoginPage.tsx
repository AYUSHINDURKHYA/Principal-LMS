import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  BookOpenCheck,
  GraduationCap,
  IndianRupee,
  Lock,
  MessageSquareWarning,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import campusHeroImg from '../assets/images/login_campus_hero_1797930551862.jpg';
import { EASE_SETTLE, SPRING_CARD, StaggerGrid, StaggerItem } from '../components/ui/VisualKit';

const CORE_CAPABILITIES = [
  { icon: Users, title: 'Staff & Leaves', detail: 'Attendance & substitutes' },
  { icon: GraduationCap, title: 'Student Insights', detail: 'Early flags & PDFs' },
  { icon: MessageSquareWarning, title: 'Parent Queries', detail: 'Deadlines & escalations' },
  { icon: IndianRupee, title: 'Fee Overview', detail: 'INR dues & receipts' },
];

export const LoginPage: React.FC = () => {
  const { signInWithGoogle, signingIn, authError } = useAuth();
  const [heroLoaded, setHeroLoaded] = useState(true);

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Left Architectural Visual Hero Panel */}
      <div className="relative lg:w-[54%] min-h-[360px] lg:min-h-screen bg-[#0B1220] text-white overflow-hidden flex flex-col justify-between p-8 sm:p-12 lg:p-16">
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
          className="absolute inset-0 bg-gradient-to-t from-[#09101E]/95 via-[#0B1220]/72 to-[#0F766E]/45"
        />
        <div aria-hidden="true" className="absolute inset-0 bg-arch-grid opacity-45" />

        {/* Brand Header */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={SPRING_CARD}
          className="relative z-10 flex items-center gap-3"
        >
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-500 to-teal-700 text-white flex items-center justify-center shadow-lg shadow-teal-950/40">
            <BookOpenCheck className="w-5 h-5" />
          </div>
          <span className="text-base sm:text-lg font-bold tracking-tight text-white">
            Principal&apos;s ERP
          </span>
        </motion.div>

        {/* Crisp Hero Copy & Glass Capability Grid */}
        <div className="relative z-10 mt-10 lg:mt-0 max-w-lg">
          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING_CARD, delay: 0.06 }}
            className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-[1.12] text-white"
          >
            Your school, at a glance.
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING_CARD, delay: 0.12 }}
            className="mt-3 text-slate-200/90 text-sm sm:text-base"
          >
            Attendance, staff, parent queries, and fees — unified in real time.
          </motion.p>

          <StaggerGrid staggerDelay={0.055} className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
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
          className="relative z-10 mt-10 flex flex-wrap items-center gap-3 text-xs text-slate-300/90"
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

      {/* Right Glassmorphic Sign-In Surface */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12 lg:p-16 relative">
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ ...SPRING_CARD, delay: 0.08 }}
          className="w-full max-w-md glass-panel rounded-3xl p-8 sm:p-10 relative overflow-hidden"
        >
          <div className="absolute inset-x-0 top-0 h-0.5 mesh-hairline" aria-hidden="true" />
          <div className="w-11 h-11 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center mb-5 shadow-xs">
            <Lock className="w-5 h-5" />
          </div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            Sign in
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Continue with your school Google account.
          </p>

          {authError && (
            <motion.div
              role="alert"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-5 p-3.5 rounded-xl bg-red-50/90 border border-red-200 text-xs text-red-800 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </motion.div>
          )}

          <motion.button
            type="button"
            disabled={signingIn}
            whileHover={{ y: -1.5 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => void signInWithGoogle()}
            className="mt-7 w-full flex items-center justify-center gap-3 px-5 py-3.5 text-sm font-semibold text-white bg-gradient-to-r from-teal-700 to-teal-600 hover:from-teal-800 hover:to-teal-700 disabled:opacity-60 rounded-xl shadow-lg shadow-teal-900/20 transition-all cursor-pointer"
          >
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
            {signingIn ? 'Signing in...' : 'Continue with Google'}
          </motion.button>

          <p className="mt-6 text-[11px] text-slate-500 text-center">
            New accounts need Admin approval before access.
          </p>
        </motion.div>
      </div>
    </div>
  );
};
