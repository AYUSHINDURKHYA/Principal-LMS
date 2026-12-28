import { GoogleGenAI } from '@google/genai';

export type ChatModelId = 'gemini-helium' | 'gemini-3.5-flash-lite';
export type ChatPersonaId = 'advisor' | 'academics' | 'comms' | 'finance';
export type ChatDepth = 'fast' | 'balanced' | 'deep';

export interface ChatTurnInput {
  role: 'user' | 'assistant';
  text: string;
}

export interface ChatSchoolContext {
  schoolName: string;
  academicSession: string;
  totalStudents: number;
  totalClasses: number;
  totalSections: number;
  totalStaff: number;
  studentAttendancePct: number | null;
  staffAttendancePct: number | null;
  academicAvgPct: number | null;
  pendingLeavesCount: number;
  openComplaintsCount: number;
  escalatedComplaintsCount: number;
  flaggedStudentsCount: number;
  feeCollectionPct?: number | null;
  feesOutstandingINR?: number | null;
  overdueFeeAccounts?: number | null;
}

export interface ChatRequestPayload {
  messages: ChatTurnInput[];
  persona: ChatPersonaId;
  depth: ChatDepth;
  schoolContext: ChatSchoolContext;
  userRole: string;
  canSeeFinance: boolean;
}

export interface ChatResponsePayload {
  reply: string;
  model: ChatModelId;
  persona: ChatPersonaId;
  depth: ChatDepth;
  createdAt: string;
}

const REQUEST_TIMEOUT_MS = 25_000;
const MAX_MESSAGES = 30;
const MAX_MESSAGE_LEN = 3_500;

const ALLOWED_PERSONAS = new Set<ChatPersonaId>(['advisor', 'academics', 'comms', 'finance']);
const ALLOWED_DEPTHS = new Set<ChatDepth>(['fast', 'balanced', 'deep']);

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

