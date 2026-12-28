import { GoogleGenAI } from '@google/genai';

export type AiFocusArea = 'all' | 'attendance' | 'academics' | 'fees' | 'staff' | 'complaints';

export interface SchoolMetricsSnapshot {
  schoolName: string;
  academicSession: string;
  selectedDate: string;
  userRole: string;
  totalStudents: number;
  totalClasses: number;
  totalStaff: number;
  teachingStaff: number;
  nonTeachingStaff: number;
  studentAttendancePct: number | null;
  prevStudentAttendancePct: number | null;
  studentAbsentCount: number;
  staffAttendancePct: number | null;
  staffLateCount: number;
  staffAbsentCount: number;
  minAttendanceThresholdPct: number;
  feeCollectionRatePct: number | null;
  feesCollectedINR: number | null;
  feesOutstandingINR: number | null;
  overdueFeeAccounts: number | null;
  latestExamName: string;
  academicAvgPct: number | null;
  flaggedStudentsCount: number;
  unreviewedFlagsCount: number;
  pendingLeavesCount: number;
  substituteSlotsToday: number;
  overdueTasksCount: number;
  unresolvedComplaintsCount: number;
  escalatedComplaintsCount: number;
  weakSubjects: Array<{ subject: string; avgPct: number }>;
  focusArea: AiFocusArea;
  canSeeFinance: boolean;
}

export interface AiSuggestionItem {
  id: string;
  priority: 'high' | 'medium' | 'low';
  area: 'Attendance' | 'Academics' | 'Fees' | 'Staff' | 'Complaints' | 'Operations';
  title: string;
  action: string;
  expectedImpact: string;
  linkPath: string;
}

export interface AiSuggestionsResult {
  summary: string;
  suggestions: AiSuggestionItem[];
  generatedAt: string;
  model: string;
}

const ALLOWED_FOCUS_AREAS = new Set<AiFocusArea>([
  'all',
  'attendance',
  'academics',
  'fees',
  'staff',
  'complaints',
]);

const ALLOWED_LINK_PATHS = new Set<string>([
  '/dashboard',
  '/students',
  '/students?tab=attendance',
  '/students?tab=attention',
  '/students?tab=exams',
  '/staff',
  '/staff?tab=attendance',
  '/staff?tab=leave',
  '/staff?tab=tasks',
  '/staff?tab=substitutes',
  '/complaints',
  '/fees',
  '/fees?status=overdue',
  '/settings',
  '/campus-3d',
]);

const MODEL_CANDIDATES: ReadonlyArray<{
  model: string;
  thinkingLevel?: 'minimal' | 'low';
}> = [
  // Fast free-tier default for structured JSON recommendations (defaults to minimal thinking)
  { model: 'gemini-3.5-flash-lite' },
  // Secondary free-tier fallback if the primary model hits transient demand/5xx/timeout
  { model: 'gemini-helium', thinkingLevel: 'low' },
];
const REQUEST_TIMEOUT_MS = 12_000;

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

