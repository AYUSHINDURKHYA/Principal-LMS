import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { BRAND_LOGO_URL, BRAND_NAME, BRAND_TAGLINE } from '../constants/branding';
import { roleLabel } from '../utils/formatters';
import type { UserRole } from '../types/models';

export const INTRO_STORAGE_PREFIX = 'scolvya_intro_seen_v2:';
const REPLAY_INTRO_EVENT = 'scolvya:replay-intro';

export function replayBrandIntro(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(REPLAY_INTRO_EVENT));
  }
}

interface BrandIntroSplashProps {
  uid: string;
  schoolId: string;
  schoolName: string;
  academicSession?: string;
  displayName?: string;
  role?: UserRole;
  isDemo?: boolean;
}

const INTRO_DURATION_MS = 10000;

export const BrandIntroSplash: React.FC<BrandIntroSplashProps> = ({
  uid,
  schoolId,
  schoolName,
  academicSession,
  displayName,
  role,
  isDemo = false,
}) => {
  const prefersReduced = useReducedMotion();
  const storageKey = `${INTRO_STORAGE_PREFIX}${uid}:${schoolId}`;

  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return sessionStorage.getItem(storageKey) !== '1';
    } catch {
      return true;
    }
  });
  const [playId, setPlayId] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(INTRO_DURATION_MS / 1000);

  const dismiss = useCallback(() => {
    setVisible(false);
    try {
      sessionStorage.setItem(storageKey, '1');
    } catch {
      // Ignore sessionStorage errors
    }
  }, [storageKey]);

  const replay = useCallback(() => {
    setSecondsLeft(INTRO_DURATION_MS / 1000);
    setPlayId((n) => n + 1);
    setVisible(true);
  }, []);

  // Re-trigger cleanly if the user switches into another school workspace
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const seen = sessionStorage.getItem(storageKey) === '1';
      if (!seen) {
        setSecondsLeft(INTRO_DURATION_MS / 1000);
        setPlayId((n) => n + 1);
        setVisible(true);
      } else {
        setVisible(false);
      }
    } catch {
      setSecondsLeft(INTRO_DURATION_MS / 1000);
      setPlayId((n) => n + 1);
      setVisible(true);
    }
  }, [storageKey]);

  // Allow on-demand replay from anywhere in the app
  useEffect(() => {
    window.addEventListener(REPLAY_INTRO_EVENT, replay);
    return () => window.removeEventListener(REPLAY_INTRO_EVENT, replay);
  }, [replay]);

  // Auto-dismiss & live countdown across the full 10 seconds
  useEffect(() => {
    if (!visible) return;
    const startedAt = Date.now();
    setSecondsLeft(INTRO_DURATION_MS / 1000);

    const interval = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((INTRO_DURATION_MS - (Date.now() - startedAt)) / 1000));
      setSecondsLeft(remaining);
    }, 250);

    const timer = window.setTimeout(() => {
      dismiss();
    }, INTRO_DURATION_MS);

    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timer);
    };
  }, [visible, playId, dismiss]);

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        dismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, dismiss]);

  const firstName = (displayName || '').trim().split(/\s+/)[0];

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key={`intro-${playId}`}
          role="dialog"
          aria-modal="true"
          aria-label={`Welcome to ${schoolName}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{
            opacity: 0,
            scale: prefersReduced ? 1 : 1.05,
            transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] },
          }}
          transition={{ duration: 0.5 }}
          className="fixed inset-0 z-[120] overflow-hidden bg-[#060C18] text-white flex flex-col items-center justify-center px-5 py-8 select-none"
        >
          {/* Ambient drifting cinema lighting across the full 10 seconds */}
          {!prefersReduced && (
            <>
              <motion.div
                aria-hidden="true"
                initial={{ opacity: 0, scale: 0.7, x: -60, y: -30 }}
                animate={{
                  opacity: [0, 0.52, 0.38, 0.5, 0.35],
                  scale: [0.7, 1.15, 1.05, 1.2, 1.05],
                  x: [-60, 20, -10, 35, 0],
                  y: [-30, 15, -5, 20, 0],
                }}
                transition={{ duration: 9.8, ease: 'easeInOut' }}
                className="pointer-events-none absolute -top-32 -left-24 w-[420px] h-[420px] sm:w-[580px] sm:h-[580px] rounded-full bg-[radial-gradient(circle,rgba(20,184,166,0.4)_0%,rgba(20,184,166,0)_70%)] blur-2xl"
              />
              <motion.div
                aria-hidden="true"
                initial={{ opacity: 0, scale: 0.7, x: 60, y: 40 }}
                animate={{
                  opacity: [0, 0.45, 0.32, 0.48, 0.3],
                  scale: [0.7, 1.2, 1.06, 1.18, 1.05],
                  x: [60, -20, 15, -25, 0],
                  y: [40, -15, 10, -10, 0],
                }}
                transition={{ duration: 9.9, ease: 'easeInOut' }}
                className="pointer-events-none absolute -bottom-36 -right-24 w-[420px] h-[420px] sm:w-[600px] sm:h-[600px] rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.34)_0%,rgba(56,189,248,0)_70%)] blur-2xl"
              />
            </>
          )}

          {/* Subtle architectural perspective grid */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-arch-grid opacity-25 [mask-image:radial-gradient(ellipse_62%_56%_at_50%_50%,#000_25%,transparent_100%)]"
          />

          {/* Dual expanding pulse rings behind logo */}
          {!prefersReduced && (
            <>
              <motion.div
                aria-hidden="true"
                initial={{ opacity: 0, scale: 0.4 }}
                animate={{ opacity: [0, 0.55, 0], scale: [0.4, 1.75, 2.3] }}
                transition={{ duration: 2.8, ease: [0.16, 1, 0.3, 1], delay: 0.3 }}
                className="pointer-events-none absolute w-48 h-48 sm:w-64 sm:h-64 rounded-full border border-teal-400/50"
              />
              <motion.div
                aria-hidden="true"
                initial={{ opacity: 0, scale: 0.45 }}
                animate={{ opacity: [0, 0.42, 0], scale: [0.45, 1.85, 2.4] }}
                transition={{ duration: 3.0, ease: [0.16, 1, 0.3, 1], delay: 4.3 }}
                className="pointer-events-none absolute w-48 h-48 sm:w-64 sm:h-64 rounded-full border border-cyan-300/45"
              />
            </>
          )}

          {/* Top Controls: Remaining countdown + Skip */}
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25, duration: 0.4 }}
            className="absolute top-4 right-4 sm:top-6 sm:right-6 z-20 flex items-center gap-2"
          >
            <span className="px-2.5 py-1.5 rounded-xl bg-white/8 border border-white/15 text-[11px] font-semibold text-teal-200 tabular-nums backdrop-blur-sm">
              {secondsLeft}s
            </span>
            <button
              type="button"
              onClick={dismiss}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white/12 hover:bg-white/22 border border-white/20 text-[11px] font-semibold text-white/95 tracking-wide transition-colors cursor-pointer backdrop-blur-sm"
            >
              <span>Skip</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </motion.div>

          {/* Main Centered 10-Second Cinema Sequence */}
          <div className="relative z-10 flex flex-col items-center text-center max-w-2xl w-full">
            {/* Act 1: SCOLVYA Logo Emblem with dual sweeping glass sheens */}
            <motion.div
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.72, y: 20 }}
              animate={
                prefersReduced
                  ? { opacity: 1 }
                  : { opacity: 1, scale: [0.72, 1.04, 1, 1.015, 1], y: [20, 0, 0, -2, 0] }
              }
              transition={
                prefersReduced
                  ? { duration: 0.5 }
                  : {
                      opacity: { duration: 0.65, ease: 'easeOut', delay: 0.2 },
                      scale: { duration: 8.5, times: [0, 0.16, 0.24, 0.65, 1], ease: [0.16, 1, 0.3, 1], delay: 0.2 },
                      y: { duration: 8.5, times: [0, 0.16, 0.24, 0.65, 1], ease: [0.16, 1, 0.3, 1], delay: 0.2 },
                    }
              }
              className="relative h-24 sm:h-28 md:h-32 rounded-3xl bg-white px-6 sm:px-8 py-3 flex items-center justify-center shadow-[0_24px_80px_-15px_rgba(20,184,166,0.5)] border border-white/80 overflow-hidden"
            >
              <img
                src={BRAND_LOGO_URL}
                alt={`${BRAND_NAME} logo`}
                loading="eager"
                decoding="sync"
                className="relative z-10 h-full w-auto object-contain"
              />
              {!prefersReduced && (
                <>
                  <motion.div
                    aria-hidden="true"
                    initial={{ x: '-140%' }}
                    animate={{ x: '220%' }}
                    transition={{ duration: 1.35, delay: 1.15, ease: [0.22, 1, 0.36, 1] }}
                    className="pointer-events-none absolute inset-y-0 w-1/2 -skew-x-20 bg-gradient-to-r from-transparent via-teal-200/60 to-transparent"
                  />
                  <motion.div
                    aria-hidden="true"
                    initial={{ x: '-140%' }}
                    animate={{ x: '220%' }}
                    transition={{ duration: 1.4, delay: 5.4, ease: [0.22, 1, 0.36, 1] }}
                    className="pointer-events-none absolute inset-y-0 w-1/2 -skew-x-20 bg-gradient-to-r from-transparent via-cyan-200/45 to-transparent"
                  />
                </>
              )}
            </motion.div>

            {/* Act 2: Tagline reveal */}
            <motion.div
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12, letterSpacing: '0.32em' }}
              animate={{ opacity: 1, y: 0, letterSpacing: '0.18em' }}
              transition={{ duration: prefersReduced ? 0.5 : 1.1, delay: prefersReduced ? 0.4 : 1.65, ease: [0.16, 1, 0.3, 1] }}
              className="mt-5 font-display text-[11px] sm:text-xs font-bold text-teal-300 uppercase"
            >
              {BRAND_TAGLINE}
            </motion.div>

            {/* Act 3: Luminous Divider Line */}
            <motion.div
              aria-hidden="true"
              initial={{ scaleX: 0, opacity: 0 }}
              animate={{ scaleX: 1, opacity: 1 }}
              transition={{ duration: prefersReduced ? 0.4 : 1.1, delay: prefersReduced ? 0.65 : 2.95, ease: [0.16, 1, 0.3, 1] }}
              className="my-5 sm:my-6 h-px w-48 sm:w-64 origin-center bg-gradient-to-r from-transparent via-teal-400 to-transparent"
            />

            {/* Act 4: Dynamic Logged-In School Name */}
            <motion.div
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: prefersReduced ? 0.6 : 1.0, delay: prefersReduced ? 0.85 : 3.9, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-2.5 w-full px-2"
            >
              <div className="inline-flex items-center gap-2 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400">
                <span>{isDemo ? 'Entering Demo Campus' : 'Welcome To'}</span>
                {academicSession && (
                  <>
                    <span className="text-teal-500">·</span>
                    <span className="text-teal-300 tabular-nums">{academicSession}</span>
                  </>
                )}
              </div>

              <h1 className="font-display text-2xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight leading-[1.15] text-white break-words">
                {schoolName}
              </h1>

              {(firstName || role) && (
                <motion.p
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: prefersReduced ? 0.5 : 0.85, delay: prefersReduced ? 1.15 : 5.5, ease: [0.16, 1, 0.3, 1] }}
                  className="text-xs sm:text-sm text-slate-300/90 pt-1"
                >
                  {firstName ? `Welcome, ${firstName}` : 'Signed in'}
                  {role ? ` · ${roleLabel(role)}` : ''}
                </motion.p>
              )}
            </motion.div>

            {/* Act 5: Subtle Workspace Highlights */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: prefersReduced ? 0.5 : 0.8, delay: prefersReduced ? 1.45 : 6.75, ease: [0.16, 1, 0.3, 1] }}
              className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[10px] sm:text-[11px] font-medium text-teal-100/75"
            >
              <span>Attendance</span>
              <span aria-hidden="true" className="text-teal-500/70">·</span>
              <span>Staff &amp; Leave</span>
              <span aria-hidden="true" className="text-teal-500/70">·</span>
              <span>Parent Queries</span>
              <span aria-hidden="true" className="text-teal-500/70">·</span>
              <span>Fees &amp; Analytics</span>
            </motion.div>

            {/* Steady 10-Second Progress Bar */}
            <div className="mt-8 sm:mt-10 w-48 sm:w-64 h-[3px] rounded-full bg-white/12 overflow-hidden">
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{
                  duration: INTRO_DURATION_MS / 1000 - 0.15,
                  ease: 'linear',
                }}
                className="h-full origin-left rounded-full bg-gradient-to-r from-teal-400 via-cyan-300 to-emerald-400"
              />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
