import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Mic, Monitor, Moon, Sun, X } from 'lucide-react';
import type { HealthStatus, Language, ThemeMode } from '../../shared/types';
import { useI18n } from '../i18n/I18nThemeContext';

interface OnboardingModalProps {
  open: boolean;
  health: HealthStatus | null;
  onSelectLanguage: (lang: Language) => void;
  onSelectTheme: (theme: ThemeMode) => void;
  onComplete: () => void;
}

export function OnboardingModal({
  open,
  health,
  onSelectLanguage,
  onSelectTheme,
  onComplete,
}: OnboardingModalProps) {
  const { t, language, theme, dir } = useI18n();
  const [step, setStep] = useState(0);
  const [micActive, setMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micStatus, setMicStatus] = useState<'idle' | 'ok' | 'error'>('idle');
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);

  const stopMicTest = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    if (ctxRef.current && ctxRef.current.state !== 'closed') {
      void ctxRef.current.close();
    }
    ctxRef.current = null;
    setMicActive(false);
    setMicLevel(0);
  };

  useEffect(() => {
    if (!open) {
      stopMicTest();
      setStep(0);
    }
    return () => stopMicTest();
  }, [open]);

  if (!open) return null;

  const startMicTest = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const ctx = new AudioContext();
      ctxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      setMicActive(true);
      setMicStatus('ok');

      const loop = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        setMicLevel(Math.min(100, Math.round((sum / data.length / 128) * 100)));
        rafRef.current = requestAnimationFrame(loop);
      };
      loop();
    } catch {
      setMicStatus('error');
      setMicActive(false);
    }
  };

  const totalSteps = 4;
  const NextIcon = dir === 'rtl' ? ChevronLeft : ChevronRight;
  const BackIcon = dir === 'rtl' ? ChevronRight : ChevronLeft;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] overflow-hidden" style={{ boxShadow: 'var(--shadow-floating)' }}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
          <div>
            <h2 className="text-base font-bold text-[var(--text)]">{t('onboardingTitle')}</h2>
            <p className="text-xs text-[var(--text-muted)] tabular-nums">
              {t('onboardingStep', { step: step + 1, total: totalSteps })}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopMicTest();
              onComplete();
            }}
            className="text-xs text-[var(--text-muted)] hover:text-[var(--text)] inline-flex items-center gap-1 cursor-pointer"
          >
            {t('skip')}
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Indicator Line */}
        <div className="grid grid-cols-4 h-1 bg-[var(--surface-subtle)]">
          {Array.from({ length: totalSteps }).map((_, i) => (
            <div
              key={i}
              className={`h-full transition-colors ${i <= step ? 'bg-[var(--accent)]' : 'bg-transparent'}`}
            />
          ))}
        </div>

        <div className="p-6 min-h-[220px] flex flex-col justify-center">
          {step === 0 && (
            <div>
              <h3 className="text-sm font-bold text-[var(--text)] mb-4">{t('onboardingLangTitle')}</h3>
              <div className="grid grid-cols-3 gap-2.5">
                {([
                  { id: 'ar', label: 'العربية', hint: 'RTL' },
                  { id: 'en', label: 'English', hint: 'LTR' },
                  { id: 'de', label: 'Deutsch', hint: 'LTR' },
                ] as const).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectLanguage(item.id)}
                    className={`rounded-xl border p-4 text-center transition-colors cursor-pointer ${
                      language === item.id
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text)]'
                        : 'border-[var(--border)] bg-[var(--surface-subtle)]/50 text-[var(--text-muted)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="text-sm font-bold text-[var(--text)]">{item.label}</div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-1">{item.hint}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 1 && (
            <div>
              <h3 className="text-sm font-bold text-[var(--text)] mb-4">{t('onboardingThemeTitle')}</h3>
              <div className="grid grid-cols-3 gap-2.5">
                {([
                  { id: 'dark', label: t('themeDark'), icon: Moon },
                  { id: 'light', label: t('themeLight'), icon: Sun },
                  { id: 'system', label: t('themeSystem'), icon: Monitor },
                ] as const).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectTheme(id)}
                    className={`rounded-xl border p-4 flex flex-col items-center gap-2 transition-colors cursor-pointer ${
                      theme === id
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text)]'
                        : 'border-[var(--border)] bg-[var(--surface-subtle)]/50 text-[var(--text-muted)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-xs font-semibold text-[var(--text)]">{label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 2 && (
            <div>
              <h3 className="text-sm font-bold text-[var(--text)] mb-3">{t('onboardingHelperTitle')}</h3>
              <div
                className={`rounded-xl border p-4 mb-3 ${
                  health?.serverAiConfigured
                    ? 'border-[var(--success)]/35 bg-[var(--success-soft)]'
                    : 'border-[var(--warning)]/35 bg-[var(--warning-soft)]'
                }`}
              >
                <p className="text-sm font-semibold text-[var(--text)]">
                  {health?.serverAiConfigured ? t('serverAiReady') : t('serverAiMissing')}
                </p>
                <p className="text-xs text-[var(--text-muted)] mt-1">{t('storeDisabledNote')}</p>
              </div>
              <div className="space-y-1.5">
                {(health?.availableHelpers ?? []).map((h) => (
                  <div
                    key={h.spec}
                    className="flex items-center justify-between text-xs py-1.5 border-b border-[var(--border)] last:border-b-0"
                  >
                    <span className="text-[var(--text)] font-medium">{h.label}</span>
                    <span className={h.ready ? 'text-[var(--success)] font-medium' : 'text-[var(--text-muted)]'}>
                      {h.ready ? <Check className="w-4 h-4 inline" /> : '—'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {step === 3 && (
            <div>
              <h3 className="text-sm font-bold text-[var(--text)] mb-3">{t('onboardingMicTitle')}</h3>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]/60 p-4 flex flex-col items-center gap-3">
                <button
                  type="button"
                  onClick={micActive ? stopMicTest : startMicTest}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    micActive
                      ? 'bg-[var(--danger)] text-white'
                      : 'bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)]'
                  }`}
                >
                  <Mic className="w-4 h-4" />
                  {micActive ? t('onboardingMicStop') : t('onboardingMicStart')}
                </button>
                <div className="w-full h-2.5 rounded-full bg-[var(--border)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent)] transition-[width] duration-75"
                    style={{ width: `${micLevel}%` }}
                  />
                </div>
                {micStatus === 'ok' && (
                  <p className="text-xs text-[var(--success)] font-medium">{t('onboardingMicOk')}</p>
                )}
                {micStatus === 'error' && (
                  <p className="text-xs text-[var(--danger)] font-medium">{t('onboardingMicError')}</p>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between px-6 py-4 border-t border-[var(--border)] bg-[var(--surface-subtle)]/40">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-1 rounded-lg px-3.5 py-2 text-xs font-medium border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] disabled:opacity-35 cursor-pointer"
          >
            <BackIcon className="w-4 h-4" />
            {t('onboardingBack')}
          </button>

          {step < totalSteps - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(totalSteps - 1, s + 1))}
              className="inline-flex items-center gap-1 rounded-lg px-4 py-2 text-xs font-semibold bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
            >
              {t('onboardingNext')}
              <NextIcon className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                stopMicTest();
                onComplete();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
            >
              <Check className="w-4 h-4" />
              {t('onboardingFinish')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