function cleanInt(value: unknown, min: number, max: number, fallback = 0): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function cleanNullableInt(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function sanitizeMetricsSnapshot(raw: unknown, callerRole: string): SchoolMetricsSnapshot {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    const err = new Error('Metrics snapshot object is required.');
    (err as { status?: number }).status = 400;
    throw err;
  }

  const input = raw as Record<string, unknown>;
  const canSeeFinance =
    callerRole === 'school_admin' ||
    callerRole === 'principal' ||
    callerRole === 'accounts_staff';

  const rawFocus = cleanText(input.focusArea, 24).toLowerCase() as AiFocusArea;
  const focusArea: AiFocusArea = ALLOWED_FOCUS_AREAS.has(rawFocus)
    ? rawFocus === 'fees' && !canSeeFinance
      ? 'all'
      : rawFocus
    : 'all';

  const weakSubjectsRaw = Array.isArray(input.weakSubjects) ? input.weakSubjects : [];
  const weakSubjects = weakSubjectsRaw
    .slice(0, 6)
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as Record<string, unknown>;
      const subject = cleanText(obj.subject, 60);
      if (!subject) return null;
      return {
        subject,
        avgPct: cleanInt(obj.avgPct, 0, 100, 0),
      };
    })
    .filter((x): x is { subject: string; avgPct: number } => Boolean(x));

  return {
    schoolName: cleanText(input.schoolName, 120) || 'School Campus',
    academicSession: cleanText(input.academicSession, 32) || 'Current Session',
    selectedDate: cleanText(input.selectedDate, 16) || new Date().toISOString().slice(0, 10),
    userRole: cleanText(callerRole, 32) || 'principal',
    totalStudents: cleanInt(input.totalStudents, 0, 100_000),
    totalClasses: cleanInt(input.totalClasses, 0, 500),
    totalStaff: cleanInt(input.totalStaff, 0, 20_000),
    teachingStaff: cleanInt(input.teachingStaff, 0, 20_000),
    nonTeachingStaff: cleanInt(input.nonTeachingStaff, 0, 20_000),
    studentAttendancePct: cleanNullableInt(input.studentAttendancePct, 0, 100),
    prevStudentAttendancePct: cleanNullableInt(input.prevStudentAttendancePct, 0, 100),
    studentAbsentCount: cleanInt(input.studentAbsentCount, 0, 100_000),
    staffAttendancePct: cleanNullableInt(input.staffAttendancePct, 0, 100),
    staffLateCount: cleanInt(input.staffLateCount, 0, 20_000),
    staffAbsentCount: cleanInt(input.staffAbsentCount, 0, 20_000),
    minAttendanceThresholdPct: cleanInt(input.minAttendanceThresholdPct, 0, 100, 75),
    feeCollectionRatePct: canSeeFinance ? cleanNullableInt(input.feeCollectionRatePct, 0, 100) : null,
    feesCollectedINR: canSeeFinance ? cleanNullableInt(input.feesCollectedINR, 0, 5_000_000_000) : null,
    feesOutstandingINR: canSeeFinance ? cleanNullableInt(input.feesOutstandingINR, 0, 5_000_000_000) : null,
    overdueFeeAccounts: canSeeFinance ? cleanNullableInt(input.overdueFeeAccounts, 0, 100_000) : null,
    latestExamName: cleanText(input.latestExamName, 80) || 'Latest Assessment',
    academicAvgPct: cleanNullableInt(input.academicAvgPct, 0, 100),
    flaggedStudentsCount: cleanInt(input.flaggedStudentsCount, 0, 100_000),
    unreviewedFlagsCount: cleanInt(input.unreviewedFlagsCount, 0, 100_000),
    pendingLeavesCount: cleanInt(input.pendingLeavesCount, 0, 10_000),
    substituteSlotsToday: cleanInt(input.substituteSlotsToday, 0, 5_000),
    overdueTasksCount: cleanInt(input.overdueTasksCount, 0, 10_000),
    unresolvedComplaintsCount: cleanInt(input.unresolvedComplaintsCount, 0, 10_000),
    escalatedComplaintsCount: cleanInt(input.escalatedComplaintsCount, 0, 10_000),
    weakSubjects,
    focusArea,
    canSeeFinance,
  };
}

