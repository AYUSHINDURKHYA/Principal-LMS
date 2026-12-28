import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

export const EASE_SETTLE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.75,
};

export const SPRING_CARD = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 26,
  mass: 0.85,
};

/** Smooth page entrance wrapper (compositor-only: opacity + transform) */
export const MotionPage: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <motion.div
    initial={{ opacity: 0, y: 12 }}
    animate={{ opacity: 1, y: 0 }}
    transition={SPRING_CARD}
    className={className}
  >
    {children}
  </motion.div>
);

/** Staggered grid wrapper with spring card entrances */
export const StaggerGrid: React.FC<{
  children: React.ReactNode;
  className?: string;
  staggerDelay?: number;
}> = ({ children, className = '', staggerDelay = 0.045 }) => (
  <motion.div
    initial="hidden"
    animate="visible"
    variants={{
      hidden: {},
      visible: {
        transition: { staggerChildren: staggerDelay },
      },
    }}
    className={className}
  >
    {children}
  </motion.div>
);

export const StaggerItem: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <motion.div
    variants={{
      hidden: { opacity: 0, y: 14, scale: 0.985 },
      visible: { opacity: 1, y: 0, scale: 1, transition: SPRING_CARD },
    }}
    className={className}
  >
    {children}
  </motion.div>
);

export interface AnimatedTabOption<T extends string> {
  key: T;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  badge?: number;
}

