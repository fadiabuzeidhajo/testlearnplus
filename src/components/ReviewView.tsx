import React, { useState } from 'react';
import { BookOpen, Plus, Search, Trash2, Check, FileText } from 'lucide-react';
import type { ReviewCard, SessionSummaryRecord } from '../../shared/types';
import { useI18n } from '../i18n/I18nThemeContext';
import { api } from '../platform/api';
import { SafeMarkdown } from './SafeMarkdown';

interface ReviewViewProps {
  memory: string;
  maxMemoryChars: number;
  inbox: string;
  cards: ReviewCard[];
  dueCards: ReviewCard[];
  sessions: SessionSummaryRecord[];
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
}

type Tab = 'due' | 'cards' | 'sessions' | 'memory';

export function ReviewView({
  memory,
  maxMemoryChars,
  inbox,
  cards,
  dueCards,
  sessions,
  onRefresh,
  onError,
}: ReviewViewProps) {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('due');
  const [answerShown, setAnswerShown] = useState(false);
  const [addingCard, setAddingCard] = useState(false);
  const [newQ, setNewQ] = useState('');
  const [newA, setNewA] = useState('');
  const [newTopic, setNewTopic] = useState('');

  const [recallQuery, setRecallQuery] = useState('');
  const [recallResults, setRecallResults] = useState<Array<{ id: string; title: string; date: string; snippet: string }> | null>(null);
  const [selectedSession, setSelectedSession] = useState<SessionSummaryRecord | null>(null);

  const [memoryDraft, setMemoryDraft] = useState(memory);
  const [inboxDraft, setInboxDraft] = useState(inbox);
  const [savedNotice, setSavedNotice] = useState<'memory' | 'inbox' | null>(null);

  React.useEffect(() => {
    setMemoryDraft(memory);
  }, [memory]);

  React.useEffect(() => {
    setInboxDraft(inbox);
  }, [inbox]);

  const currentDue = dueCards[0] ?? null;

  const handleGrade = async (quality: number) => {
    if (!currentDue) return;
    try {
      await api.gradeCard(currentDue.id, quality);
      setAnswerShown(false);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : t('errorGeneric'));
    }
  };

  const handleAddCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQ.trim() || !newA.trim()) return;
    try {
      await api.addCard({ question: newQ.trim(), answer: newA.trim(), topic: newTopic.trim() || undefined });
      setNewQ('');
      setNewA('');
      setNewTopic('');
      setAddingCard(false);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : t('errorGeneric'));
    }
  };

  const handleDeleteCard = async (id: string) => {
    try {
      await api.deleteCard(id);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : t('errorGeneric'));
    }
  };

  const handleRecall = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.recall(recallQuery);
      setRecallResults(res.matches);
    } catch (err) {
      onError(err instanceof Error ? err.message : t('errorGeneric'));
    }
  };

  const handleSaveMemory = async () => {
    try {
      await api.saveMemory(memoryDraft);
      await onRefresh();
      setSavedNotice('memory');
      setTimeout(() => setSavedNotice(null), 1800);
    } catch (err) {
      onError(err instanceof Error ? err.message : t('errorGeneric'));
    }
  };

  const handleSaveInbox = async () => {
    try {
      await api.saveInbox(inboxDraft);
      await onRefresh();
      setSavedNotice('inbox');
      setTimeout(() => setSavedNotice(null), 1800);
    } catch (err) {
      onError(err instanceof Error ? err.message : t('errorGeneric'));
    }
  };

  const handleDeleteSession = async (filename: string) => {
    try {
      await api.deleteSession(filename);
      if (selectedSession?.filename === filename) setSelectedSession(null);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : t('errorGeneric'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[var(--text)]">{t('navReview')}</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">
            {t('dueCardsCount', { count: dueCards.length })} · {cards.length} {t('allCardsTab')}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setAddingCard(true);
            setTab('cards');
          }}
          className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {t('addCard')}
        </button>
      </div>

      {/* Segmented Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border)]">
        {([
          { id: 'due', label: `${t('dueTab')} (${dueCards.length})` },
          { id: 'cards', label: `${t('allCardsTab')} (${cards.length})` },
          { id: 'sessions', label: `${t('sessionsTab')} (${sessions.length})` },
          { id: 'memory', label: t('memoryTab') },
        ] as Array<{ id: Tab; label: string }>).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
              tab === item.id
                ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Tab: Due Cards (SM-2 Review) */}
      {tab === 'due' && (
        <div className="max-w-2xl">
          {!currentDue ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center">
              <BookOpen className="w-8 h-8 text-[var(--text-muted)] mx-auto mb-3" />
              <h3 className="text-sm font-bold text-[var(--text)] mb-1">{t('allCaughtUpTitle')}</h3>
              <p className="text-xs text-[var(--text-muted)] mb-4">{t('allCaughtUpDesc')}</p>
              <button
                type="button"
                onClick={() => {
                  setAddingCard(true);
                  setTab('cards');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold bg-[var(--surface-subtle)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--border-strong)] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {t('addCard')}
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 space-y-6">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)] tabular-nums">
                <span>{currentDue.topic || t('navReview')}</span>
                <span>
                  {t('easeLabel')}: {currentDue.ease.toFixed(2)} · {dueCards.length} left
                </span>
              </div>

              <div className="min-h-[120px] flex flex-col justify-center">
                <p className="text-lg font-semibold text-[var(--text)] leading-relaxed">{currentDue.question}</p>
                {answerShown && (
                  <div className="mt-5 pt-5 border-t border-[var(--border)]">
                    <SafeMarkdown content={currentDue.answer} />
                  </div>
                )}
              </div>

              {!answerShown ? (
                <button
                  type="button"
                  onClick={() => setAnswerShown(true)}
                  className="w-full rounded-xl py-2.5 text-sm font-semibold bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
                >
                  {t('showAnswer')}
                </button>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => handleGrade(1)}
                    className="rounded-xl py-2.5 px-3 text-xs font-semibold border border-[var(--danger)]/35 bg-[var(--danger-soft)] text-[var(--danger)] hover:opacity-90 cursor-pointer"
                  >
                    {t('gradeAgain')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGrade(3)}
                    className="rounded-xl py-2.5 px-3 text-xs font-semibold border border-[var(--warning)]/35 bg-[var(--warning-soft)] text-[var(--warning)] hover:opacity-90 cursor-pointer"
                  >
                    {t('gradeHard')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGrade(4)}
                    className="rounded-xl py-2.5 px-3 text-xs font-semibold border border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-90 cursor-pointer"
                  >
                    {t('gradeGood')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGrade(5)}
                    className="rounded-xl py-2.5 px-3 text-xs font-semibold border border-[var(--success)]/35 bg-[var(--success-soft)] text-[var(--success)] hover:opacity-90 cursor-pointer"
                  >
                    {t('gradeEasy')}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab: All Cards */}
      {tab === 'cards' && (
        <div className="space-y-4">
          {addingCard && (
            <form
              onSubmit={handleAddCard}
              className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-5 space-y-3 max-w-2xl"
            >
              <input
                type="text"
                value={newTopic}
                onChange={(e) => setNewTopic(e.target.value)}
                placeholder={t('cardTopic')}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
              />
              <textarea
                rows={2}
                required
                value={newQ}
                onChange={(e) => setNewQ(e.target.value)}
                placeholder={t('cardQuestion')}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
              />
              <textarea
                rows={2}
                required
                value={newA}
                onChange={(e) => setNewA(e.target.value)}
                placeholder={t('cardAnswer')}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="rounded-lg px-4 py-2 text-xs font-semibold bg-[var(--accent)] text-[var(--accent-text)] cursor-pointer"
                >
                  {t('save')}
                </button>
                <button
                  type="button"
                  onClick={() => setAddingCard(false)}
                  className="rounded-lg px-4 py-2 text-xs font-medium border border-[var(--border)] text-[var(--text)] cursor-pointer"
                >
                  {t('cancel')}
                </button>
              </div>
            </form>
          )}

          {cards.length === 0 ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-xs text-[var(--text-muted)]">
              {t('noCardsLabel')}
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)] overflow-hidden">
              {cards.map((card) => (
                <div key={card.id} className="p-4 flex items-start justify-between gap-4 hover:bg-[var(--surface-subtle)]/40 transition-colors">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)] mb-1 tabular-nums">
                      {card.topic && <span>{card.topic}</span>}
                      {card.topic && <span aria-hidden="true">·</span>}
                      <span>{card.due}</span>
                      <span aria-hidden="true">·</span>
                      <span>{t('intervalDays', { days: card.interval })}</span>
                      <span aria-hidden="true">·</span>
                      <span>{t('easeLabel')} {card.ease.toFixed(2)}</span>
                    </div>
                    <p className="text-sm font-semibold text-[var(--text)]">{card.question}</p>
                    <p className="text-xs text-[var(--text-muted)] mt-1">{card.answer}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteCard(card.id)}
                    className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors cursor-pointer shrink-0"
                    title={t('delete')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab: Sessions & Recall Search */}
      {tab === 'sessions' && (
        <div className="space-y-4">
          <form onSubmit={handleRecall} className="flex items-center gap-2 max-w-xl">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                value={recallQuery}
                onChange={(e) => {
                  setRecallQuery(e.target.value);
                  if (!e.target.value.trim()) setRecallResults(null);
                }}
                placeholder={t('searchRecallPlaceholder')}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] ps-9 pe-3 py-2 text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg px-4 py-2 text-xs font-semibold bg-[var(--surface-subtle)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--border-strong)] cursor-pointer"
            >
              {t('search')}
            </button>
          </form>

          {recallResults && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>{recallResults.length} results</span>
                <button
                  type="button"
                  onClick={() => setRecallResults(null)}
                  className="hover:text-[var(--text)] cursor-pointer"
                >
                  {t('close')}
                </button>
              </div>
              {recallResults.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    const full = sessions.find((s) => s.id === m.id);
                    if (full) setSelectedSession(full);
                  }}
                  className="w-full text-start rounded-lg p-2.5 hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
                >
                  <div className="text-sm font-semibold text-[var(--text)]">{m.title}</div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5 tabular-nums">{m.date}</div>
                </button>
              ))}
            </div>
          )}

          {sessions.length === 0 ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center">
              <FileText className="w-8 h-8 text-[var(--text-muted)] mx-auto mb-3" />
              <h3 className="text-sm font-bold text-[var(--text)] mb-1">{t('noSessionsTitle')}</h3>
              <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">{t('noSessionsDesc')}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)] overflow-hidden">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className={`p-4 flex items-start justify-between gap-2 cursor-pointer transition-colors ${
                      selectedSession?.id === s.id ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--surface-subtle)]/50'
                    }`}
                    onClick={() => setSelectedSession(s)}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--text)] truncate">{s.title}</div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-1 tabular-nums">
                        {s.createdAt.slice(0, 16).replace('T', ' ')} · {s.mode}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteSession(s.filename);
                      }}
                      className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="lg:col-span-7 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 min-h-[240px]">
                {selectedSession ? (
                  <>
                    <div className="flex items-center justify-between pb-3 mb-3 border-b border-[var(--border)]">
                      <div>
                        <h3 className="text-base font-bold text-[var(--text)]">{selectedSession.title}</h3>
                        <p className="text-[11px] text-[var(--text-muted)] tabular-nums mt-0.5">
                          {selectedSession.filename} · {selectedSession.mode}
                        </p>
                      </div>
                    </div>
                    <SafeMarkdown content={selectedSession.content} />
                  </>
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">{sessions[0]?.title}</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab: Memory & Inbox */}
      {tab === 'memory' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--text)]">{t('memoryTitle')}</h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">{t('memoryDesc')}</p>
              </div>
              <span className="text-[11px] text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                {t('memoryChars', { used: memoryDraft.length, max: maxMemoryChars })}
              </span>
            </div>
            <textarea
              rows={10}
              maxLength={maxMemoryChars}
              value={memoryDraft}
              onChange={(e) => setMemoryDraft(e.target.value)}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-sm leading-relaxed text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSaveMemory}
                className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold bg-[var(--accent)] text-[var(--accent-text)] cursor-pointer"
              >
                {savedNotice === 'memory' ? <Check className="w-3.5 h-3.5" /> : null}
                {savedNotice === 'memory' ? t('saved') : t('save')}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 flex flex-col gap-3">
            <div>
              <h3 className="text-sm font-bold text-[var(--text)]">{t('inboxTitle')}</h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">{t('inboxEmpty')}</p>
            </div>
            <textarea
              rows={10}
              value={inboxDraft}
              onChange={(e) => setInboxDraft(e.target.value)}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-sm font-mono leading-relaxed text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSaveInbox}
                className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold bg-[var(--accent)] text-[var(--accent-text)] cursor-pointer"
              >
                {savedNotice === 'inbox' ? <Check className="w-3.5 h-3.5" /> : null}
                {savedNotice === 'inbox' ? t('saved') : t('save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