function getSafeLinkPath(raw: unknown, area: string, canSeeFinance: boolean): string {
  const candidate = cleanText(raw, 80);
  if (ALLOWED_LINK_PATHS.has(candidate)) {
    if (!canSeeFinance && candidate.startsWith('/fees')) return '/dashboard';
    return candidate;
  }
  switch (area) {
    case 'Attendance':
      return '/students?tab=attendance';
    case 'Academics':
      return '/students?tab=attention';
    case 'Fees':
      return canSeeFinance ? '/fees?status=overdue' : '/dashboard';
    case 'Staff':
      return '/staff?tab=leave';
    case 'Complaints':
      return '/complaints';
    default:
      return '/dashboard';
  }
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s.`);
      (err as { status?: number; isTimeout?: boolean }).status = 504;
      (err as { isTimeout?: boolean }).isTimeout = true;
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

function isRetryableGeminiError(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const lower = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    lower.includes('timed out') ||
    lower.includes('high demand') ||
    lower.includes('unavailable') ||
    lower.includes('empty response') ||
    lower.includes('empty suggestions')
  );
}

function extractGeminiError(err: unknown): { status: number; message: string } {
  const rawStatus = (err as { status?: number })?.status;
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  if (rawStatus === 400 || lower.includes('api_key_invalid') || lower.includes('api key not valid')) {
    return {
      status: 400,
      message:
        'Your Gemini API key appears invalid. Please check it in Settings > Secrets and retry.',
    };
  }
  if (rawStatus === 403 || lower.includes('permission_denied')) {
    return {
      status: 403,
      message:
        'Gemini API access was denied for the current key. Please verify it in Settings > Secrets.',
    };
  }
  if (rawStatus === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      message:
        'Gemini API rate limit reached. Please wait a moment and click Retry, or check your quota in Settings > Secrets.',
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
      message:
        'The AI service is temporarily busy right now. Please wait a few seconds and click Retry.',
    };
  }
  return {
    status: rawStatus && rawStatus >= 400 && rawStatus < 600 ? rawStatus : 502,
    message: msg.slice(0, 320) || 'Unable to generate AI suggestions right now.',
  };
}

export async function generateDashboardAiSuggestions(
  snapshot: SchoolMetricsSnapshot
): Promise<AiSuggestionsResult> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error(
      'AI suggestions are not configured yet. Please add GEMINI_API_KEY in Settings > Secrets (or your server environment variables).'
    );
    (err as { status?: number }).status = 503;
    throw err;
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const allowedLinksList = Array.from(ALLOWED_LINK_PATHS)
    .filter((p) => snapshot.canSeeFinance || !p.startsWith('/fees'))
    .join(', ');

  const systemInstruction = [
    'You are an experienced school operations advisor helping Indian school leadership prioritize daily actions.',
    'Analyze only the provided aggregated metrics snapshot (zero student personal data is included).',
    'Never invent numbers, names, or issues that are not supported by the metrics.',
    'Give 3 to 5 concise, specific, practical recommendations ranked by urgency.',
    `Use only these linkPath values: ${allowedLinksList}.`,
    'Keep titles short (max 8 words), actions direct and concrete (max 24 words), and expectedImpact brief (max 14 words).',
    'Write in calm, clear, everyday English — avoid jargon or hype.',
  ].join(' ');

  const focusDirective =
    snapshot.focusArea === 'all'
      ? 'Focus across the highest-priority operational areas.'
      : `Prioritize actionable recommendations specifically for: ${snapshot.focusArea}.`;

  const prompt = [
    focusDirective,
    'Here is the current aggregated school snapshot in JSON:',
    JSON.stringify({
      school: snapshot.schoolName,
      session: snapshot.academicSession,
      date: snapshot.selectedDate,
      role: snapshot.userRole,
      students: snapshot.totalStudents,
      classes: snapshot.totalClasses,
      staff: {
        total: snapshot.totalStaff,
        teaching: snapshot.teachingStaff,
        nonTeaching: snapshot.nonTeachingStaff,
      },
      attendance: {
        studentPct: snapshot.studentAttendancePct,
        previousDayStudentPct: snapshot.prevStudentAttendancePct,
        studentsAbsent: snapshot.studentAbsentCount,
        minThresholdPct: snapshot.minAttendanceThresholdPct,
        staffPct: snapshot.staffAttendancePct,
        staffLate: snapshot.staffLateCount,
        staffAbsent: snapshot.staffAbsentCount,
      },
      academics: {
        latestExam: snapshot.latestExamName,
        averagePct: snapshot.academicAvgPct,
        flaggedStudents: snapshot.flaggedStudentsCount,
        unreviewedFlags: snapshot.unreviewedFlagsCount,
        lowestSubjects: snapshot.weakSubjects,
      },
      staffOperations: {
        pendingLeaveRequests: snapshot.pendingLeavesCount,
        substituteSlotsToday: snapshot.substituteSlotsToday,
        overdueAcademicTasks: snapshot.overdueTasksCount,
      },
      parentComplaints: {
        unresolved: snapshot.unresolvedComplaintsCount,
        escalated: snapshot.escalatedComplaintsCount,
      },
      ...(snapshot.canSeeFinance
        ? {
            feesINR: {
              collectionRatePct: snapshot.feeCollectionRatePct,
              collected: snapshot.feesCollectedINR,
              outstanding: snapshot.feesOutstandingINR,
              overdueAccounts: snapshot.overdueFeeAccounts,
            },
          }
        : {}),
    }),
  ].join('\n\n');

  const responseSchema = {
    type: 'object',
    properties: {
      summary: {
        type: 'string',
        description: 'A single concise sentence summarizing the school status today based on the metrics.',
      },
      suggestions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            priority: { type: 'string', enum: ['high', 'medium', 'low'] },
            area: {
              type: 'string',
              enum: ['Attendance', 'Academics', 'Fees', 'Staff', 'Complaints', 'Operations'],
            },
            title: { type: 'string' },
            action: { type: 'string' },
            expectedImpact: { type: 'string' },
            linkPath: { type: 'string' },
          },
          required: ['priority', 'area', 'title', 'action', 'expectedImpact', 'linkPath'],
        },
      },
    },
    required: ['summary', 'suggestions'],
  };

  let lastErr: unknown;
  for (let idx = 0; idx < MODEL_CANDIDATES.length; idx++) {
    const candidate = MODEL_CANDIDATES[idx];
    try {
      const requestPayload = {
        model: candidate.model,
        input: prompt,
        system_instruction: systemInstruction,
        ...(candidate.thinkingLevel
          ? { generation_config: { thinking_level: candidate.thinkingLevel } }
          : {}),
        response_format: {
          type: 'text' as const,
          mime_type: 'application/json' as const,
          schema: responseSchema,
        },
        store: false,
      };

      const interaction = await withTimeout(
        ai.interactions.create(requestPayload),
        REQUEST_TIMEOUT_MS,
        candidate.model
      );

      const rawOutput = extractInteractionText(interaction);
      if (!rawOutput) {
        throw new Error(`Empty response received from ${candidate.model}.`);
      }

      const parsed = JSON.parse(rawOutput) as {
        summary?: unknown;
        suggestions?: Array<Record<string, unknown>>;
      };

      const suggestions: AiSuggestionItem[] = (Array.isArray(parsed.suggestions) ? parsed.suggestions : [])
        .slice(0, 5)
        .map((item, sIdx) => {
          const rawPriority = cleanText(item.priority, 16).toLowerCase();
          const priority: 'high' | 'medium' | 'low' =
            rawPriority === 'high' || rawPriority === 'low' ? rawPriority : 'medium';
          const rawArea = cleanText(item.area, 24);
          const area: AiSuggestionItem['area'] =
            rawArea === 'Attendance' ||
            rawArea === 'Academics' ||
            rawArea === 'Fees' ||
            rawArea === 'Staff' ||
            rawArea === 'Complaints'
              ? rawArea === 'Fees' && !snapshot.canSeeFinance
                ? 'Operations'
                : rawArea
              : 'Operations';
          return {
            id: `ai-sug-${sIdx + 1}-${Date.now()}`,
            priority,
            area,
            title: cleanText(item.title, 90) || 'Review operational priority',
            action: cleanText(item.action, 220) || 'Open the module to take the next step.',
            expectedImpact: cleanText(item.expectedImpact, 140) || 'Improves daily execution.',
            linkPath: getSafeLinkPath(item.linkPath, area, snapshot.canSeeFinance),
          };
        });

      if (suggestions.length === 0) {
        throw new Error(`Empty suggestions array returned from ${candidate.model}.`);
      }

      return {
        summary:
          cleanText(parsed.summary, 240) ||
          'Review today’s highest-priority items below based on your current school metrics.',
        suggestions,
        generatedAt: new Date().toISOString(),
        model: candidate.model,
      };
    } catch (err) {
      lastErr = err;
      const hasFallback = idx < MODEL_CANDIDATES.length - 1;
      if (hasFallback && isRetryableGeminiError(err)) {
        continue;
      }
      break;
    }
  }

  const mapped = extractGeminiError(lastErr);
  const outErr = new Error(mapped.message);
  (outErr as { status?: number }).status = mapped.status;
  throw outErr;
}
