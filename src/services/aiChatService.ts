import { auth } from '../firebase/config';

export type ChatPersonaId = 'advisor' | 'academics' | 'comms' | 'finance';
export type ChatDepth = 'fast' | 'balanced' | 'deep';
export type ChatModelId = 'gemini-helium' | 'gemini-3.5-flash-lite';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  model?: ChatModelId;
}

export interface ChatSchoolContextPayload {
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

export interface SendChatRequest {
  messages: Array<{ role: 'user' | 'assistant'; text: string }>;
  persona: ChatPersonaId;
  depth: ChatDepth;
  schoolContext: ChatSchoolContextPayload;
}

export interface SendChatResponse {
  reply: string;
  model: ChatModelId;
  persona: ChatPersonaId;
  depth: ChatDepth;
  createdAt: string;
}

export async function sendSchoolChatMessage(payload: SendChatRequest): Promise<SendChatResponse> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to chat with the AI assistant.');
  }
  const idToken = await user.getIdToken();

  const resp = await fetch('/api/ai-chat', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = (await resp.json().catch(() => ({}))) as Partial<SendChatResponse> & {
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || `Unable to reach the assistant (HTTP ${resp.status}).`);
  }
  if (!data.reply) {
    throw new Error('The assistant returned an empty response. Please try again.');
  }

  return {
    reply: data.reply,
    model: (data.model === 'gemini-3.5-flash-lite' ? 'gemini-3.5-flash-lite' : 'gemini-helium'),
    persona: (data.persona as ChatPersonaId) || payload.persona,
    depth: (data.depth as ChatDepth) || payload.depth,
    createdAt: data.createdAt || new Date().toISOString(),
  };
}
