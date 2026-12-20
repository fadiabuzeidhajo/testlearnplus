import type { HelperAskResult, HelperKind, SourceCitation } from '../../shared/types.ts';
import {
  ai,
  extractCitations,
  FAST_MODEL,
  PRIMARY_MODEL,
  REASONING_MODEL,
  stripDataUrlPrefix,
} from './gemini.ts';
import { loadHelperPrompt, loadSettings } from './settings.ts';

export interface HelperSpec {
  provider: string;
  model: string;
  raw: string;
}

const ALLOWED_GEMINI_MODELS = new Set([PRIMARY_MODEL, FAST_MODEL, REASONING_MODEL]);

export function parseSpec(raw: string): HelperSpec {
  const trimmed = raw.trim();
  const idx = trimmed.indexOf(':');
  if (idx === -1) {
    return { provider: trimmed.toLowerCase(), model: PRIMARY_MODEL, raw: trimmed };
  }
  return {
    provider: trimmed.slice(0, idx).trim().toLowerCase(),
    model: trimmed.slice(idx + 1).trim(),
    raw: trimmed,
  };
}

export function listAvailableHelpers(): Array<{
  spec: string;
  label: string;
  kind: 'gemini' | 'fast' | 'reasoning';
  ready: boolean;
}> {
  const ready = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
  return [
    { spec: `gemini:${PRIMARY_MODEL}`, label: 'Gemini Helium (Balanced)', kind: 'gemini', ready },
    { spec: `gemini:${REASONING_MODEL}`, label: 'Gemini 4 Hydrogen (Reasoning / Code / Math)', kind: 'reasoning', ready },
    { spec: `gemini:${FAST_MODEL}`, label: 'Gemini 3.5 Flash Lite (Fast / Quick)', kind: 'fast', ready },
  ];
}

function resolveModelFromSpec(specStr: string): { model: string; thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high' } {
  const spec = parseSpec(specStr);
  if (spec.provider === 'gemini' && ALLOWED_GEMINI_MODELS.has(spec.model)) {
    if (spec.model === FAST_MODEL) return { model: FAST_MODEL, thinkingLevel: 'minimal' };
    if (spec.model === REASONING_MODEL) return { model: REASONING_MODEL, thinkingLevel: 'medium' };
    return { model: PRIMARY_MODEL, thinkingLevel: 'low' };
  }
  // Map desktop helper aliases (e.g. claudecode, antigravity, ollama) cleanly to the closest server-managed Gemini model
  if (spec.provider === 'claudecode' || /opus|reason|pro|hydrogen/i.test(spec.model)) {
    return { model: REASONING_MODEL, thinkingLevel: 'medium' };
  }
  if (spec.provider === 'ollama' || /lite|mini|fast|quick|haiku/i.test(spec.model)) {
    return { model: FAST_MODEL, thinkingLevel: 'minimal' };
  }
  return { model: PRIMARY_MODEL, thinkingLevel: 'low' };
}

async function runSingleHelper(params: {
  spec: string;
  question: string;
  systemPrompt: string;
  imageBase64?: string;
  withWeb?: boolean;
  timeoutMs: number;
}): Promise<{ text: string; citations: SourceCitation[]; modelUsed: string }> {
  const { model, thinkingLevel } = resolveModelFromSpec(params.spec);
  const input: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
  > = [];

  if (params.imageBase64) {
    const parsed = stripDataUrlPrefix(params.imageBase64);
    input.push({
      type: 'image',
      mime_type: parsed.mimeType,
      data: parsed.data,
    });
  }
  input.push({ type: 'text', text: params.question });

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error(`Helper timeout after ${Math.round(params.timeoutMs / 1000)}s`)), params.timeoutMs)
  );

  const interactionPromise = ai.interactions.create({
    model,
    input: input.length === 1 ? params.question : input,
    system_instruction: params.systemPrompt,
    ...(thinkingLevel ? { generation_config: { thinking_level: thinkingLevel } } : {}),
    ...(params.withWeb ? { tools: [{ type: 'google_search' }] } : {}),
    store: false,
  });

  const interaction = await Promise.race([interactionPromise, timeoutPromise]);
  const text = (interaction.output_text ?? '').trim();
  if (!text) {
    throw new Error(`Empty response from helper ${params.spec}`);
  }
  const citations = extractCitations(interaction as Parameters<typeof extractCitations>[0]);
  return { text, citations, modelUsed: model };
}