/** Fluid segmented tabs with shared-element layoutId spring indicator */
export function AnimatedTabs<T extends string>({
  tabs,
  activeKey,
  onChange,
  layoutId,
  variant = 'navy',
  className = '',
}: {
  tabs: AnimatedTabOption<T>[];
  activeKey: T;
  onChange: (key: T) => void;
  layoutId: string;
  variant?: 'navy' | 'white';
  className?: string;
}) {
  return (
    <div
      className={`flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap sm:overflow-visible gap-1 ${
        variant === 'white' ? 'p-1 bg-slate-100/80 border border-slate-200/70 rounded-xl' : ''
      } ${className}`}
      role="tablist"
    >
      {tabs.map((tab) => {
        const isActive = activeKey === tab.key;
        const Icon = tab.icon;
        return (
          <motion.button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            whileTap={{ scale: 0.97 }}
            onClick={() => onChange(tab.key)}
            className={`relative shrink-0 inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2.5 sm:py-2 min-h-[40px] sm:min-h-0 text-xs font-semibold rounded-xl whitespace-nowrap transition-colors cursor-pointer ${
              variant === 'white'
                ? isActive
                  ? 'text-slate-900'
                  : 'text-slate-600 hover:text-slate-900'
                : isActive
                ? 'text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={layoutId}
                transition={SPRING_SNAPPY}
                className={`absolute inset-0 rounded-xl ${
                  variant === 'white'
                    ? 'bg-white shadow-sm border border-slate-200/80'
                    : 'bg-gradient-to-r from-[#0B1220] to-[#132238] shadow-sm shadow-slate-900/20'
                }`}
              />
            )}
            {Icon && (
              <Icon
                className={`relative z-10 w-3.5 h-3.5 ${
                  isActive
                    ? variant === 'white'
                      ? 'text-teal-700'
                      : 'text-teal-300'
                    : 'text-slate-400'
                }`}
              />
            )}
            <span className="relative z-10">{tab.label}</span>
            {typeof tab.badge === 'number' && tab.badge > 0 && (
              <span
                className={`relative z-10 ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-display leading-none tabular-nums ${
                  isActive
                    ? variant === 'white'
                      ? 'bg-teal-50 text-teal-800'
                      : 'bg-teal-500/25 text-teal-200'
                    : 'bg-slate-200/80 text-slate-700'
                }`}
              >
                {tab.badge}
              </span>
            )}
          </motion.button>
        );
      })}
    </div>
  );
}

/** Smooth spring transition container for active tab panels */
export const AnimatedTabPanel: React.FC<{
  tabKey: string;
  children: React.ReactNode;
  className?: string;
}> = ({ tabKey, children, className = '' }) => (
  <AnimatePresence mode="wait">
    <motion.div
      key={tabKey}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.2, ease: EASE_SETTLE }}
      className={className}
    >
      {children}
    </motion.div>
  </AnimatePresence>
);

/** Animated numeric counter with smooth ease-out settle */
export const AnimatedNumber: React.FC<{
  value: number;
  formatter?: (val: number) => string;
  durationMs?: number;
  className?: string;
}> = ({ value, formatter, durationMs = 550, className = '' }) => {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const start = display;
    const end = value;
    if (start === end) return;
    if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(end);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = start + (end - start) * eased;
      setDisplay(current);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplay(end);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, durationMs]);

  const rounded = Math.round(display);
  return (
    <span className={`tabular-nums ${className}`}>
      {formatter ? formatter(rounded) : rounded.toLocaleString('en-IN')}
    </span>
  );
};

/** Crisp animated SVG circular progress ring / gauge */
export const RadialGauge: React.FC<{
  value: number | null;
  size?: number;
  strokeWidth?: number;
  color?: string;
  trackColor?: string;
  label?: string;
  sublabel?: string;
  dark?: boolean;
}> = ({
  value,
  size = 64,
  strokeWidth = 6,
  color = '#0D9488',
  trackColor,
  label,
  sublabel,
  dark = false,
}) => {
  const clamped = value === null ? 0 : Math.max(0, Math.min(100, value));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  const resolvedTrack = trackColor || (dark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.08)');

  return (
    <div className="flex items-center gap-2.5 sm:gap-3 w-full min-w-0">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={resolvedTrack}
            strokeWidth={strokeWidth}
          />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 0.78, ease: EASE_SETTLE }}
          />
        </svg>
        <div
          className={`absolute inset-0 flex items-center justify-center font-display text-xs font-semibold tabular-nums ${
            dark ? 'text-white' : 'text-slate-900'
          }`}
        >
          {value !== null ? `${Math.round(clamped)}%` : '—'}
        </div>
      </div>
      {(label || sublabel) && (
        <div className="min-w-0 flex-1">
          {label && (
            <div className={`text-xs font-semibold leading-tight truncate ${dark ? 'text-white' : 'text-slate-900'}`}>
              {label}
            </div>
          )}
          {sublabel && (
            <div className={`text-[11px] leading-snug mt-0.5 tabular-nums break-words ${dark ? 'text-slate-300' : 'text-slate-500'}`}>
              {sublabel}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/** Compact animated bar micro-chart for KPI cards */
export const MiniSparkBars: React.FC<{
  values: number[];
  max?: number;
  barColor?: string;
  alertColor?: string;
  alertBelow?: number;
  height?: number;
  labels?: string[];
}> = ({
  values,
  max = 100,
  barColor = '#0F766E',
  alertColor = '#DC2626',
  alertBelow,
  height = 28,
  labels,
}) => {
  const safeMax = max > 0 ? max : 100;
  return (
    <div className="flex items-end gap-1" style={{ height }} aria-hidden="true">
      {values.map((v, i) => {
        const ratio = Math.max(0.1, Math.min(1, v / safeMax));
        const isAlert = typeof alertBelow === 'number' && v > 0 && v < alertBelow;
        return (
          <div
            key={i}
            className="flex-1 flex flex-col justify-end h-full"
            title={labels?.[i] ? `${labels[i]}: ${v}%` : `${v}%`}
          >
            <motion.div
              initial={{ scaleY: 0 }}
              animate={{ scaleY: ratio }}
              transition={{ duration: 0.45, delay: i * 0.04, ease: EASE_SETTLE }}
              style={{
                originY: 1,
                backgroundColor: v === 0 ? 'rgba(148,163,184,0.28)' : isAlert ? alertColor : barColor,
                height: '100%',
              }}
              className="w-full rounded-t-[2px]"
            />
          </div>
        );
      })}
    </div>
  );
};

/** Smooth horizontal progress meter (scaleX GPU-only animation) */
export const ProgressMeter: React.FC<{
  percent: number;
  colorClass?: string;
  trackClass?: string;
  heightClass?: string;
}> = ({
  percent,
  colorClass = 'bg-teal-600',
  trackClass = 'bg-slate-200/80',
  heightClass = 'h-1.5',
}) => {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div className={`w-full rounded-full overflow-hidden ${trackClass} ${heightClass}`}>
      <motion.div
        initial={{ scaleX: 0 }}
        animate={{ scaleX: clamped / 100 }}
        transition={{ duration: 0.6, ease: EASE_SETTLE }}
        style={{ originX: 0 }}
        className={`h-full w-full rounded-full ${colorClass}`}
      />
    </div>
  );
};

/** Dark slate glass executive chart tooltip shared by Recharts visuals */
export const ModernChartTooltip: React.FC<{
  active?: boolean;
  payload?: Array<{ name?: string; value?: number | string; color?: string }>;
  label?: string;
  valueFormatter?: (val: number, name: string) => string;
}> = ({ active, payload, label, valueFormatter }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-slate-900/90 backdrop-blur-md text-white border border-white/15 rounded-xl px-3.5 py-2.5 shadow-xl text-xs">
      {label && <div className="font-semibold text-slate-200 mb-1.5">{label}</div>}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const rawVal = Number(entry.value ?? 0);
          const name = String(entry.name || '');
          return (
            <div key={idx} className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-slate-300">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color || '#14B8A6' }}
                />
                {name}
              </span>
              <span className="font-display font-semibold tabular-nums text-white">
                {valueFormatter ? valueFormatter(rawVal, name) : rawVal}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/** Primitive shimmer skeleton bar */
export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = 'h-4 w-full' }) => (
  <div className={`skeleton-shimmer rounded-lg ${className}`} aria-hidden="true" />
);

/** Full glassmorphic dashboard loading skeleton */
export const DashboardSkeleton: React.FC = () => (
  <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
    {/* Hero banner skeleton */}
    <div className="rounded-3xl bg-gradient-to-br from-[#09101E] via-[#0F172A] to-[#133238] p-6 sm:p-7 space-y-5 shadow-xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2.5 flex-1">
          <div className="h-3.5 w-32 rounded-full bg-white/10" />
          <div className="h-8 w-64 max-w-full rounded-xl bg-white/15" />
          <div className="h-4 w-80 max-w-full rounded-lg bg-white/10" />
        </div>
        <div className="flex gap-2">
          <div className="h-9 w-32 rounded-xl bg-white/10" />
          <div className="h-9 w-28 rounded-xl bg-teal-500/25" />
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="glass-dark rounded-2xl p-4 flex items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-white/12 shrink-0" />
            <div className="space-y-2 flex-1">
              <div className="h-3 w-20 rounded bg-white/15" />
              <div className="h-5 w-16 rounded bg-white/20" />
            </div>
          </div>
        ))}
      </div>
    </div>

    {/* KPI row skeleton */}
    <div className="grid grid-cols-1 min-[460px]:grid-cols-2 xl:grid-cols-4 gap-4">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="surface-card rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <SkeletonBlock className="h-3 w-24" />
            <SkeletonBlock className="h-8 w-8 rounded-xl" />
          </div>
          <SkeletonBlock className="h-7 w-20" />
          <SkeletonBlock className="h-2 w-full rounded-full" />
        </div>
      ))}
    </div>

    {/* Charts row skeleton */}
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div className="surface-card rounded-2xl p-5 lg:col-span-2 space-y-4">
        <div className="flex items-center justify-between">
          <SkeletonBlock className="h-4 w-44" />
          <SkeletonBlock className="h-6 w-20 rounded-lg" />
        </div>
        <div className="h-56 flex items-end gap-3 pt-4">
          {[55, 78, 64, 90, 72, 84, 60].map((h, i) => (
            <div key={i} className="flex-1 skeleton-shimmer rounded-t-lg" style={{ height: `${h}%` }} />
          ))}
        </div>
      </div>
      <div className="surface-card rounded-2xl p-5 space-y-3.5">
        <SkeletonBlock className="h-4 w-36" />
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="p-3 rounded-xl bg-slate-50/80 border border-slate-100 space-y-2">
            <SkeletonBlock className="h-3 w-28" />
            <SkeletonBlock className="h-3.5 w-full" />
          </div>
        ))}
      </div>
    </div>
  </div>
);

/** Reusable module table/cards loading skeleton */
export const ModuleSkeleton: React.FC<{ cards?: number; rows?: number }> = ({
  cards = 4,
  rows = 5,
}) => {
  const gridColsClass =
    cards >= 5
      ? 'xl:grid-cols-4 2xl:grid-cols-5'
      : cards === 3
      ? 'lg:grid-cols-3'
      : cards === 2
      ? 'lg:grid-cols-2'
      : 'xl:grid-cols-4';
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading module data">
      <div className={`grid grid-cols-1 min-[480px]:grid-cols-2 ${gridColsClass} gap-4`}>
        {Array.from({ length: cards }).map((_, i) => (
        <div key={i} className="surface-card rounded-2xl p-4 space-y-3">
          <SkeletonBlock className="h-3 w-24" />
          <SkeletonBlock className="h-7 w-16" />
          <SkeletonBlock className="h-2.5 w-28" />
        </div>
      ))}
    </div>
    <div className="surface-card rounded-2xl p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-200/70">
        <SkeletonBlock className="h-8 w-56 rounded-xl" />
        <SkeletonBlock className="h-8 w-28 rounded-xl" />
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 py-2.5">
          <SkeletonBlock className="h-9 w-9 rounded-xl shrink-0" />
          <div className="flex-1 space-y-1.5">
            <SkeletonBlock className="h-3.5 w-48 max-w-[60%]" />
            <SkeletonBlock className="h-2.5 w-32 max-w-[40%]" />
          </div>
          <SkeletonBlock className="h-6 w-20 rounded-lg hidden sm:block" />
          <SkeletonBlock className="h-8 w-24 rounded-xl" />
        </div>
      ))}
    </div>
  </div>
  );
};
