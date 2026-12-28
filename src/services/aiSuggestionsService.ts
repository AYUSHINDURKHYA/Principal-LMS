import { auth } from '../firebase/config';

export type AiFocusArea = 'all' | 'attendance' | 'academics' | 'fees' | 'staff' | 'complaints';

export interface SchoolMetricsPayload {
  schoolName: string;
  academicSession: string;
  selectedDate: string;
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

export interface AiSuggestionsResponse {
  summary: string;
  suggestions: AiSuggestionItem[];
  generatedAt: string;
  model: string;
}

export async function fetchAiDashboardSuggestions(
  metrics: SchoolMetricsPayload
): Promise<AiSuggestionsResponse> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to generate AI suggestions.');
  }
  const idToken = await user.getIdToken();

  const resp = await fetch('/api/ai-suggestions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ metrics }),
  });

  const data = (await resp.json().catch(() => ({}))) as Partial<AiSuggestionsResponse> & {
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || `Unable to load AI suggestions (HTTP ${resp.status}).`);
  }

  return {
    summary: data.summary || '',
    suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
    generatedAt: data.generatedAt || new Date().toISOString(),
    model: data.model || '',
  };
}
