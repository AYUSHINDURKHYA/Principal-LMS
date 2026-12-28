import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Lightbulb,
  RefreshCw,
} from 'lucide-react';
import {
  fetchAiDashboardSuggestions,
  type AiFocusArea,
  type AiSuggestionsResponse,
  type SchoolMetricsPayload,
} from '../services/aiSuggestionsService';
import { EASE_SETTLE } from './ui/VisualKit';

interface DashboardAiSuggestionsProps {
  metrics: Omit<SchoolMetricsPayload, 'focusArea'>;
  canSeeFinance: boolean;
  isEmptySchool: boolean;
}

const ALL_FOCUS_OPTIONS: Array<{ id: AiFocusArea; label: string; financeOnly?: boolean }> = [
  { id: 'all', label: 'All Areas' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'academics', label: 'Academics' },
  { id: 'fees', label: 'Fees', financeOnly: true },
  { id: 'staff', label: 'Staff' },
  { id: 'complaints', label: 'Complaints' },
];

const CACHE_TTL_MS = 5 * 60 * 1000;

function readCachedSuggestions(cacheKey: string): AiSuggestionsResponse | null {
  try {
    const raw = sessionStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: AiSuggestionsResponse };
    if (
      !parsed?.savedAt ||
      Date.now() - parsed.savedAt > CACHE_TTL_MS ||
      !parsed.data ||
      !Array.isArray(parsed.data.suggestions) ||
      parsed.data.suggestions.length === 0
    ) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

function writeCachedSuggestions(cacheKey: string, data: AiSuggestionsResponse): void {
  try {
    if (data.suggestions.length === 0) return;
    sessionStorage.setItem(cacheKey, JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export const DashboardAiSuggestions: React.FC<DashboardAiSuggestionsProps> = ({
  metrics,
  canSeeFinance,
  isEmptySchool,
}) => {
  const [focusArea, setFocusArea] = useState<AiFocusArea>('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiSuggestionsResponse | null>(null);

  const metricsRef = useRef(metrics);
  metricsRef.current = metrics;

  const autoFetchedKeyRef = useRef<string | null>(null);

  const focusOptions = ALL_FOCUS_OPTIONS.filter((opt) => !opt.financeOnly || canSeeFinance);

  const schoolKey = [
    metrics.schoolName,
    metrics.selectedDate,
    canSeeFinance ? 'fin' : 'nofin',
    metrics.totalStudents,
    metrics.totalStaff,
    metrics.studentAbsentCount,
    metrics.pendingLeavesCount,
    metrics.unresolvedComplaintsCount,
    metrics.overdueFeeAccounts ?? 'na',
  ].join('|');

  const getCacheKey = useCallback(
    (targetFocus: AiFocusArea) => `plms_ai_sug_v1:${schoolKey}:${targetFocus}`,
    [schoolKey]
  );

  const handleGenerate = useCallback(
    async (targetFocus: AiFocusArea = 'all', bypassCache = true) => {
      const cacheKey = getCacheKey(targetFocus);
      if (!bypassCache) {
        const cached = readCachedSuggestions(cacheKey);
        if (cached) {
          setError(null);
          setResult(cached);
          return;
        }
      }

      setLoading(true);
      setError(null);
      try {
        const response = await fetchAiDashboardSuggestions({
          ...metricsRef.current,
          focusArea: targetFocus,
        });
        setResult(response);
        writeCachedSuggestions(cacheKey, response);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Unable to generate AI suggestions right now.'
        );
      } finally {
        setLoading(false);
      }
    },
    [getCacheKey]
  );

  // Automatically load suggestions once when the school has real data (cached for 5 min)
  useEffect(() => {
    if (isEmptySchool) {
      autoFetchedKeyRef.current = null;
      return;
    }
    const autoKey = `${schoolKey}:${focusArea}`;
    if (autoFetchedKeyRef.current === autoKey) return;
    autoFetchedKeyRef.current = autoKey;
    void handleGenerate(focusArea, false);
  }, [isEmptySchool, schoolKey, focusArea, handleGenerate]);

  const handleFocusClick = (nextFocus: AiFocusArea) => {
    setFocusArea(nextFocus);
    if (!isEmptySchool && !loading) {
      autoFetchedKeyRef.current = `${schoolKey}:${nextFocus}`;
      void handleGenerate(nextFocus, false);
    }
  };

  const priorityLabel = (priority: 'high' | 'medium' | 'low') => {
    if (priority === 'high') {
      return {
        text: 'High priority',
        className: 'text-red-700',
        icon: <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />,
      };
    }
    if (priority === 'low') {
      return {
        text: 'Low priority',
        className: 'text-emerald-700',
        icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />,
      };
    }
    return {
      text: 'Medium priority',
      className: 'text-amber-700',
      icon: <Lightbulb className="w-3.5 h-3.5 text-amber-600 shrink-0" />,
    };
  };

  const generatedTimeLabel = result?.generatedAt
    ? new Date(result.generatedAt).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  return (
    <section
      aria-label="AI Operational Suggestions"
      className="surface-card rounded-2xl overflow-hidden"
    >
      <div className="px-4 sm:px-5 py-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <Lightbulb className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 leading-tight">
                AI Suggestions
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
                Action priorities from today&apos;s school totals
                <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                <span>No student names sent</span>
                {generatedTimeLabel && (
                  <>
                    <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                    <span className="tabular-nums">Updated {generatedTimeLabel}</span>
                  </>
                )}
              </p>
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={loading || isEmptySchool}
          onClick={() => void handleGenerate(focusArea, true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[40px] sm:min-h-[36px] cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Analyzing...' : result ? 'Refresh Suggestions' : 'Get AI Suggestions'}
        </button>
      </div>

      {/* Focus Area Filter Controls */}
      <div className="px-4 sm:px-5 py-2.5 border-b border-slate-200/70 bg-slate-50/55 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <span className="text-[11px] font-medium text-slate-500 shrink-0 mr-1">Focus:</span>
        {focusOptions.map((opt) => {
          const active = focusArea === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={loading || isEmptySchool}
              onClick={() => handleFocusClick(opt.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                active
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Body States */}
      <div className="p-4 sm:p-5">
        {isEmptySchool ? (
          <p className="text-xs text-slate-600 leading-relaxed">
            No student or staff records found for this school yet. Add your students and staff in the Students and Staff modules to unlock tailored AI suggestions.
          </p>
        ) : error ? (
          <div
            role="alert"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-red-50/80 border border-red-200/80 text-xs text-red-900"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void handleGenerate(focusArea, true)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-800 bg-white border border-red-200 hover:bg-red-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : loading ? (
          <div className="space-y-3" aria-busy="true" aria-label="Generating suggestions">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="space-y-2 py-2">
                <div className="h-3 w-32 rounded skeleton-shimmer" />
                <div className="h-4 w-3/4 rounded skeleton-shimmer" />
                <div className="h-3 w-1/2 rounded skeleton-shimmer" />
              </div>
            ))}
          </div>
        ) : !result ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
            <p className="leading-relaxed max-w-2xl">
              Review your current attendance, academic flags, staff leaves, complaints
              {canSeeFinance ? ', and INR fee dues' : ''} to get 3–5 prioritized next steps linked directly to each module.
            </p>
            <button
              type="button"
              onClick={() => void handleGenerate(focusArea, true)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Generate now
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : result.suggestions.length === 0 ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
            <p className="leading-relaxed">
              No suggestions were returned for this view. Click Retry to generate a fresh set of priorities.
            </p>
            <button
              type="button"
              onClick={() => void handleGenerate(focusArea, true)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : (
          <motion.div
            key={result.generatedAt}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: EASE_SETTLE }}
            className="space-y-4"
          >
            {result.summary && (
              <p className="text-xs sm:text-sm font-medium text-slate-800 leading-relaxed">
                {result.summary}
              </p>
            )}

            <div className="divide-y divide-slate-200/75 border-t border-slate-200/75">
              {result.suggestions.map((item) => {
                const pri = priorityLabel(item.priority);
                return (
                  <div
                    key={item.id}
                    className="py-3.5 first:pt-3.5 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 text-[11px] font-medium">
                        <span className={`inline-flex items-center gap-1 font-semibold ${pri.className}`}>
                          {pri.icon}
                          {pri.text}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="text-slate-500">{item.area}</span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-600 leading-relaxed">{item.action}</p>
                      <p className="text-[11px] text-slate-500">
                        Expected outcome: <span className="text-slate-700 font-medium">{item.expectedImpact}</span>
                      </p>
                    </div>
                    <Link
                      to={item.linkPath}
                      className="inline-flex items-center justify-center sm:justify-start gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50/90 hover:bg-teal-100 rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[38px] sm:min-h-[34px]"
                    >
                      Open
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </div>
    </section>
  );
};
