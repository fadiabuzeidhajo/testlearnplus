import type {
  AppSettings,
  HealthStatus,
  HelperAskResult,
  HelperKind,
  ModeDefinition,
  ReviewCard,
  SessionSummaryRecord,
  ToolActivity,
} from '../../shared/types';

async function jsonRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  health: () => jsonRequest<HealthStatus>('/api/health'),

  getSettings: () => jsonRequest<{ settings: AppSettings; helperPrompt: string }>('/api/settings'),
  saveSettings: (settings: Partial<AppSettings>, helperPrompt?: string) =>
    jsonRequest<{ settings: AppSettings; helperPrompt: string }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ settings, helperPrompt }),
    }),

  listModes: () => jsonRequest<{ modes: ModeDefinition[] }>('/api/modes'),
  saveMode: (mode: ModeDefinition) =>
    jsonRequest<{ mode: ModeDefinition; modes: ModeDefinition[] }>('/api/modes', {
      method: 'POST',
      body: JSON.stringify(mode),
    }),
  deleteMode: (id: string) =>
    jsonRequest<{ ok: boolean; modes: ModeDefinition[] }>(`/api/modes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getLearning: () =>
    jsonRequest<{
      memory: string;
      maxMemoryChars: number;
      inbox: string;
      cards: ReviewCard[];
      dueCards: ReviewCard[];
      sessions: SessionSummaryRecord[];
    }>('/api/learning'),

  saveMemory: (content: string) =>
    jsonRequest<{ memory: string; maxMemoryChars: number }>('/api/learning/memory', {
      method: 'PUT',
      body: JSON.stringify({ content }),
    }),

  saveInbox: (content: string) =>
    jsonRequest<{ inbox: string }>('/api/learning/inbox', {
      method: 'PUT',
      body: JSON.stringify({ content }),
    }),

  addCard: (card: { question: string; answer: string; topic?: string }) =>
    jsonRequest<{ card: ReviewCard; cards: ReviewCard[]; dueCards: ReviewCard[] }>('/api/learning/cards', {
      method: 'POST',
      body: JSON.stringify(card),
    }),

  gradeCard: (id: string, quality: number) =>
    jsonRequest<{ card: ReviewCard; cards: ReviewCard[]; dueCards: ReviewCard[] }>(
      `/api/learning/cards/${encodeURIComponent(id)}/grade`,
      {
        method: 'POST',
        body: JSON.stringify({ quality }),
      }
    ),

  deleteCard: (id: string) =>
    jsonRequest<{ ok: boolean; cards: ReviewCard[]; dueCards: ReviewCard[] }>(
      `/api/learning/cards/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  recall: (q: string) =>
    jsonRequest<{ matches: Array<{ id: string; title: string; date: string; snippet: string }> }>(
      `/api/learning/recall?q=${encodeURIComponent(q)}`
    ),

  deleteSession: (filename: string) =>
    jsonRequest<{ ok: boolean; sessions: SessionSummaryRecord[] }>(
      `/api/learning/sessions/${encodeURIComponent(filename)}`,
      { method: 'DELETE' }
    ),

  clearLogs: () => jsonRequest<{ ok: boolean }>('/api/learning/logs', { method: 'DELETE' }),

  askHelper: (payload: {
    question: string;
    kind: HelperKind;
    important?: boolean;
    imageBase64?: string;
    withWeb?: boolean;
    privacyHidden?: boolean;
  }) =>
    jsonRequest<HelperAskResult>('/api/helper/ask', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  ocrImage: (imageBase64: string, focus?: string) =>
    jsonRequest<{ text: string }>('/api/vision/ocr', {
      method: 'POST',
      body: JSON.stringify({ imageBase64, focus }),
    }),

  transcribe: (audioBase64: string, mimeType: string) =>
    jsonRequest<{ text: string }>('/api/voice/transcribe', {
      method: 'POST',
      body: JSON.stringify({ audioBase64, mimeType }),
    }),

  tts: (text: string, voice?: string) =>
    jsonRequest<{ audioBase64: string; mimeType: string }>('/api/voice/tts', {
      method: 'POST',
      body: JSON.stringify({ text, voice }),
    }),

  pipTurn: (payload: {
    modeId: string;
    message: string;
    imageBase64?: string;
    privacyHidden?: boolean;
    history: Array<{ role: 'user' | 'pip'; text: string }>;
  }) =>
    jsonRequest<{
      reply: string;
      toolActivities: ToolActivity[];
      clientActions: Array<{ type: string; [key: string]: unknown }>;
      citations: Array<{ url: string; title?: string }>;
    }>('/api/pip/turn', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  summarizeSession: (modeId: string, transcript: Array<{ role: string; text: string }>) =>
    jsonRequest<{
      summary: SessionSummaryRecord | null;
      memory: string;
      addedCards: ReviewCard[];
      cards: ReviewCard[];
      dueCards: ReviewCard[];
      sessions: SessionSummaryRecord[];
    }>('/api/session/summarize', {
      method: 'POST',
      body: JSON.stringify({ modeId, transcript }),
    }),
};
