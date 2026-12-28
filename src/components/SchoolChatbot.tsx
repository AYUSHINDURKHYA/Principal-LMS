import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  BookOpen,
  BotMessageSquare,
  Check,
  Copy,
  History,
  IndianRupee,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSchoolData } from '../context/SchoolDataContext';
import {
  sendSchoolChatMessage,
  type ChatDepth,
  type ChatMessage,
  type ChatModelId,
  type ChatPersonaId,
  type ChatSchoolContextPayload,
} from '../services/aiChatService';
import { getEffectiveFeeStatus, getFeeBalance } from '../utils/analytics';
import { todayISO } from '../utils/formatters';
import { EASE_SETTLE, SPRING_SNAPPY } from './ui/VisualKit';

interface ChatThread {
  id: string;
  title: string;
  persona: ChatPersonaId;
  depth: ChatDepth;
  updatedAt: string;
  messages: ChatMessage[];
}

interface PersonaMeta {
  id: ChatPersonaId;
  label: string;
  tagline: string;
  icon: React.ComponentType<{ className?: string }>;
  prompts: string[];
  requiresFinance?: boolean;
}

const PERSONAS: PersonaMeta[] = [
  {
    id: 'advisor',
    label: 'Advisor',
    tagline: 'Executive school leadership & daily operations',
    icon: ShieldCheck,
    prompts: [
      'Give me a 3-point priority briefing for today.',
      'How should I sequence staff cover for pending leave requests?',
      'Draft a weekly agenda for our academic heads meeting.',
    ],
  },
  {
    id: 'academics',
    label: 'Academics',
    tagline: 'Attendance, assessments & student interventions',
    icon: BookOpen,
    prompts: [
      'Outline an intervention plan for flagged students this term.',
      'How can we lift student attendance above 90% across classes?',
      'Suggest practical ways to support slow learners before finals.',
    ],
  },
  {
    id: 'comms',
    label: 'Comms',
    tagline: 'Parent notices, complaint replies & staff memos',
    icon: MessageSquare,
    prompts: [
      'Draft a polite parent circular about punctual arrival times.',
      'Write a calm response template for an escalated complaint.',
      'Create a concise staff reminder for upcoming exam marking.',
    ],
  },
  {
    id: 'finance',
    label: 'Finance',
    tagline: 'Fee collection recovery & reminder strategy',
    icon: IndianRupee,
    prompts: [
      'Suggest a respectful 3-step follow-up cadence for overdue fees.',
      'How should I brief the trust on our current collection rate?',
      'Draft a courteous fee reminder note for parents.',
    ],
    requiresFinance: true,
  },
];

const DEPTH_OPTIONS: Array<{ id: ChatDepth; label: string; hint: string }> = [
  { id: 'fast', label: 'Fast', hint: 'Quick replies · Flash Lite' },
  { id: 'balanced', label: 'Balanced', hint: 'Everyday guidance · Helium' },
  { id: 'deep', label: 'Deep', hint: 'Detailed planning · Helium' },
];

const MAX_THREADS = 15;
const MAX_MESSAGES_PER_THREAD = 30;

