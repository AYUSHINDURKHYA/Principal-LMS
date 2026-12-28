import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  RotateCw,
  Server,
  ShieldCheck,
  UserPlus,
  Webhook,
  XCircle,
} from 'lucide-react';
import {
  checkSignupAutomationHealth,
  fetchSignupAutomations,
  retrySignupAutomationAction,
} from '../services/automationService';
import type {
  AutomationHealthStatus,
  AutomationTaskStatus,
  SignupAutomationRecord,
} from '../types/models';
import { formatTimestamp } from '../utils/formatters';

interface AutomationStatusSectionProps {
  schoolId: string;
  isDemoMode: boolean;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
  onInviteEmail?: (email: string) => void;
}

const statusMeta: Record<
  AutomationTaskStatus,
  { label: string; badgeClass: string; Icon: React.FC<{ className?: string }> }
> = {
  completed: {
    label: 'Completed',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Icon: CheckCircle2,
  },
  failed: {
    label: 'Failed',
    badgeClass: 'bg-red-50 text-red-800 border-red-200',
    Icon: XCircle,
  },
  processing: {
    label: 'Processing',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    Icon: RefreshCw,
  },
  pending: {
    label: 'Pending',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    Icon: Clock,
  },
};

export const AutomationStatusSection: React.FC<AutomationStatusSectionProps> = ({
  schoolId,
  isDemoMode,
  onNotify,
  onInviteEmail,
}) => {
  const [records, setRecords] = useState<SignupAutomationRecord[]>([]);
  const [health, setHealth] = useState<AutomationHealthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryingUid, setRetryingUid] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'failed'>('all');

  const loadStatus = useCallback(async () => {
    if (!schoolId || isDemoMode) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [rows, healthRes] = await Promise.all([
        fetchSignupAutomations(schoolId),
        checkSignupAutomationHealth(),
      ]);
      setRecords(rows);
      setHealth(healthRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load signup automation records.');
    } finally {
      setLoading(false);
    }
  }, [schoolId, isDemoMode]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const metrics = useMemo(() => {
    const totalSignups = records.length;
    const webhookCompleted = records.filter((r) => r.makeWebhook?.status === 'completed').length;
    const webhookFailed = records.filter((r) => r.makeWebhook?.status === 'failed').length;

    const latestRecord = records[0];
    const latestExecution =
      latestRecord?.lastExecutionAt || latestRecord?.updatedAt || latestRecord?.createdAt;

    return {
      totalSignups,
      webhookCompleted,
      webhookFailed,
      latestExecution,
    };
  }, [records]);

  const filteredRecords = useMemo(() => {
    if (statusFilter === 'completed') {
      return records.filter((r) => r.makeWebhook?.status === 'completed');
    }
    if (statusFilter === 'failed') {
      return records.filter((r) => r.makeWebhook?.status === 'failed');
    }
    return records;
  }, [records, statusFilter]);

  const handleRetry = async (uid: string) => {
    setRetryingUid(uid);
    try {
      const res = await retrySignupAutomationAction({ uid });
      if (res.makeWebhookError) {
        onNotify(`Retry finished with error — ${res.makeWebhookError}`, 'error');
      } else if (res.makeWebhookSkipped && res.makeWebhookStatus === 'completed') {
        onNotify('Webhook was already delivered for this user.');
      } else {
        onNotify('Make.com webhook delivered successfully.');
      }
      await loadStatus();
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Unable to reach the webhook retry endpoint. Verify server configuration.',
        'error'
      );
    } finally {
      setRetryingUid(null);
    }
  };

  if (isDemoMode) {
    return (
      <section className="bg-amber-50 border border-amber-200 rounded-xl p-5 text-xs text-amber-900">
        Signup Automation Status tracks real Google Sign-In registrations in your{' '}
        <strong>Operational School</strong>. Switch to your Live Operational School from the sidebar
        to monitor server-side Make.com webhook deliveries.
      </section>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Refresh */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Make.com Signup Webhook Status
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tracks server-side Make.com custom webhook deliveries triggered automatically once per
            new user profile (<code className="font-mono text-slate-700">users/&#123;uid&#125;</code>
            ). Works on Firebase Spark without Cloud Functions.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadStatus()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Total New Signups
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900">
            {metrics.totalSignups}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Unique Firebase UIDs recorded</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wide text-slate-500">
            <span>Webhook Delivered</span>
            <Webhook className="w-3.5 h-3.5 text-teal-700" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-700">
            {metrics.webhookCompleted}/{metrics.totalSignups}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Sent to Make.com webhook</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Failed Webhooks
          </div>
          <div
            className={`mt-1.5 text-2xl font-bold tabular-nums ${
              metrics.webhookFailed > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {metrics.webhookFailed}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {metrics.webhookFailed > 0 ? 'Eligible for safe retry' : 'No failed deliveries'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Latest Execution
          </div>
          <div className="mt-2 text-xs font-display tabular-nums font-semibold text-slate-900">
            {metrics.latestExecution ? formatTimestamp(metrics.latestExecution) : 'No runs yet'}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Server-side trigger timestamp</div>
        </div>
      </div>

      {/* Live Cloud Functions & Make.com Webhook Configuration Status */}
      {health && (
        <section
          className={`rounded-xl border p-4 text-xs space-y-2.5 ${
            health.deployed && health.missingRequirements.length === 0
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-sm">
              {health.deployed && health.missingRequirements.length === 0 ? (
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
              ) : (
                <Server className="w-4 h-4 text-amber-700" />
              )}
              <span>
                {health.deployed && health.missingRequirements.length === 0
                  ? 'Make.com Webhook Automation Ready'
                  : health.deployed
                  ? 'Server Online — Make.com Webhook Configuration Required'
                  : 'Make.com Webhook Server Setup Required'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-display tabular-nums text-[11px]">
              <span
                className={`px-2 py-0.5 rounded border ${
                  health.makeWebhookConfigured
                    ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                    : 'bg-white border-amber-300 text-amber-900'
                }`}
              >
                Make.com Webhook:{' '}
                {health.makeWebhookConfigured
                  ? `Configured${health.makeWebhookHost ? ` (${health.makeWebhookHost})` : ''}`
                  : 'Not Configured'}
              </span>
              {health.makeWebhookAuthConfigured && (
                <span className="px-2 py-0.5 rounded border bg-emerald-100 border-emerald-300 text-emerald-900">
                  API Key Header: Enabled
                </span>
              )}
            </div>
          </div>

          {health.missingRequirements.length > 0 && (
            <ul className="list-disc pl-5 space-y-1 text-[11px] leading-relaxed">
              {health.missingRequirements.map((req, idx) => (
                <li key={idx}>{req}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Per-Signup Execution Log Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Signup Webhook Execution Log ({filteredRecords.length})
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              One persistent record per Firebase User ID. Completed deliveries are locked against
              duplicate execution.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <label className="text-slate-600 font-medium">Filter:</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'completed' | 'failed')}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
            >
              <option value="all">All Signups ({records.length})</option>
              <option value="completed">Delivered ({metrics.webhookCompleted})</option>
              <option value="failed">Failed ({metrics.webhookFailed})</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-xs text-slate-500">
            Loading signup automation records from Firestore...
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 space-y-1">
            <div className="font-medium text-slate-700">No signup webhook records found yet.</div>
            <p>
              When a brand-new user signs up with Google, the server automatically sends the signup
              event to your Make.com webhook and records the delivery status here keyed by their
              Firebase UID.
            </p>
          </div>
        ) : (
          <>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  <th className="py-3 px-4">Registered User</th>
                  <th className="py-3 px-4">Account &amp; Timestamp</th>
                  <th className="py-3 px-4">Make.com Webhook</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filteredRecords.map((rec) => {
                  const makeStep = rec.makeWebhook || {
                    status: 'pending' as AutomationTaskStatus,
                    attempts: 0,
                  };
                  const makeMeta = statusMeta[makeStep.status] || statusMeta.pending;
                  const MakeIcon = makeMeta.Icon;
                  const canRetryMake = makeStep.status !== 'completed';
                  const isPendingUser = rec.accountStatus.toLowerCase().includes('pending');

                  return (
                    <tr key={rec.uid} className="align-top hover:bg-slate-50/70">
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900">{rec.fullName}</div>
                        <div className="text-slate-600">{rec.email}</div>
                        {(rec.age || rec.gender || rec.phone || rec.requestedRole || rec.city) && (
                          <div className="mt-1 text-[11px] text-slate-600 leading-snug">
                            {[
                              rec.age ? `Age ${rec.age}` : null,
                              rec.gender || null,
                              rec.phone || null,
                              rec.requestedRole || null,
                              rec.department || null,
                              rec.city || null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                        {rec.notes && (
                          <div className="mt-0.5 text-[11px] text-slate-500 italic line-clamp-2">
                            “{rec.notes}”
                          </div>
                        )}
                        <div className="mt-1 font-display tabular-nums text-[10px] text-slate-400">
                          UID: {rec.uid}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-800">{rec.accountStatus}</div>
                        <div className="text-[11px] text-slate-500">
                          {rec.schoolName || 'Not Assigned Yet'} · {rec.registrationMethod}
                        </div>
                        <div className="mt-1 font-display tabular-nums text-[11px] text-slate-500">
                          {rec.registrationDate} {rec.registrationTime}
                        </div>
                      </td>

                      {/* Make.com Webhook Status */}
                      <td className="py-3.5 px-4 max-w-md">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold border rounded ${makeMeta.badgeClass}`}
                          >
                            <MakeIcon className="w-3 h-3" />
                            {makeMeta.label}
                          </span>
                          <span className="text-[10px] text-slate-400 font-display tabular-nums">
                            ({makeStep.attempts || 0} att.)
                          </span>
                        </div>
                        {makeStep.details && !makeStep.errorMessage && (
                          <div className="mt-1 text-[11px] text-slate-500">
                            {makeStep.details}
                          </div>
                        )}
                        {makeStep.errorMessage && (
                          <div className="mt-1.5 p-2 rounded bg-red-50 border border-red-200 text-[11px] text-red-800 break-words">
                            {makeStep.errorMessage}
                          </div>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap space-y-1.5">
                        {canRetryMake && (
                          <div>
                            <button
                              type="button"
                              disabled={retryingUid !== null}
                              onClick={() => void handleRetry(rec.uid)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 disabled:opacity-50 rounded"
                            >
                              <RotateCw
                                className={`w-3 h-3 ${
                                  retryingUid === rec.uid ? 'animate-spin' : ''
                                }`}
                              />
                              Retry Webhook
                            </button>
                          </div>
                        )}
                        {isPendingUser && onInviteEmail && (
                          <div>
                            <button
                              type="button"
                              onClick={() => onInviteEmail(rec.email)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded"
                            >
                              <UserPlus className="w-3 h-3" />
                              Invite User
                            </button>
                          </div>
                        )}
                        {!canRetryMake && !isPendingUser && (
                          <span className="text-[11px] text-emerald-700 font-medium">
                            Delivered
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="md:hidden divide-y divide-slate-200 text-xs">
            {filteredRecords.map((rec) => {
              const makeStep = rec.makeWebhook || {
                status: 'pending' as AutomationTaskStatus,
                attempts: 0,
              };
              const makeMeta = statusMeta[makeStep.status] || statusMeta.pending;
              const MakeIcon = makeMeta.Icon;
              const canRetryMake = makeStep.status !== 'completed';
              const isPendingUser = rec.accountStatus.toLowerCase().includes('pending');

              return (
                <div key={rec.uid} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{rec.fullName}</div>
                      <div className="text-slate-600 truncate">{rec.email}</div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold border rounded shrink-0 ${makeMeta.badgeClass}`}
                    >
                      <MakeIcon className="w-3 h-3" />
                      {makeMeta.label}
                    </span>
                  </div>
                  {(rec.age || rec.gender || rec.phone || rec.requestedRole || rec.city) && (
                    <div className="text-[11px] text-slate-600 leading-snug">
                      {[
                        rec.age ? `Age ${rec.age}` : null,
                        rec.gender || null,
                        rec.phone || null,
                        rec.requestedRole || null,
                        rec.city || null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500">
                    <span>{rec.accountStatus} · {rec.registrationMethod}</span>
                    <span className="font-display tabular-nums">{rec.registrationDate} {rec.registrationTime}</span>
                  </div>
                  {makeStep.errorMessage && (
                    <div className="p-2 rounded bg-red-50 border border-red-200 text-[11px] text-red-800 break-words">
                      {makeStep.errorMessage}
                    </div>
                  )}
                  {(canRetryMake || (isPendingUser && onInviteEmail)) && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {canRetryMake && (
                        <button
                          type="button"
                          disabled={retryingUid !== null}
                          onClick={() => void handleRetry(rec.uid)}
                          className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 disabled:opacity-50 rounded-lg"
                        >
                          <RotateCw
                            className={`w-3.5 h-3.5 ${
                              retryingUid === rec.uid ? 'animate-spin' : ''
                            }`}
                          />
                          Retry Webhook
                        </button>
                      )}
                      {isPendingUser && onInviteEmail && (
                        <button
                          type="button"
                          onClick={() => onInviteEmail(rec.email)}
                          className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          Invite User
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          </>
        )}
      </section>
    </div>
  );
};