function cleanInt(value: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function cleanNullableInt(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function sanitizeChatPayload(raw: unknown, userRole: string): ChatRequestPayload {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    const err = new Error('Chat request body must be a JSON object.');
    (err as { status?: number }).status = 400;
    throw err;
  }

  const input = raw as Record<string, unknown>;
  const canSeeFinance =
    userRole === 'school_admin' ||
    userRole === 'principal' ||
    userRole === 'accounts_staff';

  const rawPersona = cleanText(input.persona, 20).toLowerCase() as ChatPersonaId;
  const persona: ChatPersonaId = ALLOWED_PERSONAS.has(rawPersona)
    ? rawPersona === 'finance' && !canSeeFinance
      ? 'advisor'
      : rawPersona
    : 'advisor';

  const rawDepth = cleanText(input.depth, 20).toLowerCase() as ChatDepth;
  const depth: ChatDepth = ALLOWED_DEPTHS.has(rawDepth) ? rawDepth : 'balanced';

  const rawMessages = Array.isArray(input.messages) ? input.messages : [];
  const messages: ChatTurnInput[] = [];
  for (const item of rawMessages.slice(-MAX_MESSAGES)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const role = rec.role === 'assistant' ? 'assistant' : rec.role === 'user' ? 'user' : null;
    const text = cleanText(rec.text, MAX_MESSAGE_LEN);
    if (role && text) {
      messages.push({ role, text });
    }
  }

  if (messages.length === 0 || messages[messages.length - 1].role !== 'user') {
    const err = new Error('Please include at least one user message to send.');
    (err as { status?: number }).status = 400;
    throw err;
  }

  const ctxRaw = (input.schoolContext && typeof input.schoolContext === 'object'
    ? input.schoolContext
    : {}) as Record<string, unknown>;

  const schoolContext: ChatSchoolContext = {
    schoolName: cleanText(ctxRaw.schoolName, 120) || 'School Campus',
    academicSession: cleanText(ctxRaw.academicSession, 32) || '2026-27',
    totalStudents: cleanInt(ctxRaw.totalStudents, 0, 100_000),
    totalClasses: cleanInt(ctxRaw.totalClasses, 0, 500),
    totalSections: cleanInt(ctxRaw.totalSections, 0, 2_000),
    totalStaff: cleanInt(ctxRaw.totalStaff, 0, 20_000),
    studentAttendancePct: cleanNullableInt(ctxRaw.studentAttendancePct, 0, 100),
    staffAttendancePct: cleanNullableInt(ctxRaw.staffAttendancePct, 0, 100),
    academicAvgPct: cleanNullableInt(ctxRaw.academicAvgPct, 0, 100),
    pendingLeavesCount: cleanInt(ctxRaw.pendingLeavesCount, 0, 10_000),
    openComplaintsCount: cleanInt(ctxRaw.openComplaintsCount, 0, 10_000),
    escalatedComplaintsCount: cleanInt(ctxRaw.escalatedComplaintsCount, 0, 10_000),
    flaggedStudentsCount: cleanInt(ctxRaw.flaggedStudentsCount, 0, 100_000),
    ...(canSeeFinance
      ? {
          feeCollectionPct: cleanNullableInt(ctxRaw.feeCollectionPct, 0, 100),
          feesOutstandingINR: cleanNullableInt(ctxRaw.feesOutstandingINR, 0, 5_000_000_000),
          overdueFeeAccounts: cleanNullableInt(ctxRaw.overdueFeeAccounts, 0, 100_000),
        }
      : {}),
  };

  return {
    messages,
    persona,
    depth,
    schoolContext,
    userRole: cleanText(userRole, 32) || 'principal',
    canSeeFinance,
  };
}

function buildSystemInstruction(payload: ChatRequestPayload): string {
  const { persona, schoolContext, userRole, canSeeFinance } = payload;

  const roleDirectives: Record<ChatPersonaId, string> = {
    advisor:
      'Role: Senior School Operations Advisor supporting the Principal and leadership team. Focus on crisp daily triage, institutional leadership, policy memos, staff coordination, and practical next steps.',
    academics:
      'Role: Academic Coordinator & Pedagogy Specialist. Help design lesson plans, exam recovery strategies, remedial timetables, subject interventions, and teacher observation checklists.',
    comms:
      'Role: Parent & School Communications Specialist. Draft warm, calm, professional Indian school circulars, parent messages, PTM notes, and empathetic complaint resolution letters ready to send.',
    finance:
      'Role: School Accounts & Fee Recovery Advisor. Advise on ethical fee collection follow-ups in INR, polite overdue reminders, concession policies, and clean financial review checklists.',
  };

  const contextLines = [
    `School: ${schoolContext.schoolName} (${schoolContext.academicSession})`,
    `Caller Role: ${userRole}`,
    `Totals: ${schoolContext.totalStudents} students, ${schoolContext.totalClasses} classes, ${schoolContext.totalSections} sections, ${schoolContext.totalStaff} staff`,
    `Attendance: Students ${schoolContext.studentAttendancePct !== null ? `${schoolContext.studentAttendancePct}%` : 'not marked yet'}, Staff ${schoolContext.staffAttendancePct !== null ? `${schoolContext.staffAttendancePct}%` : 'not marked yet'}`,
    `Academics: Latest avg ${schoolContext.academicAvgPct !== null ? `${schoolContext.academicAvgPct}%` : 'N/A'}, Flagged students ${schoolContext.flaggedStudentsCount}`,
    `Operations: ${schoolContext.pendingLeavesCount} pending staff leaves, ${schoolContext.openComplaintsCount} open complaints (${schoolContext.escalatedComplaintsCount} escalated)`,
  ];

  if (canSeeFinance) {
    contextLines.push(
      `Fees (INR): Collection ${schoolContext.feeCollectionPct ?? 0}%, Outstanding ₹${(schoolContext.feesOutstandingINR ?? 0).toLocaleString('en-IN')}, Overdue accounts ${schoolContext.overdueFeeAccounts ?? 0}`
    );
  } else {
    contextLines.push('Note: The caller does not have access to school finance/fee totals — politely redirect any private fee questions to an Administrator or Accounts Officer.');
  }

  return [
    roleDirectives[persona],
    'Use the live aggregated school snapshot below as factual context when relevant. Never fabricate student names, individual marks, phone numbers, or database records that were not shared.',
    'Keep responses well-structured, concise, and practical using short paragraphs and clean bullet points when helpful.',
    'Write in clear, respectful, everyday English suitable for Indian K-12 schools.',
    '--- Live Aggregated School Snapshot ---',
    ...contextLines,
  ].join('\n');
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s.`);
      (err as { status?: number }).status = 504;
      reject(err);
    }, timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function extractInteractionText(interaction: unknown): string {
  const rec = interaction as {
    output_text?: unknown;
    steps?: Array<{
      type?: unknown;
      content?: Array<{ type?: unknown; text?: unknown }>;
    }>;
  };
  if (typeof rec?.output_text === 'string' && rec.output_text.trim()) {
    return rec.output_text.trim();
  }
  if (Array.isArray(rec?.steps)) {
    const parts: string[] = [];
    for (const step of rec.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block?.type === 'text' && typeof block.text === 'string') {
            parts.push(block.text);
          }
        }
      }
    }
    return parts.join('').trim();
  }
  return '';
}

function mapGeminiError(err: unknown): { status: number; message: string } {
  const rawStatus = (err as { status?: number })?.status;
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  if (rawStatus === 400 || lower.includes('api_key_invalid') || lower.includes('api key not valid')) {
    return {
      status: 400,
      message: 'Your Gemini API key appears invalid. Please check it in Settings > Secrets and try again.',
    };
  }
  if (rawStatus === 403 || lower.includes('permission_denied')) {
    return {
      status: 403,
      message: 'Gemini API access was denied for the current key. Please verify it in Settings > Secrets.',
    };
  }
  if (rawStatus === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'Gemini rate limit reached. Please wait a moment and try again, or switch to Fast mode.',
    };
  }
  if (
    rawStatus === 503 ||
    rawStatus === 504 ||
    lower.includes('high demand') ||
    lower.includes('unavailable') ||
    lower.includes('timed out')
  ) {
    return {
      status: rawStatus === 504 ? 504 : 503,
      message: 'The assistant is temporarily busy right now. Please try again in a few seconds.',
    };
  }
  return {
    status: rawStatus && rawStatus >= 400 && rawStatus < 600 ? rawStatus : 502,
    message: msg.slice(0, 320) || 'Unable to generate a response right now.',
  };
}

export async function generateSchoolChatReply(
  payload: ChatRequestPayload
): Promise<ChatResponsePayload> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error(
      'AI Assistant is not configured yet. Please add GEMINI_API_KEY in Settings > Secrets.'
    );
    (err as { status?: number }).status = 503;
    throw err;
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  // Free-tier model routing strictly honoring declined paid-key preference
  const model: ChatModelId =
    payload.depth === 'fast' ? 'gemini-3.5-flash-lite' : 'gemini-helium';
  const thinkingLevel: 'low' | 'medium' | 'high' | undefined =
    model === 'gemini-helium'
      ? payload.depth === 'deep'
        ? 'high'
        : 'low'
      : undefined;

  const systemInstruction = buildSystemInstruction(payload);

  // Stateless multi-turn step replay (store: false — zero server retention)
  const inputSteps = payload.messages.map((m) => ({
    type: (m.role === 'user' ? 'user_input' : 'model_output') as 'user_input' | 'model_output',
    content: [{ type: 'text' as const, text: m.text }],
  }));

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model,
        input: inputSteps,
        system_instruction: systemInstruction,
        ...(thinkingLevel ? { generation_config: { thinking_level: thinkingLevel } } : {}),
        store: false,
      }),
      REQUEST_TIMEOUT_MS,
      model
    );

    const reply = extractInteractionText(interaction);
    if (!reply) {
      throw new Error(`Empty response received from ${model}.`);
    }

    return {
      reply,
      model,
      persona: payload.persona,
      depth: payload.depth,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    const mapped = mapGeminiError(err);
    const outErr = new Error(mapped.message);
    (outErr as { status?: number }).status = mapped.status;
    throw outErr;
  }
}
