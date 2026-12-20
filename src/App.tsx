import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Download,
  ExternalLink,
  Loader2,
  Mic,
  MicOff,
  Play,
  Send,
  Square,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  HealthStatus,
  HighlightOverlay,
  Language,
  ModeDefinition,
  PendingApproval,
  ReviewCard,
  SessionSummaryRecord,
  ThemeMode,
  ToolActivity,
  TranscriptEntry,
  VisualSourceKind,
  VoiceState,
} from '../shared/types';
import { I18nThemeProvider, useI18n } from './i18n/I18nThemeContext';
import { api } from './platform/api';
import { checkPrivacyBlock, FrameGate } from './platform/frameGate';
import { float32ToInt16Base64, PcmPlaybackQueue, playWavBase64 } from './platform/liveAudio';
import { FloatingPipOrb } from './components/FloatingPipOrb';
import { ModesView } from './components/ModesView';
import { OnboardingModal } from './components/OnboardingModal';
import { ReviewView } from './components/ReviewView';
import { SafeMarkdown } from './components/SafeMarkdown';
import { SettingsView } from './components/SettingsView';
import { VisualStage } from './components/VisualStage';

type Page = 'home' | 'review' | 'modes' | 'settings';

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function downloadMarkdown(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function RigelWorkspace({
  initialSettings,
  initialHelperPrompt,
  initialHealth,
  initialModes,
}: {
  initialSettings: AppSettings;
  initialHelperPrompt: string;
  initialHealth: HealthStatus | null;
  initialModes: ModeDefinition[];
}) {
  const { t, language, setLanguage, setTheme } = useI18n();

  const [page, setPage] = useState<Page>('home');
  const [settings, setSettings] = useState<AppSettings>(initialSettings);
  const [helperPrompt, setHelperPrompt] = useState<string>(initialHelperPrompt);
  const [health, setHealth] = useState<HealthStatus | null>(initialHealth);
  const [modes, setModes] = useState<ModeDefinition[]>(initialModes);
  const [activeModeId, setActiveModeId] = useState<string>(initialSettings.mode || 'teacher');

  const [memory, setMemory] = useState('');
  const [maxMemoryChars, setMaxMemoryChars] = useState(2000);
  const [inbox, setInbox] = useState('');
  const [cards, setCards] = useState<ReviewCard[]>([]);
  const [dueCards, setDueCards] = useState<ReviewCard[]>([]);
  const [sessions, setSessions] = useState<SessionSummaryRecord[]>([]);

  const [voiceState, setVoiceState] = useState<VoiceState>('disconnected');
  const [sessionActive, setSessionActive] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [endingSession, setEndingSession] = useState(false);
  const [muted, setMuted] = useState(false);
  const [recordingTurn, setRecordingTurn] = useState(false);

  const [visualSource, setVisualSource] = useState<VisualSourceKind>('none');
  const [privacyHidden, setPrivacyHidden] = useState(false);
  const [privacyReason, setPrivacyReason] = useState<string | null>(null);
  const [highlights, setHighlights] = useState<HighlightOverlay[]>([]);
  const [snipMode, setSnipMode] = useState(false);
  const [framesSent, setFramesSent] = useState(0);

  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [inputText, setInputText] = useState('');
  const [pendingApproval, setPendingApproval] = useState<PendingApproval | null>(null);
  const [orbVisible, setOrbVisible] = useState(true);
  const [onboardingOpen, setOnboardingOpen] = useState(!initialSettings.onboardingComplete);
  const [toast, setToast] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const visualStreamRef = useRef<MediaStream | null>(null);
  const latestFrameRef = useRef<string | null>(null);
  const frameGateRef = useRef<FrameGate | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const playbackRef = useRef<PcmPlaybackQueue | null>(null);
  const turnRecorderRef = useRef<MediaRecorder | null>(null);
  const turnAudioElRef = useRef<HTMLAudioElement | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const mutedRef = useRef(muted);
  const privacyHiddenRef = useRef(privacyHidden);
  const visualSourceRef = useRef(visualSource);
  const settingsRef = useRef(settings);
  const transcriptRef = useRef(transcript);

  mutedRef.current = muted;
  privacyHiddenRef.current = privacyHidden;
  visualSourceRef.current = visualSource;
  settingsRef.current = settings;
  transcriptRef.current = transcript;

  const activeMode = modes.find((m) => m.id === activeModeId) ?? modes[0];

  const showToast = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setToast({ text, kind });
    setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  }, []);

  const refreshLearning = useCallback(async () => {
    try {
      const data = await api.getLearning();
      setMemory(data.memory);
      setMaxMemoryChars(data.maxMemoryChars);
      setInbox(data.inbox);
      setCards(data.cards);
      setDueCards(data.dueCards);
      setSessions(data.sessions);
    } catch {
      // Ignore transient refresh error
    }
  }, []);

  useEffect(() => {
    void refreshLearning();
  }, [refreshLearning]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [transcript]);

  const appendEntry = useCallback((entry: Omit<TranscriptEntry, 'id' | 'timestamp'>) => {
    const full: TranscriptEntry = {
      ...entry,
      id: makeId(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setTranscript((prev) => [...prev, full]);
    return full.id;
  }, []);

  const appendStreamingText = useCallback((role: 'user' | 'pip', chunk: string) => {
    setTranscript((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role && !last.tool && !last.imagePreview) {
        const updated = [...prev];
        updated[updated.length - 1] = { ...last, text: `${last.text}${chunk}` };
        return updated;
      }
      return [
        ...prev,
        {
          id: makeId(),
          role,
          text: chunk,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ];
    });
  }, []);

  const handleSaveSettings = useCallback(
    async (patch: Partial<AppSettings>, nextHelperPrompt?: string) => {
      const res = await api.saveSettings(patch, nextHelperPrompt);
      setSettings(res.settings);
      setHelperPrompt(res.helperPrompt);
      if (res.settings.ui.language !== language) setLanguage(res.settings.ui.language);
      setTheme(res.settings.ui.theme);
    },
    [language, setLanguage, setTheme]
  );

  /* ==================== Client Tool Actions ==================== */

  const handleClientAction = useCallback(
    async (action: { type: string; [key: string]: unknown }) => {
      if (action.type === 'highlight' && action.overlay) {
        const overlay = action.overlay as HighlightOverlay;
        setHighlights((prev) => [...prev.slice(-4), overlay]);
      } else if (action.type === 'clear_highlights') {
        setHighlights([]);
      } else if (action.type === 'switch_mode' && typeof action.modeId === 'string') {
        setActiveModeId(action.modeId);
        void handleSaveSettings({ mode: action.modeId });
      } else if (action.type === 'cards_updated') {
        void refreshLearning();
      } else if (action.type === 'request_clipboard') {
        try {
          const clipText = await navigator.clipboard.readText();
          appendEntry({
            role: 'tool',
            text: `Clipboard (${clipText.length} chars)`,
            tool: { id: makeId(), name: 'read_clipboard', summary: clipText.slice(0, 120) || '(empty)', status: 'done' },
          });
        } catch {
          showToast(t('clipboardDenied'), 'error');
        }
      } else if (action.type === 'request_confirmation') {
        setPendingApproval({
          id: makeId(),
          toolName: String(action.toolName || 'action'),
          title: String(action.title || 'Action'),
          description: String(action.description || ''),
          args: (action.args as Record<string, unknown>) || {},
          expiresAt: Date.now() + 20_000,
        });
      }
    },
    [appendEntry, handleSaveSettings, refreshLearning, showToast, t]
  );

  const handleApprovePending = useCallback(() => {
    if (!pendingApproval) return;
    if (pendingApproval.toolName === 'export_session_report') {
      const title = String(pendingApproval.args.title || 'Rigel Learn Session');
      const md = [
        `# ${title}`,
        '',
        ...transcriptRef.current
          .filter((e) => e.role === 'user' || e.role === 'pip')
          .map((e) => `**${e.role === 'user' ? 'User' : 'Pip'}:** ${e.text}`),
      ].join('\n\n');
      downloadMarkdown(`rigel-report-${new Date().toISOString().slice(0, 10)}.md`, md);
      showToast(t('reportExported'));
    }
    setPendingApproval(null);
  }, [pendingApproval, showToast, t]);

  const handleDenyPending = useCallback(() => {
    setPendingApproval(null);
  }, []);

  /* ==================== Visual Source + FrameGate + PrivacyGuard ==================== */

  const stopVisual = useCallback(() => {
    visualStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    visualStreamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setVisualSource('none');
    setSnipMode(false);
    setHighlights([]);
    latestFrameRef.current = null;
    frameGateRef.current?.reset();
    setPrivacyHidden(false);
    setPrivacyReason(null);
  }, []);

  const attachVisualStream = useCallback(
    (stream: MediaStream, kind: VisualSourceKind) => {
      stopVisual();
      visualStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        void videoRef.current.play().catch(() => {});
      }
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => stopVisual();
        const blocked = checkPrivacyBlock(
          track.label || '',
          settingsRef.current.privacy.blockedApps,
          settingsRef.current.privacy.blockedTitles
        );
        if (blocked) {
          setPrivacyHidden(true);
          setPrivacyReason(blocked);
          setVoiceState('hidden');
        }
      }
      if (!frameGateRef.current) frameGateRef.current = new FrameGate();
      frameGateRef.current.reset();
      setVisualSource(kind);
    },
    [stopVisual]
  );

  const startScreenShare = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 10, max: 15 } },
        audio: false,
      });
      attachVisualStream(stream, 'screen');
    } catch {
      // User cancelled picker
    }
  }, [attachVisualStream]);

  const startCameraShare = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      attachVisualStream(stream, 'camera');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    }
  }, [attachVisualStream, showToast, t]);

  const togglePrivacyPause = useCallback(() => {
    setPrivacyHidden((prev) => {
      const next = !prev;
      setPrivacyReason(null);
      if (next) {
        latestFrameRef.current = null;
        if (sessionActive) setVoiceState('hidden');
      } else if (sessionActive) {
        setVoiceState('listening');
      }
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'privacy', hidden: next }));
      }
      return next;
    });
  }, [sessionActive]);

  // Periodic PrivacyGuard check + FrameGate evaluator (every 500ms)
  useEffect(() => {
    const id = setInterval(() => {
      const stream = visualStreamRef.current;
      if (stream) {
        const label = stream.getVideoTracks()[0]?.label ?? '';
        const matched = checkPrivacyBlock(
          `${label} ${document.title}`,
          settingsRef.current.privacy.blockedApps,
          settingsRef.current.privacy.blockedTitles
        );
        if (matched && !privacyHiddenRef.current) {
          setPrivacyHidden(true);
          setPrivacyReason(matched);
          latestFrameRef.current = null;
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'privacy', hidden: true }));
          }
          return;
        }
      }

      if (visualSourceRef.current === 'none' || privacyHiddenRef.current || !videoRef.current) return;
      if (!frameGateRef.current) frameGateRef.current = new FrameGate();

      const frame = frameGateRef.current.evaluate(videoRef.current, settingsRef.current.visual);
      if (frame) {
        latestFrameRef.current = frame;
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'image', image: frame }));
          setFramesSent((c) => c + 1);
        }
      }
    }, 500);
    return () => clearInterval(id);
  }, []);

  /* ==================== Live Audio Cleanup & Session Management ==================== */

  const teardownLiveMedia = useCallback(() => {
    if (micProcessorRef.current) {
      micProcessorRef.current.disconnect();
      micProcessorRef.current.onaudioprocess = null;
      micProcessorRef.current = null;
    }
    if (micCtxRef.current && micCtxRef.current.state !== 'closed') {
      void micCtxRef.current.close();
      micCtxRef.current = null;
    }
    micStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    micStreamRef.current = null;
    playbackRef.current?.dispose();
    playbackRef.current = null;
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    turnAudioElRef.current?.pause();
    turnAudioElRef.current = null;
  }, []);

  useEffect(() => () => {
    teardownLiveMedia();
    stopVisual();
  }, [stopVisual, teardownLiveMedia]);

  const startSession = useCallback(async () => {
    if (sessionActive || connecting) return;
    setConnecting(true);
    setHighlights([]);

    if (settings.voice.engine === 'turn') {
      setSessionActive(true);
      setConnecting(false);
      setVoiceState('idle');
      return;
    }

    try {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/live`);
      wsRef.current = ws;

      playbackRef.current = new PcmPlaybackQueue((speaking) => {
        if (!privacyHiddenRef.current) {
          setVoiceState(speaking ? 'speaking' : 'listening');
        }
      });

      ws.onopen = async () => {
        ws.send(
          JSON.stringify({
            type: 'start',
            modeId: activeModeId,
            voice: settings.voice.voice,
          })
        );

        try {
          const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          micStreamRef.current = micStream;
          const ctx = new AudioContext({ sampleRate: 16000 });
          micCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(micStream);
          const processor = ctx.createScriptProcessor(4096, 1, 1);
          micProcessorRef.current = processor;
          src.connect(processor);
          processor.connect(ctx.destination);
          processor.onaudioprocess = (e) => {
            if (mutedRef.current || ws.readyState !== WebSocket.OPEN) return;
            const b64 = float32ToInt16Base64(e.inputBuffer.getChannelData(0));
            ws.send(JSON.stringify({ type: 'audio', audio: b64 }));
          };
        } catch {
          showToast(t('onboardingMicError'), 'error');
        }
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data as string) as {
            type: string;
            data?: string;
            text?: string;
            message?: string;
            state?: VoiceState;
            id?: string;
            name?: string;
            summary?: string;
            durationMs?: number;
            disagreement?: boolean;
            helperUsed?: string;
            citations?: Array<{ url: string; title?: string }>;
            clientAction?: { type: string; [key: string]: unknown };
          };

          if (msg.type === 'ready') {
            setConnecting(false);
            setSessionActive(true);
            setVoiceState(privacyHiddenRef.current ? 'hidden' : 'listening');
            if (latestFrameRef.current && !privacyHiddenRef.current) {
              ws.send(JSON.stringify({ type: 'image', image: latestFrameRef.current }));
              setFramesSent((c) => c + 1);
            }
          } else if (msg.type === 'audio' && msg.data) {
            playbackRef.current?.enqueue(msg.data);
          } else if (msg.type === 'interrupted') {
            playbackRef.current?.clear();
          } else if (msg.type === 'input_transcript' && msg.text) {
            appendStreamingText('user', msg.text);
          } else if (msg.type === 'output_transcript' && msg.text) {
            appendStreamingText('pip', msg.text);
          } else if (msg.type === 'state' && msg.state && !privacyHiddenRef.current) {
            setVoiceState(msg.state);
          } else if (msg.type === 'tool_start' && msg.name) {
            appendEntry({
              role: 'tool',
              text: `${msg.name}...`,
              tool: { id: msg.id || makeId(), name: msg.name, summary: 'Running...', status: 'running' },
            });
          } else if (msg.type === 'tool_done' && msg.name) {
            setTranscript((prev) =>
              prev.map((entry) =>
                entry.tool?.id === msg.id
                  ? {
                      ...entry,
                      text: msg.summary || msg.name || '',
                      citations: msg.citations,
                      tool: {
                        id: msg.id || makeId(),
                        name: msg.name || '',
                        summary: msg.summary || '',
                        durationMs: msg.durationMs,
                        disagreement: msg.disagreement,
                        helperUsed: msg.helperUsed,
                        citations: msg.citations,
                        status: 'done',
                      },
                    }
                  : entry
              )
            );
            if (msg.clientAction) {
              void handleClientAction(msg.clientAction);
            }
          } else if (msg.type === 'tool_error' && msg.name) {
            setTranscript((prev) =>
              prev.map((entry) =>
                entry.tool?.id === msg.id
                  ? {
                      ...entry,
                      text: msg.summary || 'Tool error',
                      tool: { id: msg.id || makeId(), name: msg.name || '', summary: msg.summary || '', status: 'error' },
                    }
                  : entry
              )
            );
          } else if (msg.type === 'error') {
            showToast(msg.message || t('errorGeneric'), 'error');
            setConnecting(false);
          } else if (msg.type === 'closed') {
            setSessionActive(false);
            setConnecting(false);
            setVoiceState('disconnected');
          }
        } catch {
          // Ignore malformed server payload
        }
      };

      ws.onerror = () => {
        showToast(t('errorGeneric'), 'error');
        setConnecting(false);
        setSessionActive(false);
        setVoiceState('disconnected');
      };

      ws.onclose = () => {
        setConnecting(false);
        setSessionActive(false);
        setVoiceState('disconnected');
      };
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
      setConnecting(false);
      setVoiceState('disconnected');
    }
  }, [activeModeId, appendEntry, appendStreamingText, connecting, handleClientAction, sessionActive, settings.voice.engine, settings.voice.voice, showToast, t]);

  const stopSession = useCallback(async () => {
    const captured = [...transcriptRef.current];
    teardownLiveMedia();
    setSessionActive(false);
    setConnecting(false);
    setVoiceState('disconnected');

    const hasDialogue = captured.some((e) => e.role === 'user' || e.role === 'pip');
    if (hasDialogue && (settings.learning.summaries || settings.learning.memory || settings.learning.cards)) {
      setEndingSession(true);
      try {
        const res = await api.summarizeSession(activeModeId, captured);
        setMemory(res.memory);
        setCards(res.cards);
        setDueCards(res.dueCards);
        setSessions(res.sessions);
        showToast(t('summaryCreatedToast', { cards: res.addedCards.length }));
      } catch (err) {
        showToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
      } finally {
        setEndingSession(false);
      }
    }
  }, [activeModeId, settings.learning.cards, settings.learning.memory, settings.learning.summaries, showToast, t, teardownLiveMedia]);

  /* ==================== Send Text / Turn-Based Voice / Snip & Ask ==================== */

  const sendTextMessage = useCallback(
    async (text: string, customImage?: string) => {
      const cleaned = text.trim();
      if (!cleaned && !customImage) return;

      const currentFrame =
        customImage ??
        (privacyHiddenRef.current
          ? undefined
          : visualSourceRef.current !== 'none' && videoRef.current
            ? (frameGateRef.current ?? new FrameGate()).exportFrame(videoRef.current, settingsRef.current.visual.maxWidth) ?? undefined
            : latestFrameRef.current ?? undefined);

      appendEntry({
        role: 'user',
        text: cleaned || t('snipAndAsk'),
        imagePreview: customImage,
      });

      if (wsRef.current?.readyState === WebSocket.OPEN && settings.voice.engine === 'live') {
        if (currentFrame && !privacyHiddenRef.current) {
          wsRef.current.send(JSON.stringify({ type: 'image', image: currentFrame }));
          setFramesSent((c) => c + 1);
        }
        if (cleaned) {
          wsRef.current.send(JSON.stringify({ type: 'text', text: cleaned }));
        }
        setVoiceState('thinking');
        return;
      }

      // Turn-based fallback / direct text chat (always works even without Live WebSocket!)
      setVoiceState('thinking');
      try {
        const history = transcriptRef.current
          .filter((e): e is TranscriptEntry & { role: 'user' | 'pip' } => e.role === 'user' || e.role === 'pip')
          .slice(-12)
          .map((e) => ({ role: e.role, text: e.text }));

        const res = await api.pipTurn({
          modeId: activeModeId,
          message: cleaned || 'Explain and help me with this selected region of my screen.',
          imageBase64: currentFrame,
          privacyHidden: privacyHiddenRef.current,
          history,
        });

        for (const activity of res.toolActivities) {
          appendEntry({
            role: 'tool',
            text: activity.summary,
            tool: activity,
            citations: activity.citations,
          });
        }
        for (const action of res.clientActions) {
          await handleClientAction(action);
        }

        appendEntry({
          role: 'pip',
          text: res.reply,
          citations: res.citations,
        });

        // Optional TTS playback in turn-based mode when unmuted and session active
        if (sessionActive && !mutedRef.current) {
          try {
            const ttsRes = await api.tts(res.reply, settings.voice.voice);
            setVoiceState('speaking');
            turnAudioElRef.current = playWavBase64(ttsRes.audioBase64, () => {
              setVoiceState(sessionActive ? 'idle' : 'disconnected');
            });
          } catch {
            setVoiceState(sessionActive ? 'idle' : 'disconnected');
          }
        } else {
          setVoiceState(sessionActive ? 'idle' : 'disconnected');
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
        setVoiceState(sessionActive ? 'idle' : 'disconnected');
      }
    },
    [activeModeId, appendEntry, handleClientAction, sessionActive, settings.voice.engine, settings.voice.voice, showToast, t]
  );

  const handleTurnVoiceToggle = async () => {
    if (recordingTurn) {
      turnRecorderRef.current?.stop();
      setRecordingTurn(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream);
      turnRecorderRef.current = recorder;
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const dataUrl = String(reader.result || '');
          try {
            setVoiceState('thinking');
            const tr = await api.transcribe(dataUrl, blob.type || 'audio/webm');
            if (tr.text) {
              await sendTextMessage(tr.text);
            } else {
              setVoiceState(sessionActive ? 'idle' : 'disconnected');
            }
          } catch (err) {
            showToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
            setVoiceState(sessionActive ? 'idle' : 'disconnected');
          }
        };
        reader.readAsDataURL(blob);
      };
      recorder.start();
      setRecordingTurn(true);
      setVoiceState('listening');
    } catch {
      showToast(t('onboardingMicError'), 'error');
    }
  };

  const handleSnipCaptured = useCallback(
    async (rect: { x: number; y: number; w: number; h: number }) => {
      setSnipMode(false);
      if (!videoRef.current || privacyHiddenRef.current) return;
      const cropped = (frameGateRef.current ?? new FrameGate()).cropRegion(videoRef.current, rect);
      if (!cropped) return;
      latestFrameRef.current = cropped;
      const prompt = inputText.trim() || 'Explain what is inside this selected screenshot region.';
      setInputText('');
      await sendTextMessage(prompt, cropped);
    },
    [inputText, sendTextMessage]
  );

  const handleReadOcr = useCallback(async () => {
    if (!videoRef.current || privacyHiddenRef.current) return;
    const frame = (frameGateRef.current ?? new FrameGate()).exportFrame(videoRef.current, settings.visual.maxWidth, 0.88);
    if (!frame) return;
    try {
      const res = await api.ocrImage(frame);
      appendEntry({
        role: 'tool',
        text: res.text || '(No text found)',
        tool: { id: makeId(), name: 'read_screen_text', summary: `OCR (${res.text.length} chars)`, status: 'done' },
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    }
  }, [appendEntry, settings.visual.maxWidth, showToast, t]);

  const handleSwitchMode = useCallback(
    (modeId: string) => {
      setActiveModeId(modeId);
      void handleSaveSettings({ mode: modeId });
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'switch_mode', modeId }));
      }
    },
    [handleSaveSettings]
  );

  const handleClearLogs = useCallback(async () => {
    if (!window.confirm(t('clearLogsConfirm'))) return;
    await api.clearLogs();
    await refreshLearning();
  }, [refreshLearning, t]);

  // In-app keyboard shortcuts (Alt+Space toggle orb, Alt+S snip, Alt+M mute)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.code === 'Space') {
        e.preventDefault();
        setOrbVisible((v) => !v);
      } else if (e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setPage('home');
        if (visualSourceRef.current !== 'none') setSnipMode((v) => !v);
      } else if (e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setMuted((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleComposerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    const msg = inputText;
    setInputText('');
    await sendTextMessage(msg);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface)]/90 backdrop-blur-md">
        <div className="mx-auto max-w-[1360px] flex items-center justify-between gap-8 px-4 sm:px-6 h-16">
          {/* Zone 1: Single-line wordmark */}
          <button
            type="button"
            onClick={() => setPage('home')}
            className="text-base sm:text-lg font-bold tracking-tight text-[var(--text)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t('appName')}
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[var(--text-muted)]">
            {([
              { id: 'home', label: t('navHome') },
              { id: 'review', label: t('navReview') },
              { id: 'modes', label: t('navModes') },
              { id: 'settings', label: t('navSettings') },
            ] as Array<{ id: Page; label: string }>).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPage(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  page === item.id
                    ? 'border-[var(--accent)] text-[var(--text)]'
                    : 'border-transparent hover:text-[var(--text)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={connecting || endingSession}
              onClick={sessionActive ? () => void stopSession() : () => void startSession()}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                sessionActive
                  ? 'bg-[var(--danger)] text-white hover:opacity-90'
                  : 'bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)]'
              }`}
            >
              {connecting || endingSession ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : sessionActive ? (
                <Square className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" />
              )}
              {endingSession
                ? t('endingSession')
                : connecting
                  ? t('connecting')
                  : sessionActive
                    ? t('stopSession')
                    : t('startSession')}
            </button>
          </div>
        </div>

        {/* Mobile Nav Strip */}
        <nav className="flex md:hidden items-center gap-1 px-3 pb-2 overflow-x-auto">
          {([
            { id: 'home', label: t('navHome') },
            { id: 'review', label: t('navReview') },
            { id: 'modes', label: t('navModes') },
            { id: 'settings', label: t('navSettings') },
          ] as Array<{ id: Page; label: string }>).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPage(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                page === item.id
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 mx-auto w-full max-w-[1360px] px-4 sm:px-6 py-6 pb-28">
        {/* Inline Toast Banner */}
        {toast && (
          <div
            className={`mb-4 flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs ${
              toast.kind === 'error'
                ? 'border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)]'
                : 'border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[var(--text)]'
            }`}
          >
            <span>{toast.text}</span>
            <button type="button" onClick={() => setToast(null)} className="cursor-pointer opacity-70 hover:opacity-100">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {page === 'home' && (
          <div className="space-y-6">
            {/* Hero Live Workspace Split */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Left/Start: Visual Stage (Screen / Camera + Highlights + Snip) */}
              <div className="lg:col-span-7 flex flex-col gap-3">
                <VisualStage
                  videoRef={videoRef}
                  visualSource={visualSource}
                  privacyHidden={privacyHidden}
                  privacyReason={privacyReason}
                  highlights={highlights}
                  snipMode={snipMode}
                  framesSent={framesSent}
                  onStartScreen={startScreenShare}
                  onStartCamera={startCameraShare}
                  onStopVisual={stopVisual}
                  onToggleSnip={() => setSnipMode((v) => !v)}
                  onSnipCaptured={handleSnipCaptured}
                  onClearHighlights={() => setHighlights([])}
                  onTogglePrivacy={togglePrivacyPause}
                  onReadOcr={handleReadOcr}
                />

                {/* Mode Switcher Strip */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {modes.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleSwitchMode(m.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                        activeModeId === m.id
                          ? 'bg-[var(--surface)] border-[var(--accent)] text-[var(--text)]'
                          : 'bg-transparent border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      {m.name[language] || m.name.en}
                    </button>
                  ))}
                </div>
              </div>

              {/* Right/End: Live Transcript & Composer */}
              <div className="lg:col-span-5 flex flex-col rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden min-h-[440px] max-h-[620px]">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--border)] bg-[var(--surface-subtle)]/50">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-bold text-[var(--text)]">{t('pipName')}</span>
                    <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                    <span className="text-[var(--text-muted)]">
                      {activeMode?.name[language] || activeMode?.name.en}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {transcript.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPendingApproval({
                            id: makeId(),
                            toolName: 'export_session_report',
                            title: t('exportReportLabel'),
                            description: 'Download current conversation as Markdown.',
                            args: { title: 'Rigel Learn Session' },
                            expiresAt: Date.now() + 20_000,
                          })
                        }
                        title={t('exportReportLabel')}
                        className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface)] cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Transcript Messages */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {transcript.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center p-6">
                      <p className="text-sm font-semibold text-[var(--text)] mb-1">{t('emptyTranscriptTitle')}</p>
                      <p className="text-xs text-[var(--text-muted)] max-w-xs leading-relaxed">
                        {t('emptyTranscriptDesc')}
                      </p>
                    </div>
                  ) : (
                    transcript.map((entry) => {
                      if (entry.role === 'tool' && entry.tool) {
                        const tool: ToolActivity = entry.tool;
                        return (
                          <div
                            key={entry.id}
                            className={`rounded-lg border px-3 py-2 text-xs space-y-1 ${
                              tool.disagreement
                                ? 'border-[var(--warning)]/40 bg-[var(--warning-soft)]'
                                : tool.status === 'error'
                                  ? 'border-[var(--danger)]/35 bg-[var(--danger-soft)]'
                                  : 'border-[var(--border)] bg-[var(--surface-subtle)]/55'
                            }`}
                          >
                            <div className="flex items-center gap-2 text-[var(--text-muted)]">
                              {tool.disagreement ? (
                                <AlertTriangle className="w-3.5 h-3.5 text-[var(--warning)] shrink-0" />
                              ) : tool.status === 'running' ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                              ) : (
                                <Wrench className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span className="font-mono text-[11px]" dir="ltr">{tool.name}</span>
                              {tool.durationMs != null && (
                                <span className="tabular-nums text-[11px]">· {(tool.durationMs / 1000).toFixed(1)}s</span>
                              )}
                            </div>
                            <p className="text-[var(--text)] leading-relaxed break-words">
                              {tool.disagreement ? t('disagreementBanner') : entry.text}
                            </p>
                            {entry.citations && entry.citations.length > 0 && (
                              <div className="pt-1 flex flex-wrap gap-2">
                                {entry.citations.map((c, idx) => (
                                  <a
                                    key={idx}
                                    href={c.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[11px] text-[var(--accent)] hover:underline"
                                  >
                                    {c.title || c.url}
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      }

                      const isUser = entry.role === 'user';
                      return (
                        <div key={entry.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                          <div
                            className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm ${
                              isUser
                                ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                                : 'bg-[var(--surface-subtle)] text-[var(--text)]'
                            }`}
                          >
                            {entry.imagePreview && (
                              <img
                                src={entry.imagePreview}
                                alt="Snipped region"
                                referrerPolicy="no-referrer"
                                className="rounded-lg mb-2 max-h-36 object-contain border border-white/20"
                              />
                            )}
                            {isUser ? (
                              <p className="whitespace-pre-wrap leading-relaxed">{entry.text}</p>
                            ) : (
                              <SafeMarkdown content={entry.text} />
                            )}
                          </div>
                          {entry.citations && entry.citations.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-2 px-1">
                              {entry.citations.map((c, idx) => (
                                <a
                                  key={idx}
                                  href={c.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] text-[var(--accent)] hover:underline"
                                >
                                  {c.title || c.url}
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              ))}
                            </div>
                          )}
                          <span className="mt-1 text-[10px] text-[var(--text-faint)] tabular-nums px-1">
                            {entry.timestamp}
                          </span>
                        </div>
                      );
                    })
                  )}
                  <div ref={transcriptEndRef} />
                </div>

                {/* Composer */}
                <form onSubmit={handleComposerSubmit} className="p-3 border-t border-[var(--border)] flex items-center gap-2 bg-[var(--surface)]">
                  {settings.voice.engine === 'live' ? (
                    <button
                      type="button"
                      onClick={() => setMuted((v) => !v)}
                      title={muted ? t('micUnmute') : t('micMute')}
                      className={`p-2 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                        muted
                          ? 'bg-[var(--danger-soft)] border-[var(--danger)]/40 text-[var(--danger)]'
                          : 'bg-[var(--surface-subtle)] border-[var(--border)] text-[var(--text)]'
                      }`}
                    >
                      {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleTurnVoiceToggle}
                      title={recordingTurn ? t('pushToTalkHold') : t('pushToTalk')}
                      className={`p-2 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                        recordingTurn
                          ? 'bg-[var(--danger)] border-[var(--danger)] text-white'
                          : 'bg-[var(--surface-subtle)] border-[var(--border)] text-[var(--text)]'
                      }`}
                    >
                      <Mic className="w-4 h-4" />
                    </button>
                  )}

                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder={t('sendTextPlaceholder')}
                    className="flex-1 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] placeholder:text-[var(--text-faint)] focus:outline-none focus:border-[var(--accent)]"
                  />

                  <button
                    type="submit"
                    disabled={!inputText.trim() || voiceState === 'thinking'}
                    className="inline-flex items-center justify-center rounded-lg p-2 bg-[var(--accent)] text-[var(--accent-text)] disabled:opacity-40 cursor-pointer shrink-0"
                    title={t('send')}
                  >
                    {voiceState === 'thinking' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                  </button>
                </form>
              </div>
            </div>

            {/* Bottom Summary Row (Due Cards · Recent Sessions · Inbox) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] mb-2">
                    <BookOpen className="w-4 h-4" />
                    <span>{t('dueCardsTitle')}</span>
                  </div>
                  <div className="text-2xl font-bold text-[var(--text)] tabular-nums">
                    {dueCards.length}
                  </div>
                  <p className="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
                    {t('dueCardsCount', { count: dueCards.length })}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPage('review')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer self-start"
                >
                  {t('openReview')}
                  <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                </button>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-semibold text-[var(--text-muted)]">{t('recentSessionsTitle')}</h3>
                  <span className="text-xs text-[var(--text-faint)] tabular-nums">{sessions.length}</span>
                </div>
                {sessions.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">{t('noSessionsTitle')}</p>
                ) : (
                  <div className="space-y-2">
                    {sessions.slice(0, 3).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setPage('review')}
                        className="w-full text-start flex items-center justify-between gap-2 text-xs hover:text-[var(--accent)] cursor-pointer"
                      >
                        <span className="truncate font-medium text-[var(--text)]">{s.title}</span>
                        <span className="text-[11px] text-[var(--text-faint)] tabular-nums shrink-0">
                          {s.createdAt.slice(5, 10)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-semibold text-[var(--text-muted)]">{t('inboxTitle')}</h3>
                </div>
                {inbox.trim() ? (
                  <p className="text-xs text-[var(--text)] whitespace-pre-line line-clamp-4 leading-relaxed">
                    {inbox.trim()}
                  </p>
                ) : (
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">{t('inboxEmpty')}</p>
                )}
              </div>
            </div>
          </div>
        )}

        {page === 'review' && (
          <ReviewView
            memory={memory}
            maxMemoryChars={maxMemoryChars}
            inbox={inbox}
            cards={cards}
            dueCards={dueCards}
            sessions={sessions}
            onRefresh={refreshLearning}
            onError={(msg) => showToast(msg, 'error')}
          />
        )}

        {page === 'modes' && (
          <ModesView
            modes={modes}
            activeModeId={activeModeId}
            onActivateMode={handleSwitchMode}
            onModesChanged={setModes}
            onError={(msg) => showToast(msg, 'error')}
          />
        )}

        {page === 'settings' && (
          <SettingsView
            settings={settings}
            helperPrompt={helperPrompt}
            health={health}
            onSaveSettings={handleSaveSettings}
            onReplayOnboarding={() => setOnboardingOpen(true)}
            onClearLogs={handleClearLogs}
            onError={(msg) => showToast(msg, 'error')}
          />
        )}
      </main>

      {/* Draggable Floating Pip Orb + 20s Approval Prompt */}
      <FloatingPipOrb
        visible={orbVisible}
        voiceState={voiceState}
        muted={muted}
        visualSource={visualSource}
        activeMode={activeMode}
        modes={modes}
        pendingApproval={pendingApproval}
        onStartStop={sessionActive ? () => void stopSession() : () => void startSession()}
        onToggleMute={() => setMuted((v) => !v)}
        onShareScreen={startScreenShare}
        onShareCamera={startCameraShare}
        onSnip={() => {
          setPage('home');
          if (visualSource !== 'none') setSnipMode(true);
          else void startScreenShare();
        }}
        onSwitchMode={handleSwitchMode}
        onSendText={(txt) => void sendTextMessage(txt)}
        onApprove={handleApprovePending}
        onDeny={handleDenyPending}
      />

      {/* First-Run Onboarding Wizard */}
      <OnboardingModal
        open={onboardingOpen}
        health={health}
        onSelectLanguage={(lang: Language) => {
          setLanguage(lang);
          void handleSaveSettings({ ui: { ...settings.ui, language: lang } });
        }}
        onSelectTheme={(th: ThemeMode) => {
          setTheme(th);
          void handleSaveSettings({ ui: { ...settings.ui, theme: th } });
        }}
        onComplete={() => {
          setOnboardingOpen(false);
          void handleSaveSettings({ onboardingComplete: true });
          void api.health().then(setHealth).catch(() => {});
        }}
      />
    </div>
  );
}

export default function App() {
  const [boot, setBoot] = useState<{
    settings: AppSettings;
    helperPrompt: string;
    health: HealthStatus | null;
    modes: ModeDefinition[];
  } | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([api.getSettings(), api.listModes(), api.health().catch(() => null)])
      .then(([settingsRes, modesRes, healthRes]) => {
        if (!active) return;
        setBoot({
          settings: settingsRes.settings,
          helperPrompt: settingsRes.helperPrompt,
          modes: modesRes.modes,
          health: healthRes,
        });
      })
      .catch((err) => {
        if (!active) return;
        setBootError(err instanceof Error ? err.message : 'Failed to initialize');
      });
    return () => {
      active = false;
    };
  }, []);

  if (bootError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg)] text-[var(--text)]">
        <div className="max-w-md rounded-xl border border-[var(--danger)]/40 bg-[var(--surface)] p-6 text-center text-sm">
          {bootError}
        </div>
      </div>
    );
  }

  if (!boot) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] text-[var(--text-muted)]">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
    );
  }

  return (
    <I18nThemeProvider initialLanguage={boot.settings.ui.language} initialTheme={boot.settings.ui.theme}>
      <RigelWorkspace
        initialSettings={boot.settings}
        initialHelperPrompt={boot.helperPrompt}
        initialHealth={boot.health}
        initialModes={boot.modes}
      />
    </I18nThemeProvider>
  );
}
