import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  Crop,
  EyeOff,
  Mic,
  MicOff,
  Monitor,
  Play,
  Send,
  ShieldAlert,
  Square,
  X,
} from 'lucide-react';
import type {
  ModeDefinition,
  PendingApproval,
  VisualSourceKind,
  VoiceState,
} from '../../shared/types';
import { useI18n } from '../i18n/I18nThemeContext';

interface FloatingPipOrbProps {
  visible: boolean;
  voiceState: VoiceState;
  muted: boolean;
  visualSource: VisualSourceKind;
  activeMode: ModeDefinition | undefined;
  modes: ModeDefinition[];
  pendingApproval: PendingApproval | null;
  onStartStop: () => void;
  onToggleMute: () => void;
  onShareScreen: () => void;
  onShareCamera: () => void;
  onSnip: () => void;
  onSwitchMode: (modeId: string) => void;
  onSendText: (text: string) => void;
  onApprove: () => void;
  onDeny: () => void;
}

const POS_STORAGE_KEY = 'rigel-learn-orb-pos';

export function FloatingPipOrb({
  visible,
  voiceState,
  muted,
  visualSource,
  activeMode,
  modes,
  pendingApproval,
  onStartStop,
  onToggleMute,
  onShareScreen,
  onShareCamera,
  onSnip,
  onSwitchMode,
  onSendText,
  onApprove,
  onDeny,
}: FloatingPipOrbProps) {
  const { t, language, dir } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(20);
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    try {
      const saved = localStorage.getItem(POS_STORAGE_KEY);
      if (saved) return JSON.parse(saved) as { x: number; y: number };
    } catch {
      // Ignore storage errors
    }
    return { x: 24, y: 24 };
  });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);

  useEffect(() => {
    if (pendingApproval) {
      setExpanded(true);
      const tick = () => {
        const rem = Math.max(0, Math.ceil((pendingApproval.expiresAt - Date.now()) / 1000));
        setSecondsLeft(rem);
        if (rem <= 0) {
          onDeny();
        }
      };
      tick();
      const id = setInterval(tick, 500);
      return () => clearInterval(id);
    }
  }, [pendingApproval, onDeny]);

  if (!visible) return null;

  const isConnected = voiceState !== 'disconnected';
  const orbColor =
    voiceState === 'hidden'
      ? 'var(--orb-hidden)'
      : voiceState === 'speaking'
        ? 'var(--orb-speaking)'
        : voiceState === 'thinking'
          ? 'var(--orb-thinking)'
          : 'var(--orb-core)';

  const stateLabel =
    voiceState === 'listening'
      ? t('stateListening')
      : voiceState === 'thinking'
        ? t('stateThinking')
        : voiceState === 'speaking'
          ? t('stateSpeaking')
          : voiceState === 'hidden'
            ? t('stateHidden')
            : voiceState === 'idle'
              ? t('stateIdle')
              : t('stateDisconnected');

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      dragRef.current.moved = true;
    }
    const nextX = dir === 'rtl' ? dragRef.current.origX + dx : dragRef.current.origX - dx;
    const nextY = dragRef.current.origY - dy;
    const clamped = {
      x: Math.max(12, Math.min(window.innerWidth - 80, nextX)),
      y: Math.max(12, Math.min(window.innerHeight - 80, nextY)),
    };
    setPos(clamped);
  };

  const handlePointerUp = () => {
    if (dragRef.current) {
      if (!dragRef.current.moved) {
        setExpanded((v) => !v);
      } else {
        try {
          localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(pos));
        } catch {
          // Ignore
        }
      }
    }
    dragRef.current = null;
  };

  const submitQuickText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    onSendText(draft.trim());
    setDraft('');
  };

  const positionStyle: React.CSSProperties =
    dir === 'rtl'
      ? { left: `${pos.x}px`, bottom: `${pos.y}px` }
      : { right: `${pos.x}px`, bottom: `${pos.y}px` };

  return (
    <div className="fixed z-40 flex flex-col items-end gap-3" style={positionStyle}>
      {/* Expanded Compact Floating Panel */}
      {expanded && (
        <div
          className="w-[300px] sm:w-[320px] rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-elevated)]/95 backdrop-blur-md p-4"
          style={{ boxShadow: 'var(--shadow-floating)' }}
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-[var(--text)]">{t('pipName')}</span>
              <span className="text-xs text-[var(--text-muted)]">·</span>
              <span className="text-xs font-medium text-[var(--text-muted)]">{stateLabel}</span>
            </div>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
              title={t('floatingCollapse')}
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>

          {/* 20-Second Tool Confirmation Approval Prompt (§9) */}
          {pendingApproval && (
            <div className="mb-3 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-soft)] p-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--warning)] mb-1">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{t('approvalTitle')}</span>
              </div>
              <p className="text-xs text-[var(--text)] leading-relaxed mb-1">
                {t('approvalDesc', { action: pendingApproval.title })}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] tabular-nums mb-2.5">
                {t('approvalCountdown', { seconds: secondsLeft })}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onApprove}
                  className="flex-1 rounded-lg py-1.5 px-3 text-xs font-semibold bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
                >
                  {t('approve')}
                </button>
                <button
                  type="button"
                  onClick={onDeny}
                  className="flex-1 rounded-lg py-1.5 px-3 text-xs font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
                >
                  {t('deny')}
                </button>
              </div>
            </div>
          )}

          {/* Mode Quick Selector */}
          <div className="mb-3">
            <select
              value={activeMode?.id ?? 'teacher'}
              onChange={(e) => onSwitchMode(e.target.value)}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
            >
              {modes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name[language] || m.name.en}
                </option>
              ))}
            </select>
          </div>

          {/* Primary Controls */}
          <div className="grid grid-cols-5 gap-1.5 mb-3">
            <button
              type="button"
              onClick={onStartStop}
              className={`col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg py-2 px-2 text-xs font-semibold transition-colors cursor-pointer ${
                isConnected
                  ? 'bg-[var(--danger)] text-white hover:opacity-90'
                  : 'bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)]'
              }`}
            >
              {isConnected ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              <span className="truncate">{isConnected ? t('stopSession') : t('pipName')}</span>
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? t('micUnmute') : t('micMute')}
              className={`inline-flex items-center justify-center rounded-lg border py-2 transition-colors cursor-pointer ${
                muted
                  ? 'bg-[var(--danger-soft)] border-[var(--danger)]/40 text-[var(--danger)]'
                  : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={visualSource === 'screen' ? onShareCamera : onShareScreen}
              title={visualSource === 'screen' ? t('shareCamera') : t('shareScreen')}
              className={`inline-flex items-center justify-center rounded-lg border py-2 transition-colors cursor-pointer ${
                visualSource !== 'none'
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]'
                  : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              {visualSource === 'camera' ? <Camera className="w-4 h-4" /> : <Monitor className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onSnip}
              title={t('snipAndAsk')}
              className="inline-flex items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-subtle)] py-2 transition-colors cursor-pointer"
            >
              <Crop className="w-4 h-4" />
            </button>
          </div>

          {/* Collapsible Text Input */}
          <form onSubmit={submitQuickText} className="flex items-center gap-1.5">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={t('sendTextPlaceholder')}
              className="flex-1 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--text)] placeholder:text-[var(--text-faint)] focus:outline-none focus:border-[var(--accent)]"
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              className="inline-flex items-center justify-center rounded-lg p-1.5 bg-[var(--accent)] text-[var(--accent-text)] disabled:opacity-40 cursor-pointer"
              title={t('send')}
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Draggable Floating Orb */}
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        aria-label={expanded ? t('floatingCollapse') : t('floatingOpen')}
        className="relative w-14 h-14 rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing select-none touch-none transition-transform duration-150 hover:scale-105"
        style={{
          backgroundColor: orbColor,
          boxShadow: 'var(--shadow-floating)',
        }}
      >
        {(voiceState === 'listening' || voiceState === 'speaking') && (
          <span
            className="pointer-events-none absolute inset-0 rounded-full animate-pip-breathe"
            style={{ backgroundColor: orbColor }}
          />
        )}
        {voiceState === 'thinking' && (
          <span className="pointer-events-none absolute -inset-1 rounded-full border-2 border-transparent border-t-white/90 animate-pip-spin" />
        )}
        <span className="relative z-10 text-white font-bold text-sm">
          {expanded ? (
            <X className="w-5 h-5" />
          ) : voiceState === 'hidden' ? (
            <EyeOff className="w-5 h-5" />
          ) : (
            t('pipName')
          )}
        </span>
      </button>
    </div>
  );
}
