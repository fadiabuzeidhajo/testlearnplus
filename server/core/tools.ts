import crypto from 'node:crypto';
import type { HelperKind, HighlightOverlay, SourceCitation } from '../../shared/types.ts';
import { ai, extractCitations, PRIMARY_MODEL, stripDataUrlPrefix } from './gemini.ts';
import { askHelper } from './helperRouter.ts';
import { appendInboxNote, getDueCards, gradeCard, recallSessions } from './learning.ts';
import { getModeById, listModes } from './modes.ts';

export interface ToolDefinitionSpec {
  type: 'function';
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
  needsConfirmation?: boolean;
}

export const PIP_TOOL_DEFINITIONS: ToolDefinitionSpec[] = [
  {
    type: 'function',
    name: 'ask_helper',
    description:
      "Ask a stronger helper model before stating something you are not sure of: a calculation, answer, code, or detail on the user's screen. The helper sees the latest screenshot if allowed. Say a short 'one moment' line before calling it.",
    parameters: {
      type: 'object',
      properties: {
        question: { type: 'string', description: 'What to check, with every detail the helper needs.' },
        kind: { type: 'string', enum: ['math', 'code', 'quick', 'general'], description: 'Kind of question to route to the right helper.' },
        important: { type: 'boolean', description: 'True only when a wrong answer really matters: asks two helpers and compares them.' },
      },
      required: ['question', 'kind'],
    },
  },
  {
    type: 'function',
    name: 'highlight_text',
    description:
      'Find specific visible text on the current screen/camera frame using OCR and draw a highlight box/circle around it with a short label. Most accurate pointing tool — prefer this over highlight_area.',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'The exact visible word, button label, or short phrase to locate on screen.' },
        label: { type: 'string', description: 'Short 1-3 word pointer caption shown next to the highlight.' },
        shape: { type: 'string', enum: ['circle', 'box', 'arrow'], description: 'Overlay shape to draw.' },
      },
      required: ['text'],
    },
  },
  {
    type: 'function',
    name: 'highlight_area',
    description:
      'Draw a highlight overlay at relative coordinates (0 to 1000) on the latest screen/camera frame when no exact text exists.',
    parameters: {
      type: 'object',
      properties: {
        ymin: { type: 'number', description: 'Top coordinate 0..1000' },
        xmin: { type: 'number', description: 'Left coordinate 0..1000' },
        ymax: { type: 'number', description: 'Bottom coordinate 0..1000' },
        xmax: { type: 'number', description: 'Right coordinate 0..1000' },
        label: { type: 'string', description: 'Short pointer label' },
        shape: { type: 'string', enum: ['circle', 'box', 'arrow'] },
      },
      required: ['ymin', 'xmin', 'ymax', 'xmax'],
    },
  },
  {
    type: 'function',
    name: 'clear_highlights',
    description: 'Clear all active highlight overlays drawn on the screen preview.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function',
    name: 'read_screen_text',
    description: 'Read all visible text accurately (OCR) from the latest screen/camera frame or snipped region.',
    parameters: {
      type: 'object',
      properties: {
        focus: { type: 'string', description: 'Optional area or detail to focus reading on.' },
      },
    },
  },
  {
    type: 'function',
    name: 'read_clipboard',
    description: 'Read the text currently copied to the user clipboard (browser permission required).',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function',
    name: 'save_note',
    description: 'Append a concise learning note or vocabulary item to notes/inbox.md.',
    parameters: {
      type: 'object',
      properties: {
        note: { type: 'string', description: 'The concise note text to save.' },
      },
      required: ['note'],
    },
  },
  {
    type: 'function',
    name: 'web_search',
    description: 'Search the live web for up-to-date facts, documentation, or references and return cited answers.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query.' },
      },
      required: ['query'],
    },
  },
  {
    type: 'function',
    name: 'switch_mode',
    description: 'Switch Pip to another learning mode mid-session (e.g. teacher, assistant, code-review, language, review).',
    parameters: {
      type: 'object',
      properties: {
        modeId: { type: 'string', description: 'The target mode id.' },
      },
      required: ['modeId'],
    },
  },
  {
    type: 'function',
    name: 'recall',
    description: 'Search past session summary markdown files to remember what the user previously studied.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Keywords or topic to search for.' },
      },
      required: ['query'],
    },
  },
  {
    type: 'function',
    name: 'review_next',
    description: 'Fetch the next due spaced-repetition flashcard (SM-2) from cards.json to quiz the user.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function',
    name: 'review_grade',
    description: 'Grade a review card with SM-2 after the user answers (0-5: 1 Again, 3 Hard, 4 Good, 5 Easy).',
    parameters: {
      type: 'object',
      properties: {
        cardId: { type: 'string', description: 'ID of the card being graded.' },
        quality: { type: 'number', description: 'SM-2 quality score from 0 to 5.' },
      },
      required: ['cardId', 'quality'],
    },
  },
  {
    type: 'function',
    name: 'export_session_report',
    description: 'Prepare and download a formatted Markdown report of the current learning session. Requires explicit user confirmation every time.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Report title.' },
      },
      required: ['title'],
    },
    needsConfirmation: true,
  },
];

