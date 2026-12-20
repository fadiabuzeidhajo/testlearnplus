import React, { useRef, useState } from 'react';
import { Camera, Crop, EyeOff, Monitor, ScanText, Trash2, X } from 'lucide-react';
import type { HighlightOverlay, VisualSourceKind } from '../../shared/types';
import { useI18n } from '../i18n/I18nThemeContext';

interface VisualStageProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  visualSource: VisualSourceKind;
  privacyHidden: boolean;
  privacyReason?: string | null;
  highlights: HighlightOverlay[];
  snipMode: boolean;
  framesSent: number;
  onStartScreen: () => void;
  onStartCamera: () => void;
  onStopVisual: () => void;
  onToggleSnip: () => void;
  onSnipCaptured: (rect: { x: number; y: number; w: number; h: number }) => void;
  onClearHighlights: () => void;
  onTogglePrivacy: () => void;
  onReadOcr: () => void;
}

export function VisualStage({
  videoRef,
  visualSource,
  privacyHidden,
  privacyReason,
  highlights,
  snipMode,
  framesSent,
  onStartScreen,
  onStartCamera,
  onStopVisual,
  onToggleSnip,
  onSnipCaptured,
  onClearHighlights,
  onTogglePrivacy,
  onReadOcr,
}: VisualStageProps) {
  const { t } = useI18n();
  const stageRef = useRef<HTMLDivElement>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragRect, setDragRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  const getRelPoint = (e: React.PointerEvent<HTMLDivElement>) => {
    const bounds = stageRef.current?.getBoundingClientRect();
    if (!bounds) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (e.clientY - bounds.top) / bounds.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!snipMode || visualSource === 'none' || privacyHidden) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = getRelPoint(e);
    setDragStart(p);
    setDragRect({ x: p.x, y: p.y, w: 0, h: 0 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    const p = getRelPoint(e);
    setDragRect({
      x: Math.min(dragStart.x, p.x),
      y: Math.min(dragStart.y, p.y),
      w: Math.abs(p.x - dragStart.x),
      h: Math.abs(p.y - dragStart.y),
    });
  };

  const handlePointerUp = () => {
    if (dragRect && dragRect.w > 0.03 && dragRect.h > 0.03) {
      onSnipCaptured(dragRect);
    }
    setDragStart(null);
    setDragRect(null);
  };

  return (
    <div className="flex flex-col rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
      {/* Compact Visual Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[var(--border)] bg-[var(--surface-subtle)]/50">
        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <span className="font-medium text-[var(--text)]">
            {visualSource === 'screen'
              ? t('shareScreen')
              : visualSource === 'camera'
                ? t('shareCamera')
                : t('noVisualTitle')}
          </span>
          {visualSource !== 'none' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{t('framesSent', { count: framesSent })}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {visualSource === 'none' ? (
            <>
              <button
                type="button"
                onClick={onStartScreen}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--border-strong)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Monitor className="w-3.5 h-3.5" />
                {t('shareScreen')}
              </button>
              <button
                type="button"
                onClick={onStartCamera}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--border-strong)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                {t('shareCamera')}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onToggleSnip}
                disabled={privacyHidden}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
                  snipMode
                    ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-text)]'
                    : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:border-[var(--border-strong)]'
                }`}
              >
                <Crop className="w-3.5 h-3.5" />
                {snipMode ? t('cancelSnip') : t('snipAndAsk')}
              </button>
              <button
                type="button"
                onClick={onReadOcr}
                disabled={privacyHidden}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--border-strong)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                title={t('ocrCopyBtn')}
              >
                <ScanText className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t('ocrCopyBtn')}</span>
              </button>
              {highlights.length > 0 && (
                <button
                  type="button"
                  onClick={onClearHighlights}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  title={t('clearHighlights')}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={onTogglePrivacy}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  privacyHidden
                    ? 'bg-[var(--danger-soft)] border-[var(--danger)]/40 text-[var(--danger)]'
                    : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:border-[var(--border-strong)]'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{privacyHidden ? t('privacyResume') : t('privacyPause')}</span>
              </button>
              <button
                type="button"
                onClick={onStopVisual}
                className="inline-flex items-center justify-center rounded-lg p-1.5 bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--danger)] transition-colors cursor-pointer"
                title={t('stopVisual')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Live Preview Canvas + Overlays */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className={`relative aspect-video w-full bg-[var(--bg)] overflow-hidden select-none ${
          snipMode && !privacyHidden ? 'cursor-crosshair' : ''
        }`}
      >
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-contain transition-opacity duration-200 ${
            visualSource === 'none' || privacyHidden ? 'opacity-0' : 'opacity-100'
          }`}
        />

        {/* Empty State */}
        {visualSource === 'none' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
            <div className="w-12 h-12 rounded-xl border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center mb-3 text-[var(--text-muted)]">
              <Monitor className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-[var(--text)] mb-1">{t('noVisualTitle')}</p>
            <p className="text-xs text-[var(--text-muted)] max-w-sm leading-relaxed mb-4">
              {t('noVisualDesc')}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onStartScreen}
                className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Monitor className="w-4 h-4" />
                {t('shareScreen')}
              </button>
              <button
                type="button"
                onClick={onStartCamera}
                className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--border-strong)] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                {t('shareCamera')}
              </button>
            </div>
          </div>
        )}

        {/* Privacy Hidden Overlay */}
        {privacyHidden && visualSource !== 'none' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[var(--bg)]/95 p-6 text-center">
            <EyeOff className="w-8 h-8 text-[var(--danger)] mb-2" />
            <p className="text-sm font-semibold text-[var(--danger)] mb-1">{t('stateHidden')}</p>
            <p className="text-xs text-[var(--text-muted)] max-w-sm">
              {privacyReason ? t('privacyRuleHit', { term: privacyReason }) : t('screenHiddenBanner')}
            </p>
          </div>
        )}

        {/* Active Snip Hint */}
        {snipMode && !privacyHidden && visualSource !== 'none' && !dragRect && (
          <div className="pointer-events-none absolute top-3 inset-x-0 flex justify-center">
            <span className="rounded-lg bg-[var(--surface)]/95 border border-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--text)] shadow-sm">
              {t('snipHint')}
            </span>
          </div>
        )}

        {/* Active Snip Selection Rectangle */}
        {dragRect && (
          <div
            className="pointer-events-none absolute border-2 border-[var(--accent)] bg-[var(--accent-soft)] rounded"
            style={{
              left: `${dragRect.x * 100}%`,
              top: `${dragRect.y * 100}%`,
              width: `${dragRect.w * 100}%`,
              height: `${dragRect.h * 100}%`,
            }}
          />
        )}

        {/* IScreenOverlay Highlight Drawings (0..1000 normalized) */}
        {!privacyHidden &&
          visualSource !== 'none' &&
          highlights.map((h) => {
            const left = `${h.xmin / 10}%`;
            const top = `${h.ymin / 10}%`;
            const width = `${Math.max(3, (h.xmax - h.xmin) / 10)}%`;
            const height = `${Math.max(3, (h.ymax - h.ymin) / 10)}%`;
            return (
              <div
                key={h.id}
                className="pointer-events-none absolute animate-highlight-pop"
                style={{ left, top, width, height }}
              >
                <div
                  className={`w-full h-full border-[3px] border-[var(--accent)] bg-[var(--accent-soft)] ${
                    h.kind === 'circle' ? 'rounded-full' : 'rounded-lg'
                  }`}
                />
                {h.label && (
                  <div className="absolute -top-7 start-0 whitespace-nowrap rounded-md bg-[var(--accent)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-text)] shadow-sm">
                    {h.label}
                  </div>
                )}
              </div>
            );
          })}
      </div>
    </div>
  );
}
