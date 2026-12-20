export type Language = 'ar' | 'en' | 'de';
export type ThemeMode = 'dark' | 'light' | 'system';
export type VoiceState = 'disconnected' | 'idle' | 'listening' | 'thinking' | 'speaking' | 'hidden';
export type VisualSourceKind = 'none' | 'screen' | 'camera';
export type VisualFrameMode = 'smart' | 'interval';
export type HelperKind = 'math' | 'code' | 'quick' | 'general';
export type VoiceEngineMode = 'live' | 'turn';

export interface AppSettings {
  voice: {
    engine: VoiceEngineMode;
    model: string;
    voice: string;
    store: false;
  };
  visual: {
    mode: VisualFrameMode;
    minIntervalSeconds: number;
    changeThreshold: number;
    maxWidth: number;
  };
  helper: {
    default: string;
    routes: Record<HelperKind, string>;
    fallback: string[];
    secondOpinion: string;
    summary: string;
    sendScreenshot: boolean;
    timeoutSeconds: number;
  };
  privacy: {
    blockedApps: string[];
    blockedTitles: string[];
  };
  hotkeys: {
    toggle: string;
    pushToTalk: string | null;
    snipAndAsk: string;
    mute: string;
  };
  learning: {
    notesFolder: string;
    summaries: boolean;
    memory: boolean;
    cards: boolean;
  };
  ui: {
    language: Language;
    theme: ThemeMode;
    overlay: {
      x: number | null;
      y: number | null;
      alwaysOnTop: boolean;
    };
  };
  mode: string;
  onboardingComplete?: boolean;
}

export interface ModeDefinition {
  id: string;
  name: Record<Language, string>;
  helper?: string;
  voice?: string;
  tools: string[];
  instructions: string;
  isDefault?: boolean;
}

export interface ReviewCard {
  id: string;
  question: string;
  answer: string;
  topic?: string;
  due: string; // ISO date string YYYY-MM-DD
  interval: number; // days
  ease: number; // SM-2 ease factor, default 2.5
  reps: number;
  createdAt: string;
  sourceSession?: string;
}

export interface SessionSummaryRecord {
  id: string;
  filename: string;
  createdAt: string;
  title: string;
  mode: string;
  language: string;
  content: string;
}

export interface HighlightOverlay {
  id: string;
  kind: 'box' | 'circle' | 'arrow';
  /** Normalized coordinates 0..1000 relative to the visual frame */
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
  label?: string;
  source: 'ocr' | 'area';
}

export interface SourceCitation {
  url: string;
  title?: string;
}

export interface ToolActivity {
  id: string;
  name: string;
  summary: string;
  durationMs?: number;
  disagreement?: boolean;
  helperUsed?: string;
  citations?: SourceCitation[];
  needsConfirmation?: boolean;
  status: 'running' | 'done' | 'error' | 'denied';
}

export interface TranscriptEntry {
  id: string;
  role: 'user' | 'pip' | 'system' | 'tool';
  text: string;
  timestamp: string;
  tool?: ToolActivity;
  imagePreview?: string;
  citations?: SourceCitation[];
  audioBase64?: string;
}

export interface PendingApproval {
  id: string;
  toolName: string;
  title: string;
  description: string;
  args: Record<string, unknown>;
  expiresAt: number; // timestamp ms (20s window)
}

export interface HelperAskResult {
  answer: string;
  helperUsed: string;
  durationMs: number;
  disagreement?: boolean;
  secondHelperUsed?: string;
  secondAnswer?: string;
  attempts: Array<{ spec: string; status: 'ok' | 'error'; error?: string }>;
  citations?: SourceCitation[];
}

export interface HealthStatus {
  ok: boolean;
  serverAiConfigured: boolean;
  primaryModel: string;
  liveModel: string;
  ttsModel: string;
  transcribeModel: string;
  availableHelpers: Array<{
    spec: string;
    label: string;
    kind: 'gemini' | 'fast' | 'reasoning';
    ready: boolean;
  }>;
  dataDirReady: boolean;
}
