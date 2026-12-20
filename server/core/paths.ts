import fs from 'node:fs';
import path from 'node:path';

export const DATA_ROOT = path.resolve(process.cwd(), 'data', 'rigel-learn');
export const CONFIG_DIR = path.join(DATA_ROOT, 'config');
export const MODES_DIR = path.join(CONFIG_DIR, 'modes');
export const NOTES_DIR = path.join(DATA_ROOT, 'notes');
export const SESSIONS_DIR = path.join(NOTES_DIR, 'sessions');

export const SETTINGS_PATH = path.join(CONFIG_DIR, 'settings.json');
export const HELPER_PROMPT_PATH = path.join(CONFIG_DIR, 'helper.md');
export const MEMORY_PATH = path.join(NOTES_DIR, 'memory.md');
export const CARDS_PATH = path.join(NOTES_DIR, 'cards.json');
export const INBOX_PATH = path.join(NOTES_DIR, 'inbox.md');
export const LOGS_PATH = path.join(DATA_ROOT, 'logs.json');

export function ensureAppDirs(): void {
  for (const dir of [DATA_ROOT, CONFIG_DIR, MODES_DIR, NOTES_DIR, SESSIONS_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

/**
 * Safely resolve a filename inside a confined base directory, blocking path traversal.
 */
export function resolveSafeChild(baseDir: string, rawName: string): string {
  const cleaned = rawName.trim().replaceAll('\0', '');
  if (!cleaned || cleaned.includes('..') || cleaned.includes('/') || cleaned.includes('\\')) {
    throw new Error('Invalid file identifier');
  }
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, cleaned);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Path outside allowed directory');
  }
  return resolvedTarget;
}

export function sanitizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}
