import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { ReviewCard, SessionSummaryRecord } from '../../shared/types.ts';
import {
  CARDS_PATH,
  ensureAppDirs,
  INBOX_PATH,
  MEMORY_PATH,
  resolveSafeChild,
  SESSIONS_DIR,
} from './paths.ts';

export const MAX_MEMORY_CHARS = 2000;

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Math.max(1, Math.round(days)));
  return d.toISOString().slice(0, 10);
}

/* ==================== Memory ==================== */

export function loadMemory(): string {
  ensureAppDirs();
  if (!fs.existsSync(MEMORY_PATH)) {
    fs.writeFileSync(MEMORY_PATH, '', 'utf-8');
    return '';
  }
  return fs.readFileSync(MEMORY_PATH, 'utf-8');
}

export function saveMemory(content: string): string {
  ensureAppDirs();
  const capped = content.slice(0, MAX_MEMORY_CHARS);
  fs.writeFileSync(MEMORY_PATH, capped, 'utf-8');
  return capped;
}

/* ==================== Inbox Notes ==================== */

export function loadInbox(): string {
  ensureAppDirs();
  if (!fs.existsSync(INBOX_PATH)) {
    fs.writeFileSync(INBOX_PATH, '', 'utf-8');
    return '';
  }
  return fs.readFileSync(INBOX_PATH, 'utf-8');
}

export function appendInboxNote(text: string): string {
  ensureAppDirs();
  const existing = loadInbox();
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const entry = `- [${stamp}] ${text.trim()}`;
  const next = existing.trim() ? `${existing.trim()}\n${entry}\n` : `${entry}\n`;
  fs.writeFileSync(INBOX_PATH, next, 'utf-8');
  return next;
}

export function saveInbox(content: string): string {
  ensureAppDirs();
  fs.writeFileSync(INBOX_PATH, content, 'utf-8');
  return content;
}

/* ==================== Review Cards (SM-2) ==================== */