export function getToolsForMode(allowedNames: string[]): ToolDefinitionSpec[] {
  const allowed = new Set(allowedNames);
  return PIP_TOOL_DEFINITIONS.filter((t) => allowed.has(t.name));
}

export interface ServerToolContext {
  latestImage?: string;
  privacyHidden?: boolean;
  modeId: string;
}

export interface ServerToolExecutionResult {
  output: Record<string, unknown>;
  summary: string;
  durationMs: number;
  disagreement?: boolean;
  helperUsed?: string;
  citations?: SourceCitation[];
  clientAction?:
    | { type: 'highlight'; overlay: HighlightOverlay }
    | { type: 'clear_highlights' }
    | { type: 'switch_mode'; modeId: string }
    | { type: 'request_clipboard' }
    | { type: 'request_confirmation'; toolName: string; title: string; description: string; args: Record<string, unknown> }
    | { type: 'cards_updated' };
}

export async function runOcrRead(imageBase64: string, focus?: string): Promise<string> {
  const parsed = stripDataUrlPrefix(imageBase64);
  const prompt = focus
    ? `Transcribe all visible text accurately in this region/focus: "${focus}". Preserve layout and code indentation. Plain text only.`
    : 'Transcribe all visible text on this screen accurately. Preserve layout, headings, UI labels, and code indentation. Plain text only.';
  const interaction = await ai.interactions.create({
    model: PRIMARY_MODEL,
    input: [
      { type: 'image', mime_type: parsed.mimeType, data: parsed.data },
      { type: 'text', text: prompt },
    ],
    store: false,
  });
  return (interaction.output_text ?? '').trim();
}

export async function findTextCoordinates(
  imageBase64: string,
  targetText: string
): Promise<{ found: boolean; ymin: number; xmin: number; ymax: number; xmax: number; matchedText?: string }> {
  const parsed = stripDataUrlPrefix(imageBase64);
  const interaction = await ai.interactions.create({
    model: PRIMARY_MODEL,
    input: [
      { type: 'image', mime_type: parsed.mimeType, data: parsed.data },
      {
        type: 'text',
        text: `Locate the UI element or text "${targetText}" in this image. Return normalized integer coordinates from 0 to 1000 for its bounding box [ymin, xmin, ymax, xmax]. If not found, set found to false.`,
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          found: { type: 'boolean' },
          ymin: { type: 'number' },
          xmin: { type: 'number' },
          ymax: { type: 'number' },
          xmax: { type: 'number' },
          matchedText: { type: 'string' },
        },
        required: ['found', 'ymin', 'xmin', 'ymax', 'xmax'],
      },
    },
    store: false,
  });

  const data = JSON.parse(interaction.output_text ?? '{"found":false,"ymin":0,"xmin":0,"ymax":0,"xmax":0}') as {
    found: boolean;
    ymin: number;
    xmin: number;
    ymax: number;
    xmax: number;
    matchedText?: string;
  };
  const clamp = (n: number) => Math.max(0, Math.min(1000, Number(n) || 0));
  return {
    found: Boolean(data.found),
    ymin: clamp(data.ymin),
    xmin: clamp(data.xmin),
    ymax: clamp(data.ymax),
    xmax: clamp(data.xmax),
    matchedText: data.matchedText,
  };
}