function createId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function modelLabel(model?: ChatModelId): string {
  if (model === 'gemini-3.5-flash-lite') return 'Flash Lite';
  return 'Gemini Helium';
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-slate-100 border border-slate-200/80 font-mono text-[11px] text-teal-900"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const SafeMarkdown: React.FC<{ content: string }> = ({ content }) => {
  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let listOrdered = false;

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    if (listOrdered) {
      blocks.push(
        <ol key={`${keyPrefix}-ol`} className="list-decimal pl-5 space-y-1 text-[13px] leading-relaxed">
          {listItems.map((item, i) => (
            <li key={i}>{renderInlineMarkdown(item)}</li>
          ))}
        </ol>
      );
    } else {
      blocks.push(
        <ul key={`${keyPrefix}-ul`} className="list-disc pl-5 space-y-1 text-[13px] leading-relaxed">
          {listItems.map((item, i) => (
            <li key={i}>{renderInlineMarkdown(item)}</li>
          ))}
        </ul>
      );
    }
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`b-${idx}`);
      return;
    }
    const bulletMatch = /^[-*•]\s+(.*)$/.exec(line);
    const orderedMatch = /^\d+\.\s+(.*)$/.exec(line);
    const headingMatch = /^#{1,3}\s+(.*)$/.exec(line);

    if (bulletMatch) {
      if (listItems.length > 0 && listOrdered) flushList(`sw-${idx}`);
      listOrdered = false;
      listItems.push(bulletMatch[1]);
      return;
    }
    if (orderedMatch) {
      if (listItems.length > 0 && !listOrdered) flushList(`sw-${idx}`);
      listOrdered = true;
      listItems.push(orderedMatch[1]);
      return;
    }
    flushList(`p-${idx}`);
    if (headingMatch) {
      blocks.push(
        <p key={`h-${idx}`} className="font-display font-bold text-[13px] text-slate-900 pt-1">
          {renderInlineMarkdown(headingMatch[1])}
        </p>
      );
      return;
    }
    blocks.push(
      <p key={`t-${idx}`} className="text-[13px] leading-relaxed whitespace-pre-wrap break-words">
        {renderInlineMarkdown(line)}
      </p>
    );
  });

  flushList('end');
  return <div className="space-y-1.5">{blocks}</div>;
};

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export const SchoolChatbot: React.FC = () => {
  const { appUser, activeSchool } = useAuth();
  const { data, studentFlags } = useSchoolData();

  const canSeeFinance =
    appUser?.role === 'school_admin' ||
    appUser?.role === 'principal' ||
    appUser?.role === 'accounts_staff';

  const visiblePersonas = useMemo(
    () => PERSONAS.filter((p) => !p.requiresFinance || canSeeFinance),
    [canSeeFinance]
  );

  const storageKey = useMemo(() => {
    if (!appUser?.uid || !activeSchool?.id) return null;
    return `psms_chat_v1:${appUser.uid}:${activeSchool.id}`;
  }, [appUser?.uid, activeSchool?.id]);

  const [open, setOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [persona, setPersona] = useState<ChatPersonaId>('advisor');
  const [depth, setDepth] = useState<ChatDepth>('balanced');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastFailedPayloadRef = useRef<{
    threadId: string;
    messages: ChatMessage[];
    persona: ChatPersonaId;
    depth: ChatDepth;
  } | null>(null);

  // Load saved threads for this user & school
  useEffect(() => {
    if (!storageKey) {
      setThreads([]);
      setActiveThreadId(null);
      return;
    }
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as ChatThread[];
        if (Array.isArray(parsed)) {
          const sanitized = parsed
            .filter((t) => t && typeof t.id === 'string' && Array.isArray(t.messages))
            .slice(0, MAX_THREADS);
          setThreads(sanitized);
          setActiveThreadId(sanitized[0]?.id ?? null);
          if (sanitized[0]) {
            const savedPersona = sanitized[0].persona;
            setPersona(savedPersona === 'finance' && !canSeeFinance ? 'advisor' : savedPersona);
            setDepth(sanitized[0].depth || 'balanced');
          }
          return;
        }
      }
    } catch {
      // Ignore corrupt localStorage entries
    }
    setThreads([]);
    setActiveThreadId(null);
  }, [storageKey, canSeeFinance]);

  // Persist threads
  useEffect(() => {
    if (!storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(threads.slice(0, MAX_THREADS)));
    } catch {
      // Storage quota fallback — keep working in memory
    }
  }, [storageKey, threads]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) || null,
    [threads, activeThreadId]
  );

  const activeMessages = useMemo(() => activeThread?.messages ?? [], [activeThread]);
  const activePersonaMeta = useMemo(
    () => visiblePersonas.find((p) => p.id === persona) || visiblePersonas[0],
    [visiblePersonas, persona]
  );

  // Aggregated live school metrics (zero student PII)
  const schoolContext = useMemo<ChatSchoolContextPayload>(() => {
    const today = todayISO();
    const stuAttToday = data.attendance.filter(
      (r) => r.entityType === 'student' && r.date === today
    );
    const staffAttToday = data.attendance.filter(
      (r) => r.entityType === 'staff' && r.date === today
    );
    const stuPresent = stuAttToday.filter(
      (r) => r.status === 'present' || r.status === 'late' || r.status === 'half_day'
    ).length;
    const staffPresent = staffAttToday.filter(
      (r) => r.status === 'present' || r.status === 'late' || r.status === 'half_day'
    ).length;

    const validResults = data.academicResults.filter((r) => r.maxMarks > 0);
    const academicAvgPct =
      validResults.length > 0
        ? Math.round(
            validResults.reduce((acc, r) => acc + (r.marksObtained / r.maxMarks) * 100, 0) /
              validResults.length
          )
        : null;

    const pendingLeavesCount = data.leaveRequests.filter((l) => l.status === 'pending').length;
    const openComplaintsCount = data.complaints.filter(
      (c) => c.status !== 'Resolved'
    ).length;
    const escalatedComplaintsCount = data.complaints.filter(
      (c) => c.status === 'Escalated'
    ).length;

    const ctx: ChatSchoolContextPayload = {
      schoolName: activeSchool?.name || 'School Workspace',
      academicSession: activeSchool?.academicSession || '2026-27',
      totalStudents: data.students.filter((s) => s.status === 'active').length,
      totalClasses: data.classes.length,
      totalSections: data.sections.length,
      totalStaff: data.staff.filter((s) => s.status !== 'inactive').length,
      studentAttendancePct:
        stuAttToday.length > 0 ? Math.round((stuPresent / stuAttToday.length) * 100) : null,
      staffAttendancePct:
        staffAttToday.length > 0 ? Math.round((staffPresent / staffAttToday.length) * 100) : null,
      academicAvgPct,
      pendingLeavesCount,
      openComplaintsCount,
      escalatedComplaintsCount,
      flaggedStudentsCount: studentFlags.length,
    };

    if (canSeeFinance) {
      let netExpected = 0;
      let collected = 0;
      let overdue = 0;
      data.feePayments.forEach((fp) => {
        const net = Math.max(0, fp.expectedAmount - (fp.concessionAmount || 0));
        netExpected += net;
        collected += fp.paidAmount || 0;
        if (getEffectiveFeeStatus(fp) === 'overdue' && getFeeBalance(fp) > 0) overdue += 1;
      });
      ctx.feeCollectionPct = netExpected > 0 ? Math.round((collected / netExpected) * 100) : null;
      ctx.feesOutstandingINR = Math.max(0, netExpected - collected);
      ctx.overdueFeeAccounts = overdue;
    }

    return ctx;
  }, [activeSchool, data, studentFlags.length, canSeeFinance]);

  useEffect(() => {
    if (!open) return;
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [open, activeMessages.length, sending, errorMsg]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showHistory) {
          setShowHistory(false);
        } else {
          setOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, showHistory]);

  const handleNewChat = useCallback(() => {
    setActiveThreadId(null);
    setShowHistory(false);
    setErrorMsg(null);
    lastFailedPayloadRef.current = null;
    setTimeout(() => textareaRef.current?.focus(), 60);
  }, []);

  const handleSelectThread = useCallback(
    (thread: ChatThread) => {
      setActiveThreadId(thread.id);
      setPersona(thread.persona === 'finance' && !canSeeFinance ? 'advisor' : thread.persona);
      setDepth(thread.depth || 'balanced');
      setShowHistory(false);
      setErrorMsg(null);
    },
    [canSeeFinance]
  );

  const handleDeleteThread = useCallback(
    (threadId: string, e: React.MouseEvent) => {
      e.stopPropagation();
      setThreads((prev) => prev.filter((t) => t.id !== threadId));
      if (activeThreadId === threadId) {
        setActiveThreadId(null);
      }
    },
    [activeThreadId]
  );

  const runSend = useCallback(
    async (
      targetThreadId: string,
      historyWithUser: ChatMessage[],
      targetPersona: ChatPersonaId,
      targetDepth: ChatDepth
    ) => {
      setSending(true);
      setErrorMsg(null);
      lastFailedPayloadRef.current = {
        threadId: targetThreadId,
        messages: historyWithUser,
        persona: targetPersona,
        depth: targetDepth,
      };
      try {
        const res = await sendSchoolChatMessage({
          messages: historyWithUser
            .slice(-MAX_MESSAGES_PER_THREAD)
            .map((m) => ({ role: m.role, text: m.text })),
          persona: targetPersona,
          depth: targetDepth,
          schoolContext,
        });

        const assistantMsg: ChatMessage = {
          id: createId(),
          role: 'assistant',
          text: res.reply,
          createdAt: res.createdAt,
          model: res.model,
        };

        lastFailedPayloadRef.current = null;
        setThreads((prev) => {
          const exists = prev.some((t) => t.id === targetThreadId);
          const nextMessages = [...historyWithUser, assistantMsg].slice(-MAX_MESSAGES_PER_THREAD);
          if (!exists) {
            const firstUser = historyWithUser.find((m) => m.role === 'user')?.text || 'New Chat';
            return [
              {
                id: targetThreadId,
                title: firstUser.slice(0, 44),
                persona: targetPersona,
                depth: targetDepth,
                updatedAt: res.createdAt,
                messages: nextMessages,
              },
              ...prev,
            ].slice(0, MAX_THREADS);
          }
          const updated = prev.map((t) =>
            t.id === targetThreadId
              ? {
                  ...t,
                  persona: targetPersona,
                  depth: targetDepth,
                  updatedAt: res.createdAt,
                  messages: nextMessages,
                }
              : t
          );
          const current = updated.find((t) => t.id === targetThreadId);
          const rest = updated.filter((t) => t.id !== targetThreadId);
          return current ? [current, ...rest] : updated;
        });
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to reach the AI assistant right now. Please try again.'
        );
      } finally {
        setSending(false);
      }
    },
    [schoolContext]
  );

  const handleSend = useCallback(
    async (promptOverride?: string) => {
      const text = (promptOverride ?? input).trim();
      if (!text || sending) return;
      if (!promptOverride) setInput('');

      const userMsg: ChatMessage = {
        id: createId(),
        role: 'user',
        text,
        createdAt: new Date().toISOString(),
      };

      const isNew = !activeThreadId;
      const targetId = activeThreadId || createId();
      const baseHistory = activeThread?.messages ?? [];
      const nextHistory = [...baseHistory, userMsg].slice(-MAX_MESSAGES_PER_THREAD);

      if (isNew) {
        const newThread: ChatThread = {
          id: targetId,
          title: text.slice(0, 44),
          persona,
          depth,
          updatedAt: userMsg.createdAt,
          messages: nextHistory,
        };
        setThreads((prev) => [newThread, ...prev].slice(0, MAX_THREADS));
        setActiveThreadId(targetId);
      } else {
        setThreads((prev) =>
          prev.map((t) =>
            t.id === targetId
              ? { ...t, persona, depth, updatedAt: userMsg.createdAt, messages: nextHistory }
              : t
          )
        );
      }

      setShowHistory(false);
      await runSend(targetId, nextHistory, persona, depth);
    },
    [input, sending, activeThreadId, activeThread, persona, depth, runSend]
  );

  const handleRetry = useCallback(() => {
    const failed = lastFailedPayloadRef.current;
    if (!failed || sending) return;
    void runSend(failed.threadId, failed.messages, failed.persona, failed.depth);
  }, [sending, runSend]);

  const handleCopy = useCallback((id: string, text: string) => {
    if (!navigator.clipboard) return;
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    });
  }, []);

  if (!appUser) return null;

  return (
    <>
      {/* Floating Launcher Button */}
      <AnimatePresence>
        {!open && (
          <motion.button
            type="button"
            initial={{ opacity: 0, scale: 0.85, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.85, y: 8 }}
            transition={SPRING_SNAPPY}
            onClick={() => setOpen(true)}
            aria-label="Open School AI Assistant"
            className="fixed bottom-[76px] right-3.5 lg:bottom-6 lg:right-6 z-30 inline-flex items-center gap-2 h-12 w-12 sm:w-auto sm:px-4 justify-center rounded-2xl bg-gradient-to-br from-[#0B1220] via-[#0F2C38] to-[#0F766E] text-white shadow-[0_10px_28px_-6px_rgba(15,118,110,0.55)] border border-white/15 hover:brightness-110 active:scale-95 transition-all cursor-pointer"
          >
            <BotMessageSquare className="w-5 h-5 text-teal-300 shrink-0" />
            <span className="hidden sm:inline text-xs font-semibold tracking-tight whitespace-nowrap">
              AI Assistant
            </span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Multi-Turn Chat Sheet (Full-screen on mobile, floating panel on desktop) */}
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-50 flex items-end justify-end sm:p-5 pointer-events-none">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setOpen(false)}
              className="fixed inset-0 bg-slate-950/35 backdrop-blur-[2px] sm:bg-transparent sm:backdrop-blur-0 pointer-events-auto"
              aria-hidden="true"
            />

            <motion.section
              role="dialog"
              aria-label="School AI Assistant"
              aria-modal="true"
              initial={{ opacity: 0, y: 20, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.97 }}
              transition={{ duration: 0.22, ease: EASE_SETTLE }}
              className="pointer-events-auto relative z-10 w-full h-[100dvh] sm:w-[412px] sm:h-[620px] sm:max-h-[82dvh] sm:rounded-2xl bg-white shadow-2xl border border-slate-200/90 flex flex-col overflow-hidden"
            >
              {/* Header */}
              <div className="shrink-0 bg-gradient-to-r from-[#09101E] via-[#0B1E2D] to-[#0F766E] text-white px-3.5 py-3 flex items-center justify-between gap-2 safe-pt">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-white/12 border border-white/15 flex items-center justify-center shrink-0">
                    <BotMessageSquare className="w-4 h-4 text-teal-300" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display text-sm font-bold leading-tight truncate">
                      School AI Assistant
                    </h2>
                    <p className="text-[11px] text-teal-100/80 leading-tight truncate">
                      {activeSchool?.name || 'School Workspace'} · Live context
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowHistory((v) => !v)}
                    aria-label="Toggle chat history"
                    title="Chat history"
                    className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                      showHistory ? 'bg-white/25 text-white' : 'text-white/80 hover:bg-white/15 hover:text-white'
                    }`}
                  >
                    <History className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNewChat}
                    aria-label="Start new conversation"
                    title="New conversation"
                    className="w-8 h-8 rounded-lg text-white/80 hover:bg-white/15 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close AI assistant"
                    className="w-8 h-8 rounded-lg text-white/80 hover:bg-white/15 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Persona Switcher & Response Depth */}
              <div className="shrink-0 px-3 py-2.5 bg-slate-50/95 border-b border-slate-200/80 space-y-2">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {visiblePersonas.map((p) => {
                    const Icon = p.icon;
                    const active = p.id === persona;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPersona(p.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer border ${
                          active
                            ? 'bg-teal-800 text-white border-teal-800 shadow-xs'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-teal-300 hover:text-slate-900'
                        }`}
                      >
                        <Icon className="w-3 h-3 shrink-0" />
                        <span>{p.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500 truncate">
                    {activePersonaMeta.tagline}
                  </span>
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/75 border border-slate-200 shrink-0">
                    {DEPTH_OPTIONS.map((opt) => {
                      const active = depth === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setDepth(opt.id)}
                          title={opt.hint}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-all cursor-pointer ${
                            active
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Main Body: History Drawer or Conversation Thread */}
              {showHistory ? (
                <div className="flex-1 overflow-y-auto clean-scroll p-3 space-y-2 bg-slate-50/50">
                  <div className="flex items-center justify-between px-1 pb-1">
                    <span className="text-xs font-bold text-slate-800">
                      Recent Conversations ({threads.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowHistory(false)}
                      className="text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
                    >
                      Back to chat
                    </button>
                  </div>
                  {threads.length === 0 ? (
                    <div className="text-center py-12 text-xs text-slate-500">
                      No saved conversations yet. Start a chat to save history here.
                    </div>
                  ) : (
                    threads.map((t) => {
                      const active = t.id === activeThreadId;
                      return (
                        <div
                          key={t.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => handleSelectThread(t)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') handleSelectThread(t);
                          }}
                          className={`group rounded-xl p-3 border transition-all cursor-pointer flex items-start justify-between gap-2 ${
                            active
                              ? 'bg-teal-50/80 border-teal-300'
                              : 'bg-white border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {t.title}
                            </div>
                            <div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-500 capitalize">
                              <span>{t.persona}</span>
                              <span>·</span>
                              <span className="tabular-nums">{t.messages.length} msgs</span>
                              <span>·</span>
                              <span className="tabular-nums">{formatRelativeTime(t.updatedAt)}</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => handleDeleteThread(t.id, e)}
                            aria-label="Delete conversation"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto clean-scroll px-3.5 py-4 space-y-3.5 bg-white">
                  {activeMessages.length === 0 ? (
                    <div className="h-full flex flex-col justify-center items-center text-center px-2 space-y-4">
                      <div className="w-12 h-12 rounded-2xl bg-teal-50 border border-teal-200/70 text-teal-700 flex items-center justify-center">
                        <BotMessageSquare className="w-6 h-6" />
                      </div>
                      <div className="space-y-1 max-w-[290px]">
                        <h3 className="font-display text-sm font-bold text-slate-900">
                          Ask {activePersonaMeta.label} Assistant
                        </h3>
                        <p className="text-xs text-slate-500 leading-relaxed">
                          Maintains multi-turn conversation history using aggregated live school metrics. No student names are ever shared.
                        </p>
                      </div>
                      <div className="w-full space-y-2 pt-1">
                        {activePersonaMeta.prompts.map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            disabled={sending}
                            onClick={() => void handleSend(prompt)}
                            className="w-full text-left px-3 py-2.5 rounded-xl bg-slate-50 hover:bg-teal-50/70 border border-slate-200 hover:border-teal-300 text-xs text-slate-700 hover:text-teal-950 transition-colors cursor-pointer leading-snug"
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <>
                      {activeMessages.map((msg) => {
                        const isUser = msg.role === 'user';
                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                          >
                            <div
                              className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 ${
                                isUser
                                  ? 'bg-teal-800 text-white rounded-br-md text-[13px] leading-relaxed whitespace-pre-wrap break-words'
                                  : 'bg-slate-50 text-slate-800 border border-slate-200/80 rounded-bl-md'
                              }`}
                            >
                              {isUser ? msg.text : <SafeMarkdown content={msg.text} />}
                            </div>
                            <div className="mt-1 px-1 flex items-center gap-2 text-[10px] text-slate-400">
                              <span className="tabular-nums">
                                {new Date(msg.createdAt).toLocaleTimeString('en-IN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                              {!isUser && (
                                <>
                                  <span>·</span>
                                  <span>{modelLabel(msg.model)}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleCopy(msg.id, msg.text)}
                                    className="inline-flex items-center gap-0.5 text-slate-400 hover:text-teal-700 transition-colors cursor-pointer"
                                    aria-label="Copy response"
                                  >
                                    {copiedId === msg.id ? (
                                      <>
                                        <Check className="w-3 h-3 text-emerald-600" />
                                        <span className="text-emerald-700">Copied</span>
                                      </>
                                    ) : (
                                      <Copy className="w-3 h-3" />
                                    )}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {sending && (
                        <div className="flex items-start">
                          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl rounded-bl-md px-3.5 py-3 flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-teal-600 animate-bounce [animation-delay:-0.2s]" />
                            <span className="w-1.5 h-1.5 rounded-full bg-teal-600 animate-bounce [animation-delay:-0.1s]" />
                            <span className="w-1.5 h-1.5 rounded-full bg-teal-600 animate-bounce" />
                          </div>
                        </div>
                      )}

                      {errorMsg && (
                        <div
                          role="alert"
                          className="rounded-xl bg-red-50 border border-red-200 p-3 flex items-start justify-between gap-2 text-xs text-red-900"
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                            <span className="leading-snug break-words">{errorMsg}</span>
                          </div>
                          {lastFailedPayloadRef.current && (
                            <button
                              type="button"
                              onClick={handleRetry}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-700 hover:bg-red-800 text-white font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" />
                              Retry
                            </button>
                          )}
                        </div>
                      )}
                      <div ref={scrollEndRef} />
                    </>
                  )}
                </div>
              )}

              {/* Composer */}
              <div className="shrink-0 p-3 bg-white border-t border-slate-200/80 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSend();
                  }}
                  className="flex items-end gap-2 bg-slate-50 border border-slate-200 focus-within:border-teal-600 focus-within:bg-white rounded-xl p-1.5 transition-colors"
                >
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSend();
                      }
                    }}
                    placeholder={`Message ${activePersonaMeta.label} assistant...`}
                    disabled={sending}
                    className="flex-1 resize-none bg-transparent px-2 py-1.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none max-h-28 leading-snug"
                  />
                  <button
                    type="submit"
                    disabled={sending || !input.trim()}
                    aria-label="Send message"
                    className="w-9 h-9 rounded-lg bg-teal-800 hover:bg-teal-900 disabled:bg-slate-200 disabled:text-slate-400 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
                <p className="mt-1.5 px-1 text-[10px] text-slate-400 flex items-center justify-between gap-2">
                  <span>Enter to send · Shift+Enter new line</span>
                  <span className="tabular-nums">
                    {depth === 'fast' ? 'Flash Lite' : 'Gemini Helium'}
                  </span>
                </p>
              </div>
            </motion.section>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
