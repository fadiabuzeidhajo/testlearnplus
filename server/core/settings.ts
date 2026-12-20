import fs from 'node:fs';
import type { AppSettings } from '../../shared/types.ts';
import { ensureAppDirs, HELPER_PROMPT_PATH, SETTINGS_PATH } from './paths.ts';

export const DEFAULT_HELPER_PROMPT = `أنت مدقق ومساعد خبير لـ Pip.
أجب باختصار ودقة وبنص عادي واضح يصلح للقراءة بصوت عالٍ، بدون تنسيق markdown، وبنفس لغة السؤال.
إذا لم تكن متأكداً أو لم تظهر المعلومة في الصورة، قل ذلك بصراحة.

You are Pip's expert fact-checker and helper.
Answer concisely and accurately in plain text suitable for reading aloud, without markdown formatting, in the exact language of the question.
If you are unsure or the detail is not visible, state that honestly.`;

export function getDefaultSettings(): AppSettings {
  return {
    voice: {
      engine: 'live',
      model: 'gemini-4-live',
      voice: 'Zephyr',
      store: false,
    },
    visual: {
      mode: 'smart',
      minIntervalSeconds: 3,
      changeThreshold: 0.08,
      maxWidth: 1280,
    },
    helper: {
      default: 'gemini:gemini-helium',
      routes: {
        math: 'gemini:gemini-4-hydrogen',
        code: 'gemini:gemini-helium',
        quick: 'gemini:gemini-3.5-flash-lite',
        general: 'gemini:gemini-helium',
      },
      fallback: ['gemini:gemini-helium', 'gemini:gemini-3.5-flash-lite'],
      secondOpinion: 'gemini:gemini-4-hydrogen',
      summary: 'gemini:gemini-helium',
      sendScreenshot: true,
      timeoutSeconds: 60,
    },
    privacy: {
      blockedApps: ['KeePass.exe', 'KeePassXC.exe', '1Password.exe', 'Bitwarden.exe'],
      blockedTitles: ['bank', 'Bank', 'Sparkasse', 'PayPal', 'Password', 'كلمة المرور'],
    },
    hotkeys: {
      toggle: 'Alt+Space',
      pushToTalk: null,
      snipAndAsk: 'Alt+S',
      mute: 'Alt+M',
    },
    learning: {
      notesFolder: 'data/rigel-learn/notes',
      summaries: true,
      memory: true,
      cards: true,
    },
    ui: {
      language: 'ar',
      theme: 'dark',
      overlay: {
        x: null,
        y: null,
        alwaysOnTop: true,
      },
    },
    mode: 'teacher',
    onboardingComplete: false,
  };
}

function mergeSettings(base: AppSettings, incoming: Partial<AppSettings>): AppSettings {
  return {
    voice: {
      ...base.voice,
      ...(incoming.voice ?? {}),
      store: false,
    },
    visual: {
      ...base.visual,
      ...(incoming.visual ?? {}),
      minIntervalSeconds: Math.max(1, Math.min(30, Number(incoming.visual?.minIntervalSeconds ?? base.visual.minIntervalSeconds))),
      changeThreshold: Math.max(0.02, Math.min(0.4, Number(incoming.visual?.changeThreshold ?? base.visual.changeThreshold))),
      maxWidth: Math.max(480, Math.min(1920, Number(incoming.visual?.maxWidth ?? base.visual.maxWidth))),
    },
    helper: {
      ...base.helper,
      ...(incoming.helper ?? {}),
      routes: {
        ...base.helper.routes,
        ...(incoming.helper?.routes ?? {}),
      },
      fallback: Array.isArray(incoming.helper?.fallback)
        ? incoming.helper.fallback.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 5)
        : base.helper.fallback,
      timeoutSeconds: Math.max(10, Math.min(180, Number(incoming.helper?.timeoutSeconds ?? base.helper.timeoutSeconds))),
    },
    privacy: {
      blockedApps: Array.isArray(incoming.privacy?.blockedApps)
        ? incoming.privacy.blockedApps.filter((s): s is string => typeof s === 'string').map((s) => s.trim()).filter(Boolean)
        : base.privacy.blockedApps,
      blockedTitles: Array.isArray(incoming.privacy?.blockedTitles)
        ? incoming.privacy.blockedTitles.filter((s): s is string => typeof s === 'string').map((s) => s.trim()).filter(Boolean)
        : base.privacy.blockedTitles,
    },
    hotkeys: {
      ...base.hotkeys,
      ...(incoming.hotkeys ?? {}),
    },
    learning: {
      ...base.learning,
      ...(incoming.learning ?? {}),
    },
    ui: {
      language: incoming.ui?.language && ['ar', 'en', 'de'].includes(incoming.ui.language) ? incoming.ui.language : base.ui.language,
      theme: incoming.ui?.theme && ['dark', 'light', 'system'].includes(incoming.ui.theme) ? incoming.ui.theme : base.ui.theme,
      overlay: {
        ...base.ui.overlay,
        ...(incoming.ui?.overlay ?? {}),
      },
    },
    mode: typeof incoming.mode === 'string' && incoming.mode.trim() ? incoming.mode.trim() : base.mode,
    onboardingComplete: Boolean(incoming.onboardingComplete ?? base.onboardingComplete),
  };
}

export function loadSettings(): AppSettings {
  ensureAppDirs();
  const defaults = getDefaultSettings();
  if (!fs.existsSync(SETTINGS_PATH)) {
    fs.writeFileSync(SETTINGS_PATH, JSON.stringify(defaults, null, 2), 'utf-8');
    return defaults;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf-8')) as Partial<AppSettings>;
    return mergeSettings(defaults, raw);
  } catch {
    return defaults;
  }
}

export function saveSettings(patch: Partial<AppSettings>): AppSettings {
  ensureAppDirs();
  const current = loadSettings();
  const next = mergeSettings(current, patch);
  fs.writeFileSync(SETTINGS_PATH, JSON.stringify(next, null, 2), 'utf-8');
  return next;
}

export function loadHelperPrompt(): string {
  ensureAppDirs();
  if (!fs.existsSync(HELPER_PROMPT_PATH)) {
    fs.writeFileSync(HELPER_PROMPT_PATH, DEFAULT_HELPER_PROMPT, 'utf-8');
    return DEFAULT_HELPER_PROMPT;
  }
  return fs.readFileSync(HELPER_PROMPT_PATH, 'utf-8').trim() || DEFAULT_HELPER_PROMPT;
}

export function saveHelperPrompt(prompt: string): string {
  ensureAppDirs();
  const trimmed = prompt.trim() || DEFAULT_HELPER_PROMPT;
  fs.writeFileSync(HELPER_PROMPT_PATH, trimmed, 'utf-8');
  return trimmed;
}
