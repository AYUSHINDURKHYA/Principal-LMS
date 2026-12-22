import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Mail,
  RefreshCw,
  RotateCw,
  Server,
  ShieldCheck,
  UserPlus,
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
  const [retryingKey, setRetryingKey] = useState<string | null>(null);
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
    const sheetsCompleted = records.filter((r) => r.googleSheets?.status === 'completed').length;
    const sheetsFailed = records.filter((r) => r.googleSheets?.status === 'failed').length;
    const emailCompleted = records.filter((r) => r.welcomeEmail?.status === 'completed').length;
    const emailFailed = records.filter((r) => r.welcomeEmail?.status === 'failed').length;
    const failedRecordsCount = records.filter(
      (r) =>
        r.overallStatus === 'failed' ||
        r.overallStatus === 'partial_failure' ||
        r.googleSheets?.status === 'failed' ||
        r.welcomeEmail?.status === 'failed'
    ).length;

    const latestRecord = records[0];
    const latestExecution = latestRecord?.lastExecutionAt || latestRecord?.updatedAt || latestRecord?.createdAt;

    return {
      totalSignups,
      sheetsCompleted,
      sheetsFailed,
      emailCompleted,
      emailFailed,
      failedRecordsCount,
      latestExecution,
    };
  }, [records]);

  const filteredRecords = useMemo(() => {
    if (statusFilter === 'completed') {
      return records.filter((r) => r.overallStatus === 'completed');
    }
    if (statusFilter === 'failed') {
      return records.filter(
        (r) =>
          r.overallStatus === 'failed' ||
          r.overallStatus === 'partial_failure' ||
          r.googleSheets?.status === 'failed' ||
          r.welcomeEmail?.status === 'failed'
      );
    }
    return records;
  }, [records, statusFilter]);

  const handleRetry = async (uid: string, target: 'all' | 'googleSheets' | 'welcomeEmail') => {
    const key = `${uid}:${target}`;
    setRetryingKey(key);
    try {
      const res = await retrySignupAutomationAction({ uid, target });
      const errors = [
        res.googleSheetsError ? `Google Sheets: ${res.googleSheetsError}` : null,
        res.welcomeEmailError ? `Welcome Email: ${res.welcomeEmailError}` : null,
      ].filter(Boolean);

      if (errors.length > 0) {
        onNotify(`Retry finished with errors — ${errors.join(' | ')}`, 'error');
      } else {
        onNotify('Incomplete automation step(s) completed successfully.');
      }
      await loadStatus();
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Unable to invoke retrySignupAutomation Cloud Function. Verify Cloud Functions deployment.',
        'error'
      );
    } finally {
      setRetryingKey(null);
    }
  };

  if (isDemoMode) {
    return (
      <section className="bg-amber-50 border border-amber-200 rounded-xl p-5 text-xs text-amber-900">
        Signup Automation Status tracks real Google Sign-In registrations in your{' '}
        <strong>Operational School</strong>. Switch to your Live Operational School from the sidebar to monitor server-side Google Sheets sync and Resend welcome emails.
      </section>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Refresh */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Automated Signup Workflow Status
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tracks server-side 2nd-gen Firebase Cloud Functions triggered once per new user profile (<code className="font-mono text-slate-700">users/&#123;uid&#125;</code>): Google Sheets sync &amp; Resend welcome email.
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
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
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
            <span>Google Sheets Sync</span>
            <FileSpreadsheet className="w-3.5 h-3.5 text-teal-700" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-700">
            {metrics.sheetsCompleted}/{metrics.totalSignups}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {metrics.sheetsFailed > 0
              ? `${metrics.sheetsFailed} failed sync(s)`
              : 'All recorded rows synced'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wide text-slate-500">
            <span>Welcome Emails</span>
            <Mail className="w-3.5 h-3.5 text-teal-700" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-700">
            {metrics.emailCompleted}/{metrics.totalSignups}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {metrics.emailFailed > 0
              ? `${metrics.emailFailed} failed delivery(s)`
              : 'Delivered via Resend API'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Failed Automations
          </div>
          <div
            className={`mt-1.5 text-2xl font-bold tabular-nums ${
              metrics.failedRecordsCount > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {metrics.failedRecordsCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {metrics.failedRecordsCount > 0 ? 'Eligible for safe retry' : 'No failed operations'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Latest Execution
          </div>
          <div className="mt-2 text-xs font-mono font-semibold text-slate-900">
            {metrics.latestExecution ? formatTimestamp(metrics.latestExecution) : 'No runs yet'}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Server-side trigger timestamp</div>
        </div>
      </div>

      {/* Live Cloud Functions & Provider Configuration Status */}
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
                  ? 'Server Automation Backend Ready (Cloud Functions 2nd Gen)'
                  : health.deployed
                  ? 'Cloud Functions Deployed — Additional Server Configuration Required'
                  : 'Cloud Functions Deployment & Server Setup Required'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span
                className={`px-2 py-0.5 rounded border ${
                  health.googleSheetConfigured
                    ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                    : 'bg-white border-amber-300 text-amber-900'
                }`}
              >
                Google Sheet: {health.googleSheetConfigured ? `Configured (${health.googleSheetTabName})` : 'Not Configured'}
              </span>
              <span
                className={`px-2 py-0.5 rounded border ${
                  health.resendApiKeyConfigured && health.resendFromEmailConfigured
                    ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                    : 'bg-white border-amber-300 text-amber-900'
                }`}
              >
                Resend API:{' '}
                {health.resendApiKeyConfigured && health.resendFromEmailConfigured
                  ? 'Configured'
                  : 'Missing Config'}
              </span>
            </div>
          </div>

          {health.serviceAccountEmail && (
            <div className="text-[11px]">
              Runtime Service Account (share Google Sheet as <strong>Editor</strong>):{' '}
              <code className="font-mono bg-white/80 px-1.5 py-0.5 rounded border border-slate-200 text-slate-900">
                {health.serviceAccountEmail}
              </code>
            </div>
          )}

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
              Signup Automation Execution Log ({filteredRecords.length})
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              One persistent record per Firebase User ID. Completed actions are locked against duplicate execution.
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
              <option value="completed">Both Succeeded</option>
              <option value="failed">With Failures ({metrics.failedRecordsCount})</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-xs text-slate-500">
            Loading signup automation records from Firestore...
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 space-y-1">
            <div className="font-medium text-slate-700">No signup automation records found yet.</div>
            <p>
              When a brand-new user signs up with Google, the deployed 2nd-gen Cloud Function automatically creates a persistent status record here keyed by their Firebase UID.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  <th className="py-3 px-4">Registered User</th>
                  <th className="py-3 px-4">Account &amp; Timestamp</th>
                  <th className="py-3 px-4">Automation 1: Google Sheets</th>
                  <th className="py-3 px-4">Automation 2: Welcome Email</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filteredRecords.map((rec) => {
                  const sheetsStep = rec.googleSheets || { status: 'pending', attempts: 0 };
                  const emailStep = rec.welcomeEmail || { status: 'pending', attempts: 0 };
                  const sheetsMeta = statusMeta[sheetsStep.status] || statusMeta.pending;
                  const emailMeta = statusMeta[emailStep.status] || statusMeta.pending;
                  const SheetsIcon = sheetsMeta.Icon;
                  const EmailIcon = emailMeta.Icon;
                  const hasIncomplete =
                    sheetsStep.status !== 'completed' || emailStep.status !== 'completed';
                  const isPendingUser = rec.accountStatus.toLowerCase().includes('pending');

                  return (
                    <tr key={rec.uid} className="align-top hover:bg-slate-50/70">
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900">{rec.fullName}</div>
                        <div className="text-slate-600">{rec.email}</div>
                        <div className="mt-1 font-mono text-[10px] text-slate-400">
                          UID: {rec.uid}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-800">{rec.accountStatus}</div>
                        <div className="text-[11px] text-slate-500">
                          {rec.schoolName || 'Not Assigned Yet'} · {rec.registrationMethod}
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-slate-500">
                          {rec.registrationDate} {rec.registrationTime}
                        </div>
                      </td>

                      {/* Automation 1: Google Sheets */}
                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold border rounded ${sheetsMeta.badgeClass}`}
                          >
                            <SheetsIcon className="w-3 h-3" />
                            {sheetsMeta.label}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            ({sheetsStep.attempts || 0} att.)
                          </span>
                        </div>
                        {sheetsStep.externalId && (
                          <div className="mt-1 font-mono text-[11px] text-slate-600">
                            Range: {sheetsStep.externalId}
                          </div>
                        )}
                        {sheetsStep.details && !sheetsStep.errorMessage && (
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {sheetsStep.details}
                          </div>
                        )}
                        {sheetsStep.errorMessage && (
                          <div className="mt-1.5 p-2 rounded bg-red-50 border border-red-200 text-[11px] text-red-800 break-words">
                            {sheetsStep.errorMessage}
                          </div>
                        )}
                      </td>

                      {/* Automation 2: Welcome Email */}
                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold border rounded ${emailMeta.badgeClass}`}
                          >
                            <EmailIcon className="w-3 h-3" />
                            {emailMeta.label}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            ({emailStep.attempts || 0} att.)
                          </span>
                        </div>
                        {emailStep.externalId && (
                          <div className="mt-1 font-mono text-[11px] text-slate-600">
                            ID: {emailStep.externalId}
                          </div>
                        )}
                        {emailStep.details && !emailStep.errorMessage && (
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {emailStep.details}
                          </div>
                        )}
                        {emailStep.errorMessage && (
                          <div className="mt-1.5 p-2 rounded bg-red-50 border border-red-200 text-[11px] text-red-800 break-words">
                            {emailStep.errorMessage}
                          </div>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap space-y-1.5">
                        {hasIncomplete && (
                          <div className="flex flex-col items-end gap-1">
                            {sheetsStep.status !== 'completed' && (
                              <button
                                type="button"
                                disabled={retryingKey !== null}
                                onClick={() => void handleRetry(rec.uid, 'googleSheets')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 disabled:opacity-50 rounded"
                              >
                                <RotateCw
                                  className={`w-3 h-3 ${
                                    retryingKey === `${rec.uid}:googleSheets` ? 'animate-spin' : ''
                                  }`}
                                />
                                Retry Sheets
                              </button>
                            )}
                            {emailStep.status !== 'completed' && (
                              <button
                                type="button"
                                disabled={retryingKey !== null}
                                onClick={() => void handleRetry(rec.uid, 'welcomeEmail')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 disabled:opacity-50 rounded"
                              >
                                <RotateCw
                                  className={`w-3 h-3 ${
                                    retryingKey === `${rec.uid}:welcomeEmail` ? 'animate-spin' : ''
                                  }`}
                                />
                                Retry Email
                              </button>
                            )}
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
                        {!hasIncomplete && !isPendingUser && (
                          <span className="text-[11px] text-emerald-700 font-medium">
                            All synced
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
