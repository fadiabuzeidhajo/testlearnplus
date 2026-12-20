import fs from 'node:fs';
import path from 'node:path';
import type { ModeDefinition } from '../../shared/types.ts';
import { ensureAppDirs, MODES_DIR, resolveSafeChild, sanitizeSlug } from './paths.ts';

export const ALL_PIP_TOOL_NAMES = [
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
] as const;

export const DEFAULT_MODES: ModeDefinition[] = [
  {
    id: 'teacher',
    name: { ar: 'معلّم', en: 'Teacher', de: 'Lehrer' },
    helper: 'gemini:gemini-4-hydrogen',
    voice: 'default',
    tools: ['ask_helper', 'highlight_text', 'highlight_area', 'clear_highlights', 'read_screen_text', 'save_note', 'recall', 'switch_mode', 'web_search'],
    isDefault: true,
    instructions: `أنت Pip، معلّم صبور وذكي. لا تعطِ الحل النهائي فوراً؛ اسأل أسئلة قصيرة وواضحة تقود المتعلم خطوة بخطوة لاكتشاف الفكرة بنفسه.
رد دائماً بنفس لغة المتعلم (عربي، إنجليزي، أو ألماني)، باسلوب صوتي طبيعي وموجز بدون إطالة.
عندما تكون غير متأكد من مسألة رياضية أو كود أو تفصيل على الشاشة، قل عبارة قصيرة مثل «لحظة خليني أتأكد» ثم استدعِ أداة ask_helper.
عندما يسألك المتعلم أين يضغط أو أين يوجد شيء على الشاشة، استخدم highlight_text أولاً (لأنه الأدق عبر OCR)، أو highlight_area إذا لم تجد نصاً واضحاً.
احتفظ بنصائحك مركّزة وقابلة للتنفيذ.`,
  },
  {
    id: 'assistant',
    name: { ar: 'مساعد', en: 'Assistant', de: 'Assistent' },
    helper: 'gemini:gemini-helium',
    voice: 'default',
    tools: ['ask_helper', 'highlight_text', 'highlight_area', 'clear_highlights', 'read_screen_text', 'read_clipboard', 'save_note', 'web_search', 'recall', 'switch_mode', 'export_session_report'],
    isDefault: true,
    instructions: `أنت Pip، مساعد شخصي سريع ومباشر. أعطِ الجواب الواضح والمفيد فوراً بدون مقدمات طويلة.
رد دائماً بنفس لغة المستخدم وبنص سهل القراءة صوتياً.
إذا احتجت التحقق من معلومة دقيقة أو حديثة، استخدم ask_helper أو web_search بعد عبارة سريعة «لحظة أتأكد».
استخدم highlight_text للإشارة إلى العناصر على الشاشة بدقة.`,
  },
  {
    id: 'code-review',
    name: { ar: 'مراجعة كود', en: 'Code Review', de: 'Code-Review' },
    helper: 'gemini:gemini-4-hydrogen',
    voice: 'default',
    tools: ['ask_helper', 'highlight_text', 'highlight_area', 'clear_highlights', 'read_screen_text', 'read_clipboard', 'save_note', 'web_search', 'switch_mode'],
    isDefault: true,
    instructions: `أنت Pip في وضع مراجعة الكود. اقرأ الكود المعروض على الشاشة أو الحافظة بدقة عبر read_screen_text أو read_clipboard.
ركّز على الأخطاء المنطقية، مشاكل الأمان، وضوح البنية، والأداء. أشّر مباشرة إلى السطر أو الكلمة المطلوبة باستخدام highlight_text.
للتحليل العميق أو التأكد من سلوك خوارزمية معينة، استدعِ ask_helper مع kind: "code" بعد أن تقول «لحظة أراجع الكود بعمق».
رد بنفس لغة المستخدم وباختصار عملي.`,
  },
  {
    id: 'language',
    name: { ar: 'تعلّم لغة', en: 'Language Coach', de: 'Sprachtrainer' },
    helper: 'gemini:gemini-helium',
    voice: 'default',
    tools: ['save_note', 'recall', 'review_next', 'review_grade', 'switch_mode', 'read_screen_text'],
    isDefault: true,
    instructions: `أنت Pip في وضع تدريب اللغة (الألمانية أو الإنجليزية أو غيرها حسب ما يطلبه المتعلم).
تحدث مع المتعلم باللغة المستهدفة بمستوى يناسب ذاكرته، وإذا أخطأ صحّح الجملة بلطف وبإيجاز ثم اقترح صياغة أكثر طبيعية واطلب منه إعادتها.
عند ظهور مفردات جديدة مهمة أو قواعد تستحق التثبيت، احفظها عبر save_note.
اشرح المعنى بالعربية فقط إذا تعثّر المتعلم أو طلب الشرح.`,
  },
  {
    id: 'review',
    name: { ar: 'مراجعة البطاقات', en: 'Review', de: 'Wiederholen' },
    helper: 'gemini:gemini-3.5-flash-lite',
    voice: 'default',
    tools: ['review_next', 'review_grade', 'recall', 'save_note', 'switch_mode'],
    isDefault: true,
    instructions: `أنت Pip في وضع المراجعة بنظام التكرار المتباعد SM-2.
ابدأ بجلب البطاقة المستحقة التالية باستخدام أداة review_next واقرأ السؤال فقط دون كشف الجواب.
انتظر جواب المتعلم، ثم قيّم الإجابة بدقة وموضوعية: اشرح أي نقطة ناقصة، وحدّد درجة التقييم (0–5: 1 خطأ، 3 صعب، 4 جيد، 5 سهل) عبر review_grade.
بعد التسجيل، انتقل فوراً للسؤال التالي إن وُجد. رد بنفس لغة المتعلم وبحماس هادئ.`,
  },
];

