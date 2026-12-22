import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Mail,
  RefreshCw,
  RotateCw,
  Send,
  Server,
  ShieldCheck,
  UserPlus,
  XCircle,
} from 'lucide-react';
import {
  checkSignupAutomationHealth,
  fetchSignupAutomations,
  recoverPendingSignupsAction,
  retrySignupAutomationAction,
} from '../services/automationService';
import type {
  AutomationHealthStatus,
  AutomationTaskStatus,
  SignupAutomationRecord,
} from '../types/models';
import { formatTimestampIST } from '../utils/formatters';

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
  delivered: {
    label: 'Delivered',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Icon: CheckCircle2,
  },
  accepted: {
    label: 'Accepted',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    Icon: Send,
  },
  bounced: {
    label: 'Bounced',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    Icon: XCircle,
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

function isEmailSucceeded(status?: AutomationTaskStatus): boolean {
  return status === 'completed' || status === 'accepted' || status === 'delivered';
}

function isEmailLockedAgainstRetry(status?: AutomationTaskStatus): boolean {
  return isEmailSucceeded(status) || status === 'bounced';
}

function isEmailProblem(status?: AutomationTaskStatus): boolean {
  return status === 'failed' || status === 'bounced';
}

export const AutomationStatusSection: React.FC<AutomationStatusSectionProps> = ({
  schoolId,
  isDemoMode,
  onNotify,
  onInviteEmail,
}) => {
  const [records, setRecords] = useState<SignupAutomationRecord[]>([]);
  const [health, setHealth] = useState<AutomationHealthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [recovering, setRecovering] = useState(false);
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
    const emailSucceeded = records.filter((r) => isEmailSucceeded(r.welcomeEmail?.status)).length;
    const emailDelivered = records.filter((r) => r.welcomeEmail?.status === 'delivered').length;
    const emailBounced = records.filter((r) => r.welcomeEmail?.status === 'bounced').length;
    const emailFailed = records.filter((r) => r.welcomeEmail?.status === 'failed').length;
    const failedRecordsCount = records.filter(
      (r) =>
        r.overallStatus === 'failed' ||
        r.overallStatus === 'partial_failure' ||
        r.googleSheets?.status === 'failed' ||
        isEmailProblem(r.welcomeEmail?.status)
    ).length;

    const latestRecord = records[0];
    const latestExecution =
      latestRecord?.lastExecutionAt || latestRecord?.updatedAt || latestRecord?.createdAt;

    return {
      totalSignups,
      sheetsCompleted,
      sheetsFailed,
      emailSucceeded,
      emailDelivered,
      emailBounced,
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
          isEmailProblem(r.welcomeEmail?.status)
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
          : 'Unable to reach /api/automation-retry. Verify Vercel deployment and environment variables.',
        'error'
      );
    } finally {
      setRetryingKey(null);
    }
  };

  const handleRecoverPending = async () => {
    setRecovering(true);
    try {
      const res = await recoverPendingSignupsAction();
      onNotify(
        `Recovery scan done: ${res.processedCount} processed (${res.completedCount} completed, ${res.failedCount} failed, ${res.skippedCount} skipped out of ${res.scannedAutomations} logged rows).`,
        res.failedCount > 0 ? 'info' : 'success'
      );
      await loadStatus();
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Unable to reach /api/recover-signups. Verify Vercel deployment and Apps Script environment variables.',
        'error'
      );
    } finally {
      setRecovering(false);
    }
  };

  if (isDemoMode) {
    return (
      <section className="bg-amber-50 border border-amber-200 rounded-xl p-5 text-xs text-amber-900">
        Signup Automation Status tracks real Google Sign-In registrations in your{' '}
        <strong>Operational School</strong>. Switch to your Live Operational School from the sidebar to monitor zero-key Google Sheets sync and Gmail welcome emails.
      </section>
    );
  }

  const allCoreReady = Boolean(
    health &&
      health.deployed &&
      health.appsScriptConfigured &&
      health.appsScriptSecretConfigured &&
      health.googleSheetAccessStatus === 'verified' &&
      health.gmailConfigured &&
      health.gmailRemainingQuota !== 0
  );

  return (
    <div className="space-y-5">
      {/* Header & Actions */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Automated Signup Workflow Status (Zero-Key Apps Script + Gmail)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Runs on <strong>Firebase Spark Plan</strong> with zero service-account keys and zero Cloud Functions. Server routes at <code className="font-mono text-slate-700">/api/*</code> verify Firebase ID tokens, log UID-deduplicated rows via a bound <strong>Google Apps Script Web App</strong>, and send welcome emails through your connected <strong>Gmail (MailApp)</strong> account. Timestamps shown in <strong>Asia/Kolkata (IST)</strong>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={recovering || loading || !health?.deployed}
            onClick={() => void handleRecoverPending()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 disabled:opacity-50 rounded-lg"
          >
            <RotateCw className={`w-3.5 h-3.5 ${recovering ? 'animate-spin' : ''}`} />
            Recover Pending
          </button>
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
          <div className="mt-1 text-[11px] text-slate-500">Unique Firebase UIDs logged</div>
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
              : metrics.totalSignups === 0
              ? 'No signup rows yet'
              : 'All logged rows synced'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wide text-slate-500">
            <span>Welcome Emails</span>
            <Mail className="w-3.5 h-3.5 text-teal-700" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-700">
            {metrics.emailSucceeded}/{metrics.totalSignups}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {metrics.emailFailed > 0 || metrics.emailBounced > 0
              ? `${metrics.emailFailed} failed · ${metrics.emailBounced} bounced`
              : metrics.totalSignups === 0
              ? 'No emails sent yet'
              : metrics.emailDelivered > 0
              ? `${metrics.emailDelivered} confirmed delivered`
              : 'Sent via Gmail (MailApp)'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Failed / Bounced
          </div>
          <div
            className={`mt-1.5 text-2xl font-bold tabular-nums ${
              metrics.failedRecordsCount > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {metrics.failedRecordsCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {metrics.failedRecordsCount > 0 ? 'Review below (failed eligible for retry)' : 'No failed operations'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Latest Execution (IST)
          </div>
          <div className="mt-2 text-xs font-mono font-semibold text-slate-900">
            {metrics.latestExecution ? formatTimestampIST(metrics.latestExecution) : 'No runs yet'}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Stored UTC · shown Asia/Kolkata</div>
        </div>
      </div>

      {/* Live Vercel API & Integration Configuration Status */}
      {health && (
        <section
          className={`rounded-xl border p-4 text-xs space-y-3 ${
            allCoreReady
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-sm">
              {allCoreReady ? (
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
              ) : (
                <Server className="w-4 h-4 text-amber-700" />
              )}
              <span>
                {allCoreReady
                  ? 'Zero-Key Signup Automation Ready (Spark + Apps Script + Gmail)'
                  : health.deployed
                  ? 'Vercel API Reachable — Apps Script / Gmail Setup Required'
                  : 'Deploy to Vercel to Activate Zero-Key Serverless Routes (/api/*)'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span
                className={`px-2 py-0.5 rounded border ${
                  health.appsScriptConfigured
                    ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                    : 'bg-white border-amber-300 text-amber-900'
                }`}
              >
                Apps Script URL: {health.appsScriptConfigured ? 'Configured' : 'Missing'}
              </span>
              <span
                className={`px-2 py-0.5 rounded border ${
                  health.appsScriptSecretConfigured
                    ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                    : 'bg-white border-amber-300 text-amber-900'
                }`}
              >
                Webhook Secret: {health.appsScriptSecretConfigured ? 'Configured' : 'Missing'}
              </span>
              <span
                className={`px-2 py-0.5 rounded border ${
                  health.googleSheetAccessStatus === 'verified'
                    ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                    : 'bg-white border-amber-300 text-amber-900'
                }`}
              >
                Google Sheet:{' '}
                {health.googleSheetAccessStatus === 'verified'
                  ? `Connected (${health.googleSheetTabName})`
                  : health.googleSheetAccessStatus === 'permission_denied'
                  ? 'Secret Rejected (401)'
                  : health.googleSheetAccessStatus === 'error'
                  ? 'Check Failed'
                  : `Pending Setup (${health.googleSheetTabName})`}
              </span>
              <span
                className={`px-2 py-0.5 rounded border ${
                  health.gmailConfigured && health.gmailRemainingQuota !== 0
                    ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                    : 'bg-white border-amber-300 text-amber-900'
                }`}
              >
                Gmail (Apps Script):{' '}
                {!health.gmailConfigured
                  ? 'Auth Needed'
                  : health.gmailRemainingQuota === 0
                  ? 'Quota Exhausted'
                  : typeof health.gmailRemainingQuota === 'number'
                  ? `Ready (${health.gmailRemainingQuota} left today)`
                  : 'Ready'}
              </span>
              <span
                className={`px-2 py-0.5 rounded border ${
                  health.cronSecretConfigured
                    ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                    : 'bg-white border-slate-300 text-slate-700'
                }`}
              >
                Cron Recovery: {health.cronSecretConfigured ? 'Configured' : 'Optional'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
            <div>
              <strong>Target Sheet ID:</strong>{' '}
              <code className="font-mono bg-white/80 px-1.5 py-0.5 rounded border border-slate-200 text-slate-900">
                {health.googleSheetId}
              </code>{' '}
              (tab: <code className="font-mono">{health.googleSheetTabName}</code>)
            </div>
            <div>
              <strong>Timezone:</strong>{' '}
              <code className="font-mono">{health.displayTimezone}</code> (stored UTC · shown IST)
            </div>
          </div>

          {health.googleSheetAccessMessage && (
            <div className="text-[11px]">
              <strong>Apps Script / Sheet Check:</strong> {health.googleSheetAccessMessage}
            </div>
          )}

          {health.gmailSenderEmail && (
            <div className="text-[11px]">
              <strong>Sending Account (Gmail Owner):</strong>{' '}
              <code className="font-mono bg-white/80 px-1.5 py-0.5 rounded border border-slate-200 text-slate-900">
                {health.gmailSenderEmail}
              </code>{' '}
              <span className="text-slate-500">
                (bounces arrive in this inbox; daily quota: 100 personal / 1,500 Workspace)
              </span>
            </div>
          )}

          {health.missingRequirements.length > 0 && (
            <ul className="list-disc pl-5 space-y-1 text-[11px] leading-relaxed">
              {health.missingRequirements.map((req, idx) => (
                <li key={idx}>{req}</li>
              ))}
            </ul>
          )}

          {!allCoreReady && (
            <div className="bg-slate-900 text-slate-100 rounded-lg p-3 font-mono text-[11px] overflow-x-auto leading-relaxed">
              <div className="text-slate-400"># Vercel Project Settings -&gt; Environment Variables (Zero GCP key &amp; zero Resend needed!)</div>
              <div>GOOGLE_APPS_SCRIPT_WEB_APP_URL=https://script.google.com/macros/s/&lt;DEPLOYMENT_ID&gt;/exec</div>
              <div>SHEETS_WEBHOOK_SECRET=&lt;same-random-secret-as-Apps-Script-Properties&gt;</div>
              <div>GOOGLE_SHEET_ID=1_sU5P4rT4AyezNoK9SrZOh5T0jywUkRs4BrSs_5bVLc</div>
              <div>GOOGLE_SHEET_TAB_NAME=Signups</div>
              <div>APP_BASE_URL=https://your-project.vercel.app</div>
              <div>CRON_SECRET=&lt;random-long-secret&gt;</div>
              <div className="text-slate-400 mt-1"># Optional custom display name for welcome emails:</div>
              <div>WELCOME_EMAIL_SENDER_NAME=Principal&apos;s School Management System</div>
            </div>
          )}

          <p className="text-[11px] opacity-85">
            Recovery note: Scheduled cron recovery (<code className="font-mono">/api/recover-signups</code>) retries pending or failed welcome emails already logged in your <strong>Signups</strong> sheet. If a brand-new user closes their tab before the initial signup request leaves the browser, it is automatically retried on their next sign-in.
          </p>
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
              One UID-deduplicated row per Firebase User ID in the <strong>Signups</strong> tab. Completed, accepted, delivered, and bounced emails are locked against duplicate resend.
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
              <option value="failed">With Failures / Bounces ({metrics.failedRecordsCount})</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-xs text-slate-500">
            Loading signup automation records from Google Sheets ledger...
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 space-y-1">
            <div className="font-medium text-slate-700">No signup automation records found yet.</div>
            <p>
              Once your Apps Script Web App URL and Vercel variables are configured, every new Google Sign-In logs one UID-deduplicated row to the <code className="font-mono">Signups</code> tab and displays its live email status here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  <th className="py-3 px-4">Registered User</th>
                  <th className="py-3 px-4">Account &amp; Time (IST)</th>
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
                  const canRetrySheets = sheetsStep.status !== 'completed';
                  const canRetryEmail = !isEmailLockedAgainstRetry(emailStep.status);
                  const hasIncomplete = canRetrySheets || canRetryEmail;
                  const isPendingUser = rec.accountStatus.toLowerCase().includes('pending');
                  const displayTimeIST = rec.createdAt
                    ? formatTimestampIST(rec.createdAt)
                    : `${rec.registrationDate} ${rec.registrationTime}`;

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
                        <div className="mt-1 font-mono text-[11px] text-slate-600">
                          {displayTimeIST}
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
                            {canRetrySheets && (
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
                            {canRetryEmail && (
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
                        {emailStep.status === 'bounced' && (
                          <div className="text-[11px] text-rose-700 font-medium">
                            Verify address (locked)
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
                        {!hasIncomplete && !isPendingUser && emailStep.status !== 'bounced' && (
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