export async function executeServerTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ServerToolContext
): Promise<ServerToolExecutionResult> {
  const startedAt = Date.now();
  const mode = getModeById(ctx.modeId);

  switch (name) {
    case 'ask_helper': {
      const question = String(args.question ?? '').trim();
      const kind = (['math', 'code', 'quick', 'general'].includes(String(args.kind)) ? String(args.kind) : 'general') as HelperKind;
      const important = Boolean(args.important);
      const res = await askHelper({
        question,
        kind,
        important,
        imageBase64: ctx.latestImage,
        overrideSpec: mode?.helper,
        privacyHidden: ctx.privacyHidden,
      });
      return {
        output: {
          answer: res.answer,
          helperUsed: res.helperUsed,
          disagreement: Boolean(res.disagreement),
          secondHelperUsed: res.secondHelperUsed,
          durationMs: res.durationMs,
        },
        summary: res.disagreement
          ? `Helpers disagree (${res.helperUsed} vs ${res.secondHelperUsed}) · ${(res.durationMs / 1000).toFixed(1)}s`
          : `Asked ${res.helperUsed} (${kind}) · ${(res.durationMs / 1000).toFixed(1)}s`,
        durationMs: res.durationMs,
        disagreement: res.disagreement,
        helperUsed: res.helperUsed,
        citations: res.citations,
      };
    }

    case 'highlight_text': {
      if (ctx.privacyHidden || !ctx.latestImage) {
        return {
          output: { found: false, reason: ctx.privacyHidden ? 'screen hidden by privacy rule' : 'no active visual frame' },
          summary: ctx.privacyHidden ? 'Screen hidden by privacy rule' : 'No visual frame available to highlight',
          durationMs: Date.now() - startedAt,
        };
      }
      const targetText = String(args.text ?? '').trim();
      const label = args.label ? String(args.label).slice(0, 40) : targetText.slice(0, 28);
      const shape = (['circle', 'box', 'arrow'].includes(String(args.shape)) ? String(args.shape) : 'circle') as 'circle' | 'box' | 'arrow';
      const coords = await findTextCoordinates(ctx.latestImage, targetText);
      if (!coords.found) {
        return {
          output: { found: false, text: targetText },
          summary: `Text not found: "${targetText}"`,
          durationMs: Date.now() - startedAt,
        };
      }
      const overlay: HighlightOverlay = {
        id: crypto.randomUUID(),
        kind: shape,
        ymin: coords.ymin,
        xmin: coords.xmin,
        ymax: coords.ymax,
        xmax: coords.xmax,
        label,
        source: 'ocr',
      };
      return {
        output: { found: true, overlay },
        summary: `Highlighted "${coords.matchedText || targetText}"`,
        durationMs: Date.now() - startedAt,
        clientAction: { type: 'highlight', overlay },
      };
    }

    case 'highlight_area': {
      if (ctx.privacyHidden) {
        return {
          output: { ok: false, reason: 'screen hidden by privacy rule' },
          summary: 'Screen hidden by privacy rule',
          durationMs: Date.now() - startedAt,
        };
      }
      const clamp = (n: unknown) => Math.max(0, Math.min(1000, Number(n) || 0));
      const shape = (['circle', 'box', 'arrow'].includes(String(args.shape)) ? String(args.shape) : 'box') as 'circle' | 'box' | 'arrow';
      const overlay: HighlightOverlay = {
        id: crypto.randomUUID(),
        kind: shape,
        ymin: clamp(args.ymin),
        xmin: clamp(args.xmin),
        ymax: clamp(args.ymax),
        xmax: clamp(args.xmax),
        label: args.label ? String(args.label).slice(0, 40) : undefined,
        source: 'area',
      };
      return {
        output: { ok: true, overlay },
        summary: overlay.label ? `Highlighted area: "${overlay.label}"` : 'Highlighted screen area',
        durationMs: Date.now() - startedAt,
        clientAction: { type: 'highlight', overlay },
      };
    }

    case 'clear_highlights':
      return {
        output: { ok: true },
        summary: 'Cleared highlights',
        durationMs: Date.now() - startedAt,
        clientAction: { type: 'clear_highlights' },
      };

    case 'read_screen_text': {
      if (ctx.privacyHidden || !ctx.latestImage) {
        return {
          output: { text: '', reason: ctx.privacyHidden ? 'screen hidden by privacy rule' : 'no active visual frame' },
          summary: ctx.privacyHidden ? 'Screen hidden by privacy rule' : 'No screen image shared',
          durationMs: Date.now() - startedAt,
        };
      }
      const text = await runOcrRead(ctx.latestImage, args.focus ? String(args.focus) : undefined);
      return {
        output: { text },
        summary: `Read screen text (${text.length} chars)`,
        durationMs: Date.now() - startedAt,
      };
    }

    case 'read_clipboard':
      return {
        output: { pendingClientRead: true },
        summary: 'Requested clipboard text',
        durationMs: Date.now() - startedAt,
        clientAction: { type: 'request_clipboard' },
      };

    case 'save_note': {
      const note = String(args.note ?? '').trim();
      if (!note) {
        return { output: { ok: false }, summary: 'Empty note skipped', durationMs: Date.now() - startedAt };
      }
      appendInboxNote(note);
      return {
        output: { ok: true, saved: note },
        summary: `Saved note to inbox.md`,
        durationMs: Date.now() - startedAt,
      };
    }

    case 'web_search': {
      const query = String(args.query ?? '').trim();
      const interaction = await ai.interactions.create({
        model: PRIMARY_MODEL,
        input: query,
        tools: [{ type: 'google_search' }],
        store: false,
      });
      const text = (interaction.output_text ?? '').trim();
      const citations = extractCitations(interaction as Parameters<typeof extractCitations>[0]);
      return {
        output: { answer: text, sources: citations },
        summary: `Web search: "${query}" (${citations.length} sources)`,
        durationMs: Date.now() - startedAt,
        citations,
      };
    }

    case 'switch_mode': {
      const modeId = String(args.modeId ?? '').trim();
      const available = listModes();
      const found = available.find((m) => m.id === modeId);
      if (!found) {
        return {
          output: { ok: false, availableModes: available.map((m) => m.id) },
          summary: `Unknown mode "${modeId}"`,
          durationMs: Date.now() - startedAt,
        };
      }
      return {
        output: { ok: true, modeId: found.id, name: found.name },
        summary: `Switched mode to ${found.id}`,
        durationMs: Date.now() - startedAt,
        clientAction: { type: 'switch_mode', modeId: found.id },
      };
    }

    case 'recall': {
      const query = String(args.query ?? '');
      const matches = recallSessions(query);
      return {
        output: { matches },
        summary: `Recall "${query}" (${matches.length} matches)`,
        durationMs: Date.now() - startedAt,
      };
    }

    case 'review_next': {
      const due = getDueCards();
      if (due.length === 0) {
        return {
          output: { done: true, remaining: 0 },
          summary: 'No cards due today',
          durationMs: Date.now() - startedAt,
        };
      }
      const next = due[0];
      return {
        output: {
          cardId: next.id,
          question: next.question,
          answer: next.answer,
          topic: next.topic,
          dueCount: due.length,
          note: 'Read ONLY the question first. Do not reveal the answer until the user responds.',
        },
        summary: `Loaded review card (${due.length} due)`,
        durationMs: Date.now() - startedAt,
      };
    }

    case 'review_grade': {
      const cardId = String(args.cardId ?? '');
      const quality = Number(args.quality ?? 3);
      const updated = gradeCard(cardId, quality);
      return {
        output: { ok: true, nextDue: updated.due, intervalDays: updated.interval, ease: updated.ease },
        summary: `Graded card (${quality}/5) · next in ${updated.interval}d`,
        durationMs: Date.now() - startedAt,
        clientAction: { type: 'cards_updated' },
      };
    }

    case 'export_session_report': {
      const title = String(args.title ?? 'Session Report').trim();
      return {
        output: { awaitingConfirmation: true },
        summary: `Awaiting approval to export "${title}"`,
        durationMs: Date.now() - startedAt,
        clientAction: {
          type: 'request_confirmation',
          toolName: 'export_session_report',
          title: 'Export Session Report',
          description: `Pip wants to export "${title}" as a Markdown file to your device.`,
          args: { title },
        },
      };
    }

    default:
      return {
        output: { error: `Unknown tool: ${name}` },
        summary: `Unknown tool: ${name}`,
        durationMs: Date.now() - startedAt,
      };
  }
}