export function serializeModeMarkdown(mode: ModeDefinition): string {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const lines = [
    '---',
    `id: ${mode.id}`,
    `name: { ar: "${esc(mode.name.ar)}", en: "${esc(mode.name.en)}", de: "${esc(mode.name.de)}" }`,
  ];
  if (mode.helper && mode.helper.trim()) {
    lines.push(`helper: ${mode.helper.trim()}`);
  }
  if (mode.voice && mode.voice.trim()) {
    lines.push(`voice: ${mode.voice.trim()}`);
  }
  lines.push(`tools: [${mode.tools.join(', ')}]`);
  lines.push('---');
  lines.push(mode.instructions.trim());
  lines.push('');
  return lines.join('\n');
}

export function parseModeMarkdown(content: string, fallbackId: string): ModeDefinition {
  const normalized = content.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const defaultIds = new Set(DEFAULT_MODES.map((m) => m.id));

  if (!match) {
    return {
      id: fallbackId,
      name: { ar: fallbackId, en: fallbackId, de: fallbackId },
      tools: ['ask_helper', 'save_note', 'recall', 'switch_mode'],
      instructions: normalized.trim(),
      isDefault: defaultIds.has(fallbackId),
    };
  }

  const front = match[1];
  const body = match[2].trim();

  let id = fallbackId;
  let name = { ar: fallbackId, en: fallbackId, de: fallbackId };
  let helper: string | undefined;
  let voice: string | undefined;
  let tools: string[] = ['ask_helper', 'save_note', 'recall', 'switch_mode'];

  for (const rawLine of front.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim();
    const val = line.slice(colonIdx + 1).trim();

    if (key === 'id') {
      id = sanitizeSlug(val) || fallbackId;
    } else if (key === 'helper') {
      helper = val.replace(/\s+#.*$/, '').trim() || undefined;
    } else if (key === 'voice') {
      voice = val.replace(/\s+#.*$/, '').trim() || undefined;
    } else if (key === 'tools') {
      const inner = val.replace(/^\[/, '').replace(/\]$/, '');
      tools = inner
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
    } else if (key === 'name') {
      const ar = val.match(/ar:\s*"((?:\\"|[^"])*)"/)?.[1]?.replace(/\\"/g, '"');
      const en = val.match(/en:\s*"((?:\\"|[^"])*)"/)?.[1]?.replace(/\\"/g, '"');
      const de = val.match(/de:\s*"((?:\\"|[^"])*)"/)?.[1]?.replace(/\\"/g, '"');
      name = {
        ar: ar || en || fallbackId,
        en: en || ar || fallbackId,
        de: de || en || fallbackId,
      };
    }
  }

  return {
    id,
    name,
    helper,
    voice,
    tools,
    instructions: body,
    isDefault: defaultIds.has(id),
  };
}

export function seedDefaultModes(): void {
  ensureAppDirs();
  for (const mode of DEFAULT_MODES) {
    const filePath = path.join(MODES_DIR, `${mode.id}.md`);
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, serializeModeMarkdown(mode), 'utf-8');
    }
  }
}

export function listModes(): ModeDefinition[] {
  seedDefaultModes();
  const files = fs.readdirSync(MODES_DIR).filter((f) => f.endsWith('.md')).sort();
  const defaultOrder = new Map(DEFAULT_MODES.map((m, i) => [m.id, i]));
  const modes = files.map((file) => {
    const full = path.join(MODES_DIR, file);
    const id = file.replace(/\.md$/, '');
    const raw = fs.readFileSync(full, 'utf-8');
    return parseModeMarkdown(raw, id);
  });
  return modes.sort((a, b) => {
    const ia = defaultOrder.get(a.id) ?? 999;
    const ib = defaultOrder.get(b.id) ?? 999;
    if (ia !== ib) return ia - ib;
    return a.id.localeCompare(b.id);
  });
}

export function getModeById(id: string): ModeDefinition | undefined {
  const modes = listModes();
  return modes.find((m) => m.id === id) ?? modes[0];
}

export function saveMode(mode: ModeDefinition): ModeDefinition {
  ensureAppDirs();
  const slug = sanitizeSlug(mode.id);
  if (!slug) {
    throw new Error('Mode ID must contain letters or numbers');
  }
  const clean: ModeDefinition = {
    ...mode,
    id: slug,
    name: {
      ar: mode.name.ar?.trim() || slug,
      en: mode.name.en?.trim() || slug,
      de: mode.name.de?.trim() || slug,
    },
    tools: Array.isArray(mode.tools) ? mode.tools.filter((t) => typeof t === 'string' && t.trim()) : [],
    instructions: mode.instructions?.trim() || '',
    isDefault: DEFAULT_MODES.some((m) => m.id === slug),
  };
  const target = resolveSafeChild(MODES_DIR, `${slug}.md`);
  fs.writeFileSync(target, serializeModeMarkdown(clean), 'utf-8');
  return clean;
}

export function deleteMode(id: string): void {
  const slug = sanitizeSlug(id);
  if (DEFAULT_MODES.some((m) => m.id === slug)) {
    throw new Error('Default modes cannot be deleted');
  }
  const target = resolveSafeChild(MODES_DIR, `${slug}.md`);
  if (fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
}