export function loadCards(): ReviewCard[] {
  ensureAppDirs();
  if (!fs.existsSync(CARDS_PATH)) {
    fs.writeFileSync(CARDS_PATH, '[]', 'utf-8');
    return [];
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(CARDS_PATH, 'utf-8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCards(cards: ReviewCard[]): ReviewCard[] {
  ensureAppDirs();
  fs.writeFileSync(CARDS_PATH, JSON.stringify(cards, null, 2), 'utf-8');
  return cards;
}

export function addCard(input: {
  question: string;
  answer: string;
  topic?: string;
  sourceSession?: string;
}): ReviewCard {
  const cards = loadCards();
  const card: ReviewCard = {
    id: crypto.randomUUID(),
    question: input.question.trim(),
    answer: input.answer.trim(),
    topic: input.topic?.trim() || undefined,
    due: todayIsoDate(),
    interval: 0,
    ease: 2.5,
    reps: 0,
    createdAt: new Date().toISOString(),
    sourceSession: input.sourceSession,
  };
  cards.unshift(card);
  saveCards(cards);
  return card;
}

export function deleteCard(id: string): void {
  const cards = loadCards().filter((c) => c.id !== id);
  saveCards(cards);
}

export function getDueCards(): ReviewCard[] {
  const today = todayIsoDate();
  return loadCards()
    .filter((c) => c.due <= today)
    .sort((a, b) => a.due.localeCompare(b.due));
}

/**
 * Standard SM-2 spaced repetition scheduling.
 * quality: 0..5 (1 = Again, 3 = Hard, 4 = Good, 5 = Easy)
 */
export function calculateSm2(card: ReviewCard, qualityRaw: number): ReviewCard {
  const quality = Math.max(0, Math.min(5, Math.round(qualityRaw)));
  let { ease, interval, reps } = card;

  if (quality < 3) {
    reps = 0;
    interval = 1;
  } else {
    if (reps === 0) {
      interval = 1;
    } else if (reps === 1) {
      interval = 6;
    } else {
      interval = Math.max(1, Math.round(interval * ease));
    }
    reps += 1;
  }

  ease = ease + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
  if (ease < 1.3) ease = 1.3;
  ease = Math.round(ease * 100) / 100;

  return {
    ...card,
    ease,
    interval,
    reps,
    due: addDays(todayIsoDate(), interval),
  };
}

export function gradeCard(id: string, quality: number): ReviewCard {
  const cards = loadCards();
  const idx = cards.findIndex((c) => c.id === id);
  if (idx === -1) {
    throw new Error('Card not found');
  }
  const updated = calculateSm2(cards[idx], quality);
  cards[idx] = updated;
  saveCards(cards);
  return updated;
}

/* ==================== Session Summaries ==================== */

function formatSessionTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

export function saveSessionSummary(params: {
  title: string;
  mode: string;
  language: string;
  markdown: string;
}): SessionSummaryRecord {
  ensureAppDirs();
  const now = new Date();
  const stamp = formatSessionTimestamp(now);
  const shortRand = crypto.randomBytes(2).toString('hex');
  const filename = `${stamp}-${shortRand}.md`;
  const target = resolveSafeChild(SESSIONS_DIR, filename);

  const header = [
    '---',
    `title: "${params.title.replace(/"/g, '\\"')}"`,
    `mode: ${params.mode}`,
    `language: ${params.language}`,
    `createdAt: ${now.toISOString()}`,
    '---',
    '',
    params.markdown.trim(),
    '',
  ].join('\n');

  fs.writeFileSync(target, header, 'utf-8');
  return {
    id: filename.replace(/\.md$/, ''),
    filename,
    createdAt: now.toISOString(),
    title: params.title,
    mode: params.mode,
    language: params.language,
    content: params.markdown.trim(),
  };
}

export function listSessionSummaries(): SessionSummaryRecord[] {
  ensureAppDirs();
  const files = fs
    .readdirSync(SESSIONS_DIR)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .reverse();

  return files.map((filename) => {
    const raw = fs.readFileSync(path.join(SESSIONS_DIR, filename), 'utf-8').replace(/\r\n/g, '\n');
    const match = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
    let title = filename.replace(/\.md$/, '');
    let mode = 'teacher';
    let language = 'ar';
    let createdAt = new Date().toISOString();
    let content = raw.trim();

    if (match) {
      const front = match[1];
      content = match[2].trim();
      title = front.match(/title:\s*"((?:\\"|[^"])*)"/)?.[1]?.replace(/\\"/g, '"') || title;
      mode = front.match(/mode:\s*(.+)/)?.[1]?.trim() || mode;
      language = front.match(/language:\s*(.+)/)?.[1]?.trim() || language;
      createdAt = front.match(/createdAt:\s*(.+)/)?.[1]?.trim() || createdAt;
    }

    return {
      id: filename.replace(/\.md$/, ''),
      filename,
      createdAt,
      title,
      mode,
      language,
      content,
    };
  });
}

export function deleteSessionSummary(filename: string): void {
  const target = resolveSafeChild(SESSIONS_DIR, filename.endsWith('.md') ? filename : `${filename}.md`);
  if (fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
}

export function recallSessions(query: string): Array<{ title: string; date: string; snippet: string; id: string }> {
  const q = query.trim().toLowerCase();
  const sessions = listSessionSummaries();
  if (!q) {
    return sessions.slice(0, 5).map((s) => ({
      id: s.id,
      title: s.title,
      date: s.createdAt.slice(0, 10),
      snippet: s.content.slice(0, 260),
    }));
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  const scored = sessions
    .map((s) => {
      const haystack = `${s.title}\n${s.content}`.toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (haystack.includes(tok)) score += 1;
      }
      if (haystack.includes(q)) score += 2;
      return { session: s, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  return scored.map(({ session }) => ({
    id: session.id,
    title: session.title,
    date: session.createdAt.slice(0, 10),
    snippet: session.content.slice(0, 320),
  }));
}

export function clearAllLearningLogs(): void {
  ensureAppDirs();
  const files = fs.readdirSync(SESSIONS_DIR).filter((f) => f.endsWith('.md'));
  for (const f of files) {
    fs.unlinkSync(path.join(SESSIONS_DIR, f));
  }
  fs.writeFileSync(INBOX_PATH, '', 'utf-8');
}
