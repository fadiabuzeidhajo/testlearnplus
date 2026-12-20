import React, { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import type { ModeDefinition } from '../../shared/types';
import { useI18n } from '../i18n/I18nThemeContext';
import { api } from '../platform/api';

const TOOL_LIST = [
  'ask_helper',
  'highlight_text',
  'highlight_area',
  'clear_highlights',
  'read_screen_text',
  'read_clipboard',
  'save_note',
  'web_search',
  'switch_mode',
  'recall',
  'review_next',
  'review_grade',
  'export_session_report',
];

interface ModesViewProps {
  modes: ModeDefinition[];
  activeModeId: string;
  onActivateMode: (modeId: string) => void;
  onModesChanged: (modes: ModeDefinition[]) => void;
  onError: (msg: string) => void;
}

export function ModesView({
  modes,
  activeModeId,
  onActivateMode,
  onModesChanged,
  onError,
}: ModesViewProps) {
  const { t, language } = useI18n();
  const [selectedId, setSelectedId] = useState<string>(activeModeId || modes[0]?.id || 'teacher');
  const [draft, setDraft] = useState<ModeDefinition | null>(() => modes.find((m) => m.id === selectedId) ?? modes[0] ?? null);
  const [creating, setCreating] = useState(false);
  const [saved, setSaved] = useState(false);

  const selectMode = (m: ModeDefinition) => {
    setCreating(false);
    setSelectedId(m.id);
    setDraft({ ...m, name: { ...m.name }, tools: [...m.tools] });
    setSaved(false);
  };

  const startNewMode = () => {
    setCreating(true);
    setSelectedId('');
    setDraft({
      id: 'custom-mode',
      name: { ar: 'وضع جديد', en: 'New Mode', de: 'Neuer Modus' },
      helper: 'gemini:gemini-helium',
      voice: 'default',
      tools: ['ask_helper', 'highlight_text', 'read_screen_text', 'save_note', 'recall', 'switch_mode'],
      instructions: '',
      isDefault: false,
    });
  };

  const toggleTool = (tool: string) => {
    if (!draft) return;
    const has = draft.tools.includes(tool);
    setDraft({
      ...draft,
      tools: has ? draft.tools.filter((x) => x !== tool) : [...draft.tools, tool],
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    try {
      const res = await api.saveMode(draft);
      onModesChanged(res.modes);
      setCreating(false);
      setSelectedId(res.mode.id);
      setDraft(res.mode);
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    } catch (err) {
      onError(err instanceof Error ? err.message : t('errorGeneric'));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await api.deleteMode(id);
      onModesChanged(res.modes);
      if (selectedId === id && res.modes[0]) {
        selectMode(res.modes[0]);
      }
      if (activeModeId === id && res.modes[0]) {
        onActivateMode(res.modes[0].id);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : t('errorGeneric'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[var(--text)]">{t('modesTitle')}</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">{t('modesDesc')}</p>
        </div>
        <button
          type="button"
          onClick={startNewMode}
          className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {t('newMode')}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Mode List */}
        <div className="lg:col-span-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)] overflow-hidden">
          {modes.map((m) => {
            const isSelected = !creating && selectedId === m.id;
            const isActive = activeModeId === m.id;
            return (
              <div
                key={m.id}
                onClick={() => selectMode(m)}
                className={`p-4 cursor-pointer transition-colors ${
                  isSelected ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--surface-subtle)]/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[var(--text)]">
                    {m.name[language] || m.name.en}
                  </span>
                  {isActive && (
                    <span className="text-[11px] font-semibold text-[var(--accent)]">
                      {t('activeModeLabel')}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-1 font-mono" dir="ltr">
                  {m.id}.md · {m.tools.length} tools
                </div>
              </div>
            );
          })}
        </div>

        {/* Mode Markdown & Front Matter Editor */}
        {draft && (
          <form
            onSubmit={handleSave}
            className="lg:col-span-8 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
              <h2 className="text-sm font-bold text-[var(--text)] font-mono" dir="ltr">
                modes/{draft.id || 'new'}.md
              </h2>
              <div className="flex items-center gap-2">
                {!creating && activeModeId !== draft.id && (
                  <button
                    type="button"
                    onClick={() => onActivateMode(draft.id)}
                    className="rounded-lg px-3 py-1.5 text-xs font-semibold border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] cursor-pointer"
                  >
                    {t('activateMode')}
                  </button>
                )}
                {!creating && !draft.isDefault && (
                  <button
                    type="button"
                    onClick={() => handleDelete(draft.id)}
                    className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t('delete')}
                  </button>
                )}
              </div>
            </div>

            {draft.isDefault && !creating && (
              <p className="text-xs text-[var(--text-muted)]">{t('defaultModeNotice')}</p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">{t('modeId')}</label>
                <input
                  type="text"
                  dir="ltr"
                  disabled={!creating}
                  value={draft.id}
                  onChange={(e) => setDraft({ ...draft, id: e.target.value })}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs font-mono text-[var(--text)] disabled:opacity-60 focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">{t('modeHelper')}</label>
                <select
                  value={draft.helper ?? ''}
                  onChange={(e) => setDraft({ ...draft, helper: e.target.value || undefined })}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                >
                  <option value="">Default</option>
                  <option value="gemini:gemini-helium">gemini:gemini-helium</option>
                  <option value="gemini:gemini-4-hydrogen">gemini:gemini-4-hydrogen</option>
                  <option value="gemini:gemini-3.5-flash-lite">gemini:gemini-3.5-flash-lite</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">{t('modeNameAr')}</label>
                <input
                  type="text"
                  value={draft.name.ar}
                  onChange={(e) => setDraft({ ...draft, name: { ...draft.name, ar: e.target.value } })}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">{t('modeNameEn')}</label>
                <input
                  type="text"
                  dir="ltr"
                  value={draft.name.en}
                  onChange={(e) => setDraft({ ...draft, name: { ...draft.name, en: e.target.value } })}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">{t('modeNameDe')}</label>
                <input
                  type="text"
                  dir="ltr"
                  value={draft.name.de}
                  onChange={(e) => setDraft({ ...draft, name: { ...draft.name, de: e.target.value } })}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-2">{t('modeTools')}</label>
              <div className="flex flex-wrap gap-1.5">
                {TOOL_LIST.map((tool) => {
                  const checked = draft.tools.includes(tool);
                  return (
                    <button
                      key={tool}
                      type="button"
                      onClick={() => toggleTool(tool)}
                      dir="ltr"
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-mono transition-colors cursor-pointer ${
                        checked
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]'
                          : 'bg-[var(--bg)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      {tool}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">{t('modeInstructions')}</label>
              <textarea
                rows={7}
                value={draft.instructions}
                onChange={(e) => setDraft({ ...draft, instructions: e.target.value })}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-sm leading-relaxed text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg px-5 py-2 text-xs font-semibold bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
              >
                {saved && <Check className="w-3.5 h-3.5" />}
                {saved ? t('saved') : t('save')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