async function checkAgreement(question: string, answerA: string, answerB: string): Promise<boolean> {
  try {
    const interaction = await ai.interactions.create({
      model: FAST_MODEL,
      input: `Question: ${question}\n\nAnswer A: ${answerA}\n\nAnswer B: ${answerB}\n\nDo Answer A and Answer B agree on the core factual conclusion/value?`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            agree: { type: 'boolean', description: 'True if both answers agree on the core conclusion or value.' },
          },
          required: ['agree'],
        },
      },
      store: false,
    });
    const parsed = JSON.parse(interaction.output_text ?? '{"agree":true}') as { agree?: boolean };
    return Boolean(parsed.agree);
  } catch {
    return true;
  }
}

export async function askHelper(params: {
  question: string;
  kind?: HelperKind;
  important?: boolean;
  imageBase64?: string;
  overrideSpec?: string;
  withWeb?: boolean;
  privacyHidden?: boolean;
}): Promise<HelperAskResult> {
  const startedAt = Date.now();
  const settings = loadSettings();
  const systemPrompt = loadHelperPrompt();
  const kind: HelperKind = params.kind && ['math', 'code', 'quick', 'general'].includes(params.kind) ? params.kind : 'general';
  const timeoutMs = (settings.helper.timeoutSeconds || 60) * 1000;

  const canSendImage = Boolean(params.imageBase64) && settings.helper.sendScreenshot && !params.privacyHidden;
  const effectiveImage = canSendImage ? params.imageBase64 : undefined;

  const primarySpec = params.overrideSpec?.trim() || settings.helper.routes[kind] || settings.helper.default;
  const candidates = Array.from(new Set([primarySpec, ...settings.helper.fallback].filter(Boolean)));
  const attempts: HelperAskResult['attempts'] = [];

  if (params.important && settings.helper.secondOpinion && settings.helper.secondOpinion !== primarySpec) {
    const secondSpec = settings.helper.secondOpinion;
    const [firstRes, secondRes] = await Promise.allSettled([
      runSingleHelper({
        spec: primarySpec,
        question: params.question,
        systemPrompt,
        imageBase64: effectiveImage,
        withWeb: params.withWeb,
        timeoutMs,
      }),
      runSingleHelper({
        spec: secondSpec,
        question: params.question,
        systemPrompt,
        imageBase64: effectiveImage,
        withWeb: params.withWeb,
        timeoutMs,
      }),
    ]);

    if (firstRes.status === 'fulfilled') attempts.push({ spec: primarySpec, status: 'ok' });
    else attempts.push({ spec: primarySpec, status: 'error', error: String(firstRes.reason) });

    if (secondRes.status === 'fulfilled') attempts.push({ spec: secondSpec, status: 'ok' });
    else attempts.push({ spec: secondSpec, status: 'error', error: String(secondRes.reason) });

    if (firstRes.status === 'fulfilled' && secondRes.status === 'fulfilled') {
      const agree = await checkAgreement(params.question, firstRes.value.text, secondRes.value.text);
      return {
        answer: agree
          ? firstRes.value.text
          : `Helpers disagree.\nHelper 1 (${primarySpec}): ${firstRes.value.text}\nHelper 2 (${secondSpec}): ${secondRes.value.text}`,
        helperUsed: primarySpec,
        secondHelperUsed: secondSpec,
        secondAnswer: secondRes.value.text,
        disagreement: !agree,
        durationMs: Date.now() - startedAt,
        attempts,
        citations: [...firstRes.value.citations, ...secondRes.value.citations],
      };
    }

    if (firstRes.status === 'fulfilled') {
      return {
        answer: firstRes.value.text,
        helperUsed: primarySpec,
        durationMs: Date.now() - startedAt,
        attempts,
        citations: firstRes.value.citations,
      };
    }
    if (secondRes.status === 'fulfilled') {
      return {
        answer: secondRes.value.text,
        helperUsed: secondSpec,
        durationMs: Date.now() - startedAt,
        attempts,
        citations: secondRes.value.citations,
      };
    }
    throw firstRes.reason ?? new Error('Both helpers failed');
  }

  let lastError: unknown;
  for (const spec of candidates) {
    try {
      const res = await runSingleHelper({
        spec,
        question: params.question,
        systemPrompt,
        imageBase64: effectiveImage,
        withWeb: params.withWeb,
        timeoutMs,
      });
      attempts.push({ spec, status: 'ok' });
      return {
        answer: res.text,
        helperUsed: spec,
        durationMs: Date.now() - startedAt,
        attempts,
        citations: res.citations,
      };
    } catch (err) {
      lastError = err;
      attempts.push({ spec, status: 'error', error: err instanceof Error ? err.message : String(err) });
    }
  }

  throw lastError ?? new Error('All helpers in the fallback chain failed');
}
