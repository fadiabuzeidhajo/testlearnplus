import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { WebSocketServer, WebSocket } from 'ws';
import {
  Behavior,
  InteractionStatus,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';
import { createServer as createViteServer } from 'vite';
import type {
  AppSettings,
  HealthStatus,
  HelperKind,
  ModeDefinition,
  SourceCitation,
  ToolActivity,
} from './shared/types.ts';
import {
  ai,
  audioAi,
  extractGeminiErrorMessage,
  FAST_MODEL,
  isServerAiConfigured,
  liveAi,
  LIVE_MODEL,
  PRIMARY_MODEL,
  stripDataUrlPrefix,
  TRANSCRIBE_MODEL,
  TTS_MODEL,
} from './server/core/gemini.ts';
import { askHelper, listAvailableHelpers } from './server/core/helperRouter.ts';
import {
  addCard,
  clearAllLearningLogs,
  deleteCard,
  deleteSessionSummary,
  getDueCards,
  gradeCard,
  listSessionSummaries,
  loadCards,
  loadInbox,
  loadMemory,
  MAX_MEMORY_CHARS,
  recallSessions,
  saveInbox,
  saveMemory,
  saveSessionSummary,
} from './server/core/learning.ts';
import { deleteMode, getModeById, listModes, saveMode, seedDefaultModes } from './server/core/modes.ts';
import { ensureAppDirs } from './server/core/paths.ts';
import { loadHelperPrompt, loadSettings, saveHelperPrompt, saveSettings } from './server/core/settings.ts';
import { executeServerTool, getToolsForMode, PIP_TOOL_DEFINITIONS, runOcrRead } from './server/core/tools.ts';

const PORT = 3000;

ensureAppDirs();
seedDefaultModes();

function buildSystemInstruction(mode: ModeDefinition, memory: string, uiLang: string): string {
  const parts = [
    mode.instructions.trim(),
    `Active UI language hint: ${uiLang}. Always respond in the exact language the user speaks or writes to you.`,
    'Privacy rule: If the user screen is marked hidden by a privacy rule, acknowledge gently and never guess what is on screen.',
  ];
  if (memory.trim()) {
    parts.push(`--- User Learning Memory (notes/memory.md) ---\n${memory.trim().slice(0, MAX_MEMORY_CHARS)}`);
  }
  return parts.join('\n\n');
}

function toLiveFunctionDeclarations(allowedTools: string[]): FunctionDeclaration[] {
  const toolSpecs = getToolsForMode(allowedTools);
  return toolSpecs.map((tool) => {
    const props: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of Object.entries(tool.parameters.properties)) {
      const def = v as { type?: string; description?: string; enum?: string[] };
      const mappedType =
        def.type === 'number'
          ? Type.NUMBER
          : def.type === 'boolean'
            ? Type.BOOLEAN
            : def.type === 'array'
              ? Type.ARRAY
              : def.type === 'object'
                ? Type.OBJECT
                : Type.STRING;
      props[k] = {
        type: mappedType,
        ...(def.description ? { description: def.description } : {}),
        ...(def.enum ? { enum: def.enum } : {}),
      };
    }
    return {
      name: tool.name,
      description: tool.description,
      behavior: Behavior.NON_BLOCKING,
      parameters: {
        type: Type.OBJECT,
        properties: props as Record<string, never>,
        ...(tool.parameters.required ? { required: tool.parameters.required } : {}),
      },
    };
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  /* ==================== Health & Settings ==================== */

  app.get('/api/health', (_req, res) => {
    const status: HealthStatus = {
      ok: true,
      serverAiConfigured: isServerAiConfigured(),
      primaryModel: PRIMARY_MODEL,
      liveModel: LIVE_MODEL,
      ttsModel: TTS_MODEL,
      transcribeModel: TRANSCRIBE_MODEL,
      availableHelpers: listAvailableHelpers(),
      dataDirReady: true,
    };
    res.json(status);
  });

  app.get('/api/settings', (_req, res) => {
    res.json({
      settings: loadSettings(),
      helperPrompt: loadHelperPrompt(),
    });
  });

  app.put('/api/settings', (req, res) => {
    try {
      const body = req.body as { settings?: Partial<AppSettings>; helperPrompt?: string };
      const next = saveSettings(body.settings ?? (req.body as Partial<AppSettings>));
      const helperPrompt = typeof body.helperPrompt === 'string' ? saveHelperPrompt(body.helperPrompt) : loadHelperPrompt();
      res.json({ settings: next, helperPrompt });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid settings' });
    }
  });

  /* ==================== Modes ==================== */

  app.get('/api/modes', (_req, res) => {
    res.json({ modes: listModes() });
  });

  app.post('/api/modes', (req, res) => {
    try {
      const mode = saveMode(req.body as ModeDefinition);
      res.json({ mode, modes: listModes() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid mode' });
    }
  });

  app.delete('/api/modes/:id', (req, res) => {
    try {
      deleteMode(req.params.id);
      res.json({ ok: true, modes: listModes() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Cannot delete mode' });
    }
  });

  /* ==================== Learning Files (D14) ==================== */

  app.get('/api/learning', (_req, res) => {
    res.json({
      memory: loadMemory(),
      maxMemoryChars: MAX_MEMORY_CHARS,
      inbox: loadInbox(),
      cards: loadCards(),
      dueCards: getDueCards(),
      sessions: listSessionSummaries(),
    });
  });

  app.put('/api/learning/memory', (req, res) => {
    const content = typeof req.body?.content === 'string' ? req.body.content : '';
    res.json({ memory: saveMemory(content), maxMemoryChars: MAX_MEMORY_CHARS });
  });

  app.put('/api/learning/inbox', (req, res) => {
    const content = typeof req.body?.content === 'string' ? req.body.content : '';
    res.json({ inbox: saveInbox(content) });
  });

  app.post('/api/learning/cards', (req, res) => {
    const question = String(req.body?.question ?? '').trim();
    const answer = String(req.body?.answer ?? '').trim();
    if (!question || !answer) {
      res.status(400).json({ error: 'Question and answer are required' });
      return;
    }
    const card = addCard({
      question,
      answer,
      topic: req.body?.topic ? String(req.body.topic) : undefined,
    });
    res.json({ card, cards: loadCards(), dueCards: getDueCards() });
  });

  app.post('/api/learning/cards/:id/grade', (req, res) => {
    try {
      const quality = Number(req.body?.quality ?? 3);
      const card = gradeCard(req.params.id, quality);
      res.json({ card, cards: loadCards(), dueCards: getDueCards() });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Card not found' });
    }
  });

  app.delete('/api/learning/cards/:id', (req, res) => {
    deleteCard(req.params.id);
    res.json({ ok: true, cards: loadCards(), dueCards: getDueCards() });
  });

  app.get('/api/learning/recall', (req, res) => {
    const query = String(req.query.q ?? '');
    res.json({ matches: recallSessions(query) });
  });

  app.delete('/api/learning/sessions/:filename', (req, res) => {
    try {
      deleteSessionSummary(req.params.filename);
      res.json({ ok: true, sessions: listSessionSummaries() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Cannot delete session' });
    }
  });

  app.delete('/api/learning/logs', (_req, res) => {
    clearAllLearningLogs();
    res.json({ ok: true });
  });

  /* ==================== Helper Router & OCR ==================== */

  app.post('/api/helper/ask', async (req, res) => {
    try {
      const question = String(req.body?.question ?? '').trim();
      if (!question) {
        res.status(400).json({ error: 'Question is required' });
        return;
      }
      const result = await askHelper({
        question,
        kind: (req.body?.kind as HelperKind | undefined) ?? 'general',
        important: Boolean(req.body?.important),
        imageBase64: typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : undefined,
        overrideSpec: typeof req.body?.overrideSpec === 'string' ? req.body.overrideSpec : undefined,
        withWeb: Boolean(req.body?.withWeb),
        privacyHidden: Boolean(req.body?.privacyHidden),
      });
      res.json(result);
    } catch (err) {
      const { status, message } = extractGeminiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/vision/ocr', async (req, res) => {
    try {
      const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
      if (!imageBase64) {
        res.status(400).json({ error: 'Image is required' });
        return;
      }
      const text = await runOcrRead(imageBase64, req.body?.focus ? String(req.body.focus) : undefined);
      res.json({ text });
    } catch (err) {
      const { status, message } = extractGeminiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  /* ==================== Turn-Based Voice / Audio Endpoints ==================== */

  app.post('/api/voice/transcribe', async (req, res) => {
    try {
      const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : '';
      if (!audioBase64) {
        res.status(400).json({ error: 'Audio data is required' });
        return;
      }
      const parsed = stripDataUrlPrefix(audioBase64);
      const interaction = await audioAi.interactions.create({
        model: TRANSCRIBE_MODEL,
        input: [
          { type: 'audio', data: parsed.data, mime_type: req.body?.mimeType || parsed.mimeType || 'audio/webm' },
          { type: 'text', text: 'Transcribe this audio accurately in its original spoken language. Return only the transcript text.' },
        ],
        store: false,
      });
      res.json({ text: (interaction.output_text ?? '').trim() });
    } catch (err) {
      const { status, message } = extractGeminiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/voice/tts', async (req, res) => {
    try {
      const text = String(req.body?.text ?? '').trim().slice(0, 1200);
      if (!text) {
        res.status(400).json({ error: 'Text is required' });
        return;
      }
      const settings = loadSettings();
      const voice = typeof req.body?.voice === 'string' && req.body.voice !== 'default' ? req.body.voice : settings.voice.voice || 'Zephyr';
      const interaction = await audioAi.interactions.create({
        model: TTS_MODEL,
        input: [{ type: 'text', text }],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ voice }],
        },
        store: false,
      });
      const data = interaction.output_audio?.data;
      if (!data) {
        res.status(502).json({ error: 'TTS model returned no audio data' });
        return;
      }
      res.json({ audioBase64: data, mimeType: 'audio/wav' });
    } catch (err) {
      const { status, message } = extractGeminiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  /* ==================== Pip Turn-Based Multimodal Chat + Tools ==================== */

  app.post('/api/pip/turn', async (req, res) => {
    try {
      const settings = loadSettings();
      const modeId = String(req.body?.modeId || settings.mode || 'teacher');
      const mode = getModeById(modeId) ?? listModes()[0];
      const message = String(req.body?.message ?? '').trim();
      const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : undefined;
      const privacyHidden = Boolean(req.body?.privacyHidden);
      const history = Array.isArray(req.body?.history)
        ? (req.body.history as Array<{ role: 'user' | 'pip'; text: string }>).slice(-14)
        : [];

      if (!message && !imageBase64) {
        res.status(400).json({ error: 'Message or image is required' });
        return;
      }

      const memory = loadMemory();
      const systemInstruction = buildSystemInstruction(mode, memory, settings.ui.language);
      const tools = getToolsForMode(mode.tools).map((t) => ({
        type: 'function' as const,
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      }));

      const contentBlocks: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; mime_type: string; data: string }
      > = [];

      if (imageBase64 && !privacyHidden) {
        const parsed = stripDataUrlPrefix(imageBase64);
        contentBlocks.push({ type: 'image', mime_type: parsed.mimeType, data: parsed.data });
      }
      if (privacyHidden) {
        contentBlocks.push({ type: 'text', text: '[System note: screen hidden by privacy rule]' });
      }
      if (message) {
        contentBlocks.push({ type: 'text', text: message });
      }

      const conversationSteps: Array<unknown> = history.map((h) =>
        h.role === 'user'
          ? { type: 'user_input', content: [{ type: 'text', text: h.text }] }
          : { type: 'model_output', content: [{ type: 'text', text: h.text }] }
      );
      conversationSteps.push({ type: 'user_input', content: contentBlocks });

      const toolActivities: ToolActivity[] = [];
      const clientActions: Array<unknown> = [];
      const citations: SourceCitation[] = [];

      let current = await ai.interactions.create({
        model: PRIMARY_MODEL,
        input: conversationSteps as never,
        system_instruction: systemInstruction,
        tools: tools.length > 0 ? (tools as never) : undefined,
        store: false,
      });

      const runningHistory: Array<unknown> = [...conversationSteps];

      // Up to 3 tool call rounds per turn
      for (let round = 0; round < 3; round++) {
        const steps = current.steps ?? [];
        const functionCalls = steps.filter(
          (step): step is { type: 'function_call'; id: string; name: string; arguments: Record<string, unknown> } =>
            (step as { type?: string }).type === 'function_call'
        );
        if (functionCalls.length === 0) break;

        runningHistory.push(...steps);
        const resultSteps: Array<{ type: 'function_result'; call_id: string; name: string; result: string }> = [];

        for (const call of functionCalls) {
          try {
            const toolRes = await executeServerTool(call.name, call.arguments ?? {}, {
              latestImage: privacyHidden ? undefined : imageBase64,
              privacyHidden,
              modeId: mode.id,
            });
            toolActivities.push({
              id: call.id,
              name: call.name,
              summary: toolRes.summary,
              durationMs: toolRes.durationMs,
              disagreement: toolRes.disagreement,
              helperUsed: toolRes.helperUsed,
              citations: toolRes.citations,
              status: 'done',
            });
            if (toolRes.citations) citations.push(...toolRes.citations);
            if (toolRes.clientAction) clientActions.push(toolRes.clientAction);
            resultSteps.push({
              type: 'function_result',
              call_id: call.id,
              name: call.name,
              result: JSON.stringify(toolRes.output),
            });
          } catch (err) {
            const errMsg = err instanceof Error ? err.message : String(err);
            toolActivities.push({
              id: call.id,
              name: call.name,
              summary: errMsg,
              status: 'error',
            });
            resultSteps.push({
              type: 'function_result',
              call_id: call.id,
              name: call.name,
              result: JSON.stringify({ error: errMsg }),
            });
          }
        }

        runningHistory.push(...resultSteps);
        current = await ai.interactions.create({
          model: PRIMARY_MODEL,
          input: runningHistory as never,
          system_instruction: systemInstruction,
          tools: tools.length > 0 ? (tools as never) : undefined,
          store: false,
        });
      }

      const reply = (current.output_text ?? '').trim() || 'Done.';
      res.json({
        reply,
        toolActivities,
        clientActions,
        citations,
      });
    } catch (err) {
      const { status, message } = extractGeminiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  /* ==================== End Session: Summary + Memory + SM-2 Cards ==================== */

  app.post('/api/session/summarize', async (req, res) => {
    try {
      const settings = loadSettings();
      const modeId = String(req.body?.modeId || settings.mode || 'teacher');
      const transcript = Array.isArray(req.body?.transcript)
        ? (req.body.transcript as Array<{ role: string; text: string }>)
            .filter((t) => (t.role === 'user' || t.role === 'pip') && t.text.trim())
            .map((t) => `${t.role === 'user' ? 'User' : 'Pip'}: ${t.text.trim()}`)
            .join('\n')
        : '';

      if (!transcript.trim()) {
        res.status(400).json({ error: 'Transcript is empty' });
        return;
      }

      const existingMemory = loadMemory();
      const interaction = await ai.interactions.create({
        model: PRIMARY_MODEL,
        input: `You are writing the end-of-session learning record for Rigel Learn Plus.
Write in the exact primary language of the conversation below.

Current memory.md:
${existingMemory || '(empty)'}

Session transcript:
${transcript}

Produce:
1. A short clear session title.
2. A concise markdown summary covering: Topic, Questions asked, What was learned, Mistakes/clarifications, Next steps.
3. Updated memory.md bullets (keep existing relevant facts + add durable new facts like topics/level; max 1800 characters; plain markdown bullets).
4. Between 3 and 6 flashcard Q/A items directly grounded in what was learned.`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              language: { type: 'string' },
              summaryMarkdown: { type: 'string' },
              updatedMemory: { type: 'string' },
              cards: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    question: { type: 'string' },
                    answer: { type: 'string' },
                    topic: { type: 'string' },
                  },
                  required: ['question', 'answer'],
                },
              },
            },
            required: ['title', 'language', 'summaryMarkdown', 'updatedMemory', 'cards'],
          },
        },
        store: false,
      });

      const parsed = JSON.parse(interaction.output_text ?? '{}') as {
        title?: string;
        language?: string;
        summaryMarkdown?: string;
        updatedMemory?: string;
        cards?: Array<{ question: string; answer: string; topic?: string }>;
      };

      const savedSummary = settings.learning.summaries
        ? saveSessionSummary({
            title: parsed.title || 'Learning Session',
            mode: modeId,
            language: parsed.language || settings.ui.language,
            markdown: parsed.summaryMarkdown || transcript,
          })
        : null;

      let nextMemory = existingMemory;
      if (settings.learning.memory && typeof parsed.updatedMemory === 'string' && parsed.updatedMemory.trim()) {
        nextMemory = saveMemory(parsed.updatedMemory);
      }

      const addedCards = [];
      if (settings.learning.cards && Array.isArray(parsed.cards)) {
        for (const c of parsed.cards.slice(0, 8)) {
          if (c.question?.trim() && c.answer?.trim()) {
            addedCards.push(
              addCard({
                question: c.question,
                answer: c.answer,
                topic: c.topic,
                sourceSession: savedSummary?.id,
              })
            );
          }
        }
      }

      res.json({
        summary: savedSummary,
        memory: nextMemory,
        addedCards,
        cards: loadCards(),
        dueCards: getDueCards(),
        sessions: listSessionSummaries(),
      });
    } catch (err) {
      const { status, message } = extractGeminiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/tools', (_req, res) => {
    res.json({ tools: PIP_TOOL_DEFINITIONS });
  });

  /* ==================== Vite Middleware / Static Dist ==================== */

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  /* ==================== Real-Time Gemini Live WebSocket Bridge (/live) ==================== */

  const wss = new WebSocketServer({ server: httpServer, path: '/live' });

  wss.on('connection', (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let currentModeId = loadSettings().mode || 'teacher';
    let latestImage: string | undefined;
    let privacyHidden = false;
    let closed = false;

    const sendClient = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const connectLive = async (modeId: string, voiceName?: string) => {
      if (!isServerAiConfigured()) {
        sendClient({
          type: 'error',
          message: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
        });
        return;
      }
      const settings = loadSettings();
      const mode = getModeById(modeId) ?? listModes()[0];
      currentModeId = mode.id;
      const memory = loadMemory();
      const systemInstruction = buildSystemInstruction(mode, memory, settings.ui.language);
      const chosenVoice = voiceName && voiceName !== 'default' ? voiceName : settings.voice.voice || 'Zephyr';
      const fnDecls = toLiveFunctionDeclarations(mode.tools);

      try {
        liveSession = await liveAi.live.connect({
          model: LIVE_MODEL,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: chosenVoice } },
            },
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.LOW,
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: fnDecls.length > 0 ? [{ functionDeclarations: fnDecls }] : undefined,
            systemInstruction,
          },
          callbacks: {
            onmessage: async (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.interrupted) {
                sendClient({ type: 'interrupted' });
              }
              if (content?.inputTranscription?.text) {
                sendClient({ type: 'input_transcript', text: content.inputTranscription.text });
              }
              if (content?.outputTranscription?.text) {
                sendClient({ type: 'output_transcript', text: content.outputTranscription.text });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendClient({ type: 'audio', data: part.inlineData.data });
                }
              }
              if (content?.interactionStatus === InteractionStatus.IN_PROGRESS) {
                sendClient({ type: 'state', state: 'thinking' });
              } else if (content?.interactionStatus === InteractionStatus.IDLE) {
                sendClient({ type: 'state', state: 'listening' });
              }

              for (const call of message.toolCall?.functionCalls ?? []) {
                if (!call.id || !call.name) continue;
                sendClient({
                  type: 'tool_start',
                  id: call.id,
                  name: call.name,
                });
                try {
                  const toolRes = await executeServerTool(call.name, (call.args ?? {}) as Record<string, unknown>, {
                    latestImage: privacyHidden ? undefined : latestImage,
                    privacyHidden,
                    modeId: currentModeId,
                  });
                  sendClient({
                    type: 'tool_done',
                    id: call.id,
                    name: call.name,
                    summary: toolRes.summary,
                    durationMs: toolRes.durationMs,
                    disagreement: toolRes.disagreement,
                    helperUsed: toolRes.helperUsed,
                    citations: toolRes.citations,
                    clientAction: toolRes.clientAction,
                  });

                  // Update Live API context immediately if mode switched!
                  if (toolRes.clientAction?.type === 'switch_mode') {
                    const nextMode = getModeById(toolRes.clientAction.modeId);
                    if (nextMode && liveSession) {
                      currentModeId = nextMode.id;
                      const updatedDecls = toLiveFunctionDeclarations(nextMode.tools);
                      liveSession.sendContextUpdate({
                        systemInstruction: buildSystemInstruction(nextMode, loadMemory(), loadSettings().ui.language),
                        tools: { tools: updatedDecls.length > 0 ? [{ functionDeclarations: updatedDecls }] : [] },
                      });
                    }
                  }

                  liveSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: { result: toolRes.output },
                      },
                    ],
                  });
                } catch (err) {
                  const errMsg = err instanceof Error ? err.message : String(err);
                  sendClient({
                    type: 'tool_error',
                    id: call.id,
                    name: call.name,
                    summary: errMsg,
                  });
                  liveSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: { error: errMsg },
                      },
                    ],
                  });
                }
              }
            },
            onerror: (err: unknown) => {
              const info = extractGeminiErrorMessage(err);
              sendClient({ type: 'error', message: info.message });
            },
            onclose: () => {
              if (!closed) {
                sendClient({ type: 'closed' });
              }
            },
          },
        });
        sendClient({ type: 'ready', modeId: currentModeId, model: LIVE_MODEL });
      } catch (err) {
        const info = extractGeminiErrorMessage(err);
        sendClient({ type: 'error', message: info.message });
      }
    };

    clientWs.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type: string;
          modeId?: string;
          voice?: string;
          audio?: string;
          image?: string;
          text?: string;
          hidden?: boolean;
        };

        if (msg.type === 'start') {
          void connectLive(msg.modeId || currentModeId, msg.voice);
        } else if (msg.type === 'audio' && msg.audio && liveSession) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'image' && msg.image) {
          latestImage = msg.image;
          if (!privacyHidden && liveSession) {
            const parsed = stripDataUrlPrefix(msg.image);
            liveSession.sendRealtimeInput({
              video: { data: parsed.data, mimeType: parsed.mimeType },
            });
          }
        } else if (msg.type === 'text' && msg.text && liveSession) {
          liveSession.sendRealtimeInput({ text: msg.text });
        } else if (msg.type === 'privacy') {
          privacyHidden = Boolean(msg.hidden);
          if (privacyHidden) {
            latestImage = undefined;
            liveSession?.sendRealtimeInput({ text: '[System note: screen hidden by privacy rule]' });
          }
        } else if (msg.type === 'switch_mode' && msg.modeId && liveSession) {
          const nextMode = getModeById(msg.modeId);
          if (nextMode) {
            currentModeId = nextMode.id;
            const updatedDecls = toLiveFunctionDeclarations(nextMode.tools);
            liveSession.sendContextUpdate({
              systemInstruction: buildSystemInstruction(nextMode, loadMemory(), loadSettings().ui.language),
              tools: { tools: updatedDecls.length > 0 ? [{ functionDeclarations: updatedDecls }] : [] },
            });
            sendClient({ type: 'mode_updated', modeId: nextMode.id });
          }
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    clientWs.on('close', () => {
      closed = true;
      try {
        liveSession?.close();
      } catch {
        // Already closed
      }
      liveSession = null;
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Rigel Learn Plus server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
