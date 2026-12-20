import React, { useState } from 'react';
import { Check, Loader2, Play, Trash2 } from 'lucide-react';
import type { AppSettings, HealthStatus, HelperAskResult, HelperKind, Language, ThemeMode } from '../../shared/types';
import { useI18n } from '../i18n/I18nThemeContext';
import { api } from '../platform/api';

interface SettingsViewProps {
  settings: AppSettings;
  helperPrompt: string;
  health: HealthStatus | null;
  onSaveSettings: (patch: Partial<AppSettings>, helperPrompt?: string) => Promise<void>;
  onReplayOnboarding: () => void;
  onClearLogs: () => Promise<void>;
  onError: (msg: string) => void;
}

type SettingsTab = 'general' | 'voice' | 'helpers' | 'visual' | 'privacy' | 'hotkeys' | 'learning';

export function SettingsView({
  settings,
  helperPrompt,
  health,
  onSaveSettings,
  onReplayOnboarding,
  onClearLogs,
  onError,
}: SettingsViewProps) {
  const { t, setLanguage, setTheme } = useI18n();
  const [tab, setTab] = useState<SettingsTab>('general');
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [promptDraft, setPromptDraft] = useState(helperPrompt);
  const [fallbackText, setFallbackText] = useState(settings.helper.fallback.join('\n'));
  const [blockedAppsText, setBlockedAppsText] = useState(settings.privacy.blockedApps.join('\n'));
  const [blockedTitlesText, setBlockedTitlesText] = useState(settings.privacy.blockedTitles.join('\n'));
  const [saved, setSaved] = useState(false);

  const [testQ, setTestQ] = useState('');
  const [testKind, setTestKind] = useState<HelperKind>('general');
  const [testImportant, setTestImportant] = useState(false);
  const [testLoading, setTestLoading] = useState(false);
  const [testResult, setTestResult] = useState<HelperAskResult | null>(null);

  React.useEffect(() => {
    setDraft(settings);
    setFallbackText(settings.helper.fallback.join('\n'));
    setBlockedAppsText(settings.privacy.blockedApps.join('\n'));
    setBlockedTitlesText(settings.privacy.blockedTitles.join('\n'));
  }, [settings]);

  React.useEffect(() => {
    setPromptDraft(helperPrompt);
  }, [helperPrompt]);

  const handleSave = async () => {
    try {
      const next: AppSettings = {
        ...draft,
        helper: {
          ...draft.helper,
          fallback: fallbackText.split('\n').map((s) => s.trim()).filter(Boolean),
        },
        privacy: {
          blockedApps: blockedAppsText.split('\n').map((s) => s.trim()).filter(Boolean),
          blockedTitles: blockedTitlesText.split('\n').map((s) => s.trim()).filter(Boolean),
        },
      };
      await onSaveSettings(next, promptDraft);
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    } catch (err) {
      onError(err instanceof Error ? err.message : t('errorGeneric'));
    }
  };

  const handleTestHelper = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testQ.trim()) return;
    setTestLoading(true);
    setTestResult(null);
    try {
      const res = await api.askHelper({
        question: testQ.trim(),
        kind: testKind,
        important: testImportant,
      });
      setTestResult(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : t('errorGeneric'));
    } finally {
      setTestLoading(false);
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'general', label: t('settingsGeneral') },
    { id: 'voice', label: t('settingsVoice') },
    { id: 'helpers', label: t('settingsHelpers') },
    { id: 'visual', label: t('settingsVisual') },
    { id: 'privacy', label: t('settingsPrivacy') },
    { id: 'hotkeys', label: t('settingsHotkeys') },
    { id: 'learning', label: t('settingsLearning') },
  ];

  const helperOptions = health?.availableHelpers ?? [
    { spec: 'gemini:gemini-helium', label: 'Gemini Helium', kind: 'gemini', ready: true },
    { spec: 'gemini:gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', kind: 'reasoning', ready: true },
    { spec: 'gemini:gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite', kind: 'fast', ready: true },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-xl font-bold text-[var(--text)]">{t('settingsTitle')}</h1>
        <button
          type="button"
          onClick={handleSave}
          className="inline-flex items-center gap-1.5 rounded-lg px-5 py-2 text-xs font-semibold bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
        >
          {saved && <Check className="w-3.5 h-3.5" />}
          {saved ? t('saved') : t('save')}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <nav className="lg:col-span-3 flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`text-start rounded-lg px-3.5 py-2 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                tab === item.id
                  ? 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)]/60 border border-transparent'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="lg:col-span-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 space-y-5">
          {tab === 'general' && (
            <div className="space-y-5">
              <div>
                <label className="block text-xs font-semibold text-[var(--text)] mb-2">{t('languageLabel')}</label>
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border)]">
                  {([
                    { id: 'ar', label: 'العربية (RTL)' },
                    { id: 'en', label: 'English' },
                    { id: 'de', label: 'Deutsch' },
                  ] as Array<{ id: Language; label: string }>).map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => {
                        setLanguage(lang.id);
                        const next = { ...draft, ui: { ...draft.ui, language: lang.id } };
                        setDraft(next);
                        void onSaveSettings({ ui: next.ui });
                      }}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                        draft.ui.language === lang.id
                          ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                          : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text)] mb-2">{t('themeLabel')}</label>
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border)]">
                  {([
                    { id: 'dark', label: t('themeDark') },
                    { id: 'light', label: t('themeLight') },
                    { id: 'system', label: t('themeSystem') },
                  ] as Array<{ id: ThemeMode; label: string }>).map((th) => (
                    <button
                      key={th.id}
                      type="button"
                      onClick={() => {
                        setTheme(th.id);
                        const next = { ...draft, ui: { ...draft.ui, theme: th.id } };
                        setDraft(next);
                        void onSaveSettings({ ui: next.ui });
                      }}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                        draft.ui.theme === th.id
                          ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                          : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      {th.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-[var(--border)]">
                <button
                  type="button"
                  onClick={onReplayOnboarding}
                  className="rounded-lg px-4 py-2 text-xs font-medium border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--border-strong)] cursor-pointer"
                >
                  {t('replayOnboarding')}
                </button>
              </div>
            </div>
          )}

          {tab === 'voice' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--text)] mb-2">{t('voiceEngineLabel')}</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {([
                    { id: 'live', label: t('voiceEngineLive'), sub: 'gemini-4-live' },
                    { id: 'turn', label: t('voiceEngineTurn'), sub: 'gemini-helium + TTS' },
                  ] as const).map((eng) => (
                    <button
                      key={eng.id}
                      type="button"
                      onClick={() => setDraft({ ...draft, voice: { ...draft.voice, engine: eng.id } })}
                      className={`text-start rounded-xl border p-3.5 cursor-pointer transition-colors ${
                        draft.voice.engine === eng.id
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="text-xs font-bold text-[var(--text)]">{eng.label}</div>
                      <div className="text-[11px] text-[var(--text-muted)] font-mono mt-0.5" dir="ltr">{eng.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text)] mb-1">{t('voiceNameLabel')}</label>
                <select
                  value={draft.voice.voice}
                  onChange={(e) => setDraft({ ...draft, voice: { ...draft.voice, voice: e.target.value } })}
                  className="w-full max-w-xs rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)]"
                >
                  {['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir'].map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <p className="text-xs text-[var(--text-muted)] pt-2">{t('storeDisabledNote')}</p>
            </div>
          )}

          {tab === 'helpers' && (
            <div className="space-y-5">
              <div
                className={`rounded-xl border p-3.5 text-xs ${
                  health?.serverAiConfigured
                    ? 'border-[var(--success)]/35 bg-[var(--success-soft)] text-[var(--text)]'
                    : 'border-[var(--warning)]/35 bg-[var(--warning-soft)] text-[var(--text)]'
                }`}
              >
                {health?.serverAiConfigured ? t('serverAiReady') : t('serverAiMissing')}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">{t('helperDefault')}</label>
                  <select
                    value={draft.helper.default}
                    onChange={(e) => setDraft({ ...draft, helper: { ...draft.helper, default: e.target.value } })}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)]"
                  >
                    {helperOptions.map((h) => <option key={h.spec} value={h.spec}>{h.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">{t('helperSecondOpinion')}</label>
                  <select
                    value={draft.helper.secondOpinion}
                    onChange={(e) => setDraft({ ...draft, helper: { ...draft.helper, secondOpinion: e.target.value } })}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)]"
                  >
                    {helperOptions.map((h) => <option key={h.spec} value={h.spec}>{h.label}</option>)}
                  </select>
                </div>
                {(['math', 'code', 'quick', 'general'] as const).map((kind) => (
                  <div key={kind}>
                    <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                      {kind === 'math' ? t('helperMath') : kind === 'code' ? t('helperCode') : kind === 'quick' ? t('helperQuick') : t('helperGeneral')}
                    </label>
                    <select
                      value={draft.helper.routes[kind]}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          helper: { ...draft.helper, routes: { ...draft.helper.routes, [kind]: e.target.value } },
                        })
                      }
                      className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)]"
                    >
                      {helperOptions.map((h) => <option key={h.spec} value={h.spec}>{h.label}</option>)}
                    </select>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">{t('helperFallback')}</label>
                  <textarea
                    rows={3}
                    dir="ltr"
                    value={fallbackText}
                    onChange={(e) => setFallbackText(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs font-mono text-[var(--text)]"
                  />
                </div>
                <div className="space-y-3">
                  <label className="flex items-center gap-2 text-xs text-[var(--text)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.helper.sendScreenshot}
                      onChange={(e) => setDraft({ ...draft, helper: { ...draft.helper, sendScreenshot: e.target.checked } })}
                    />
                    {t('sendScreenshotHelper')}
                  </label>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                      {t('timeoutSeconds')}: <span className="tabular-nums">{draft.helper.timeoutSeconds}s</span>
                    </label>
                    <input
                      type="range"
                      min={15}
                      max={150}
                      step={5}
                      value={draft.helper.timeoutSeconds}
                      onChange={(e) => setDraft({ ...draft, helper: { ...draft.helper, timeoutSeconds: Number(e.target.value) } })}
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">{t('helperPromptLabel')}</label>
                <textarea
                  rows={4}
                  value={promptDraft}
                  onChange={(e) => setPromptDraft(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs leading-relaxed text-[var(--text)]"
                />
              </div>

              {/* Live HelperRouter Test Console */}
              <form onSubmit={handleTestHelper} className="pt-4 border-t border-[var(--border)] space-y-3">
                <h3 className="text-xs font-bold text-[var(--text)]">{t('testHelperTitle')}</h3>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={testQ}
                    onChange={(e) => setTestQ(e.target.value)}
                    placeholder={t('testHelperPlaceholder')}
                    className="flex-1 min-w-[200px] rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)]"
                  />
                  <select
                    value={testKind}
                    onChange={(e) => setTestKind(e.target.value as HelperKind)}
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-2 text-xs text-[var(--text)]"
                  >
                    <option value="general">general</option>
                    <option value="math">math</option>
                    <option value="code">code</option>
                    <option value="quick">quick</option>
                  </select>
                  <label className="inline-flex items-center gap-1.5 px-2 text-xs text-[var(--text-muted)] cursor-pointer">
                    <input type="checkbox" checked={testImportant} onChange={(e) => setTestImportant(e.target.checked)} />
                    2nd opinion
                  </label>
                  <button
                    type="submit"
                    disabled={testLoading || !testQ.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold bg-[var(--accent)] text-[var(--accent-text)] disabled:opacity-45 cursor-pointer"
                  >
                    {testLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    {t('testHelperRun')}
                  </button>
                </div>
                {testResult && (
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs space-y-1.5">
                    <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums" dir="ltr">
                      {testResult.helperUsed} · {(testResult.durationMs / 1000).toFixed(2)}s
                      {testResult.disagreement ? ' · DISAGREE' : ''}
                    </div>
                    <p className="text-[var(--text)] whitespace-pre-wrap leading-relaxed">{testResult.answer}</p>
                  </div>
                )}
              </form>
            </div>
          )}

          {tab === 'visual' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--text)] mb-2">{t('visualModeLabel')}</label>
                <div className="flex flex-wrap gap-2">
                  {(['smart', 'interval'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDraft({ ...draft, visual: { ...draft.visual, mode: m } })}
                      className={`rounded-lg border px-3.5 py-2 text-xs font-medium cursor-pointer ${
                        draft.visual.mode === m
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text)]'
                          : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)]'
                      }`}
                    >
                      {m === 'smart' ? t('visualModeSmart') : t('visualModeInterval')}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1 tabular-nums">
                    {t('minIntervalLabel')}: {draft.visual.minIntervalSeconds}s
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={15}
                    value={draft.visual.minIntervalSeconds}
                    onChange={(e) => setDraft({ ...draft, visual: { ...draft.visual, minIntervalSeconds: Number(e.target.value) } })}
                    className="w-full accent-[var(--accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1 tabular-nums">
                    {t('changeThresholdLabel')}: {draft.visual.changeThreshold.toFixed(2)}
                  </label>
                  <input
                    type="range"
                    min={0.02}
                    max={0.25}
                    step={0.01}
                    value={draft.visual.changeThreshold}
                    onChange={(e) => setDraft({ ...draft, visual: { ...draft.visual, changeThreshold: Number(e.target.value) } })}
                    className="w-full accent-[var(--accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1 tabular-nums">
                    {t('maxWidthLabel')}: {draft.visual.maxWidth}px
                  </label>
                  <input
                    type="range"
                    min={640}
                    max={1920}
                    step={160}
                    value={draft.visual.maxWidth}
                    onChange={(e) => setDraft({ ...draft, visual: { ...draft.visual, maxWidth: Number(e.target.value) } })}
                    className="w-full accent-[var(--accent)]"
                  />
                </div>
              </div>
            </div>
          )}

          {tab === 'privacy' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">{t('blockedAppsLabel')}</label>
                  <textarea
                    rows={5}
                    dir="ltr"
                    value={blockedAppsText}
                    onChange={(e) => setBlockedAppsText(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs font-mono text-[var(--text)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">{t('blockedTitlesLabel')}</label>
                  <textarea
                    rows={5}
                    value={blockedTitlesText}
                    onChange={(e) => setBlockedTitlesText(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs text-[var(--text)]"
                  />
                </div>
              </div>
              <p className="text-xs text-[var(--text-muted)]">{t('storeDisabledNote')}</p>
              <div className="pt-3 border-t border-[var(--border)]">
                <button
                  type="button"
                  onClick={() => void onClearLogs()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-4 py-2 text-xs font-semibold text-[var(--danger)] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t('clearLogsButton')}
                </button>
              </div>
            </div>
          )}

          {tab === 'hotkeys' && (
            <div className="space-y-3">
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">{t('hotkeysNote')}</p>
              <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--bg)]">
                {[
                  { label: t('hotkeyToggle'), keys: draft.hotkeys.toggle },
                  { label: t('hotkeySnip'), keys: draft.hotkeys.snipAndAsk },
                  { label: t('hotkeyMute'), keys: draft.hotkeys.mute },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between px-4 py-3 text-xs">
                    <span className="text-[var(--text)] font-medium">{row.label}</span>
                    <kbd dir="ltr" className="rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--text)]">
                      {row.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'learning' && (
            <div className="space-y-3">
              {([
                { key: 'summaries', label: t('autoSummaries') },
                { key: 'memory', label: t('autoMemory') },
                { key: 'cards', label: t('autoCards') },
              ] as const).map((item) => (
                <label key={item.key} className="flex items-center gap-2.5 text-sm text-[var(--text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.learning[item.key]}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        learning: { ...draft.learning, [item.key]: e.target.checked },
                      })
                    }
                  />
                  {item.label}
                </label>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
