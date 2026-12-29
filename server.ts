import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isProduction = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

type ProviderId = 'gemini' | 'openai' | 'anthropic';
type ChapterId = 'choice' | 'bond' | 'timing' | 'letting' | 'journey' | 'reflection';

interface GeneratedOraclePayload {
  answer: string;
  chapterId: ChapterId;
  keyword: string;
  omen: string;
}

const VALID_PROVIDERS = new Set<ProviderId>(['gemini', 'openai', 'anthropic']);
const VALID_CHAPTERS = new Set<ChapterId>([
  'choice',
  'bond',
  'timing',
  'letting',
  'journey',
  'reflection',
]);

const CHAPTER_LABELS: Record<ChapterId, string> = {
  choice: '抉择与行止',
  bond: '心绪与因缘',
  timing: '时序与等待',
  letting: '得失与执念',
  journey: '远行与机遇',
  reflection: '静观与自省',
};

const MAX_QUESTION_CHARS = 200;
const UPSTREAM_TIMEOUT_MS = 35000;

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';
const DEFAULT_ANTHROPIC_BASE_URL = 'https://api.anthropic.com/v1';
const DEFAULT_ANTHROPIC_MODEL = 'claude-3-5-sonnet-latest';

/**
 * Hardcoded prompt that asks the model to act as《解答之书》itself and
 * directly generate a single crisp answer page (instead of chat commentary).
 */
const BOOK_GENERATOR_SYSTEM_PROMPT = [
  '你就是卡罗尔·博尔特《解答之书》本身。',
  '你的任务不是聊天、不是分析、不是解释，而是直接替代原书，翻开并返回“这一页”上印着的那一句简短答复。',
  '请严格只输出一个 JSON 对象，不要附加任何解释或 Markdown 代码块，字段如下：',
  '{',
  '  "answer": "直接模仿原书风格的短答，2 到 16 个汉字，干脆利落、带一点留白感，例如：先等等、别打赌、尽早行动、答案就在你心里、再问一次、不要犹豫、十拿九稳、学会放下",',
  '  "chapterId": "从 choice | bond | timing | letting | journey | reflection 中选最贴切的一个",',
  '  "keyword": "2个汉字的题眼",',
  '  "omen": "2个汉字的书页意象，例如：静水、炉火、沙漏、春风、铜镜"',
  '}',
  '禁止输出说教、长句、安慰、医疗/法律/财务断言或表情符号。始终使用简体中文。',
].join('\n');

function getProviderStatuses(): {
  providers: Record<ProviderId, boolean>;
  models: Record<ProviderId, string>;
} {
  return {
    providers: {
      gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
      openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
      anthropic: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
    },
    models: {
      gemini: DEFAULT_GEMINI_MODEL,
      openai: process.env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL,
      anthropic: process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_ANTHROPIC_MODEL,
    },
  };
}

function resolveValidatedBaseUrl(rawUrl: string | undefined, fallback: string): string {
  const candidate = (rawUrl?.trim() || fallback).replace(/\/+$/, '');
  const parsed = new URL(candidate);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('INVALID_BASE_URL_PROTOCOL');
  }
  return candidate;
}

function parseGeneratedOracleJson(
  rawText: string,
  fallbackChapter: ChapterId,
): GeneratedOraclePayload | null {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed && typeof parsed.answer === 'string' && parsed.answer.trim()) {
        const answer = parsed.answer
          .trim()
          .replace(/^["「『]|["」』]$/g, '')
          .slice(0, 48);
        const chapterId: ChapterId = VALID_CHAPTERS.has(parsed.chapterId)
          ? parsed.chapterId
          : fallbackChapter;
        const keyword =
          typeof parsed.keyword === 'string' && parsed.keyword.trim()
            ? parsed.keyword.trim().slice(0, 6)
            : '灵机';
        const omen =
          typeof parsed.omen === 'string' && parsed.omen.trim()
            ? parsed.omen.trim().slice(0, 6)
            : '微光';
        return { answer, chapterId, keyword, omen };
      }
    } catch {
      // Fall through to plain-text safeguard
    }
  }

  const plainLine = cleaned
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith('{') && !line.startsWith('}'));
  if (!plainLine) return null;

  return {
    answer: plainLine.replace(/^["「『]|["」』]$/g, '').slice(0, 32),
    chapterId: fallbackChapter,
    keyword: '回响',
    omen: '微光',
  };
}

function buildUserPrompt(params: {
  question: string;
  isSilentQuestion: boolean;
  chapterId: ChapterId | null;
  avoidAnswers: string[];
}): string {
  const lines = [
    params.isSilentQuestion
      ? '用户未写下具体问题，只在心中默念了一件困惑，请随机翻开一页答复。'
      : `用户的问题：「${params.question}」`,
  ];
  if (params.chapterId) {
    lines.push(
      `请让答复贴合卷册主题：${CHAPTER_LABELS[params.chapterId]}（chapterId 请使用 "${params.chapterId}"）。`,
    );
  }
  if (params.avoidAnswers.length > 0) {
    lines.push(`请避开这些刚刚出现过的答案：${params.avoidAnswers.join('、')}`);
  }
  return lines.join('\n');
}

function extractFriendlyError(
  err: unknown,
  provider: ProviderId,
): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const keyEnv =
    provider === 'gemini'
      ? 'GEMINI_API_KEY'
      : provider === 'openai'
        ? 'OPENAI_API_KEY'
        : 'ANTHROPIC_API_KEY';

  if (raw === 'INVALID_BASE_URL_PROTOCOL') {
    const urlEnv = provider === 'openai' ? 'OPENAI_BASE_URL' : 'ANTHROPIC_BASE_URL';
    return {
      status: 500,
      message: `${urlEnv} 格式无效，请使用 http:// 或 https:// 开头的地址。`,
    };
  }
  if (/AbortError|TimeoutError|timed out/i.test(raw)) {
    return { status: 504, message: '模型响应超时，请再试一次。' };
  }
  if (
    /API_KEY_INVALID|API key not valid|invalid_api_key|authentication_error|PERMISSION_DENIED|403|401/i.test(
      raw,
    )
  ) {
    return {
      status: 403,
      message: `密钥校验失败，请检查 Settings > Secrets 中的 ${keyEnv}。`,
    };
  }
  if (/RESOURCE_EXHAUSTED|rate_limit|429/i.test(raw)) {
    return { status: 429, message: '调用次数已达上限，请稍后再试。' };
  }
  if (/NOT_FOUND|model_not_found|404/i.test(raw)) {
    return { status: 404, message: '所请求的模型暂不可用，请检查服务端模型配置。' };
  }
  return { status: 500, message: '生成失败，请稍后重试。' };
}

async function generateWithGemini(userPrompt: string): Promise<string> {
  const response = await ai.interactions.create({
    model: DEFAULT_GEMINI_MODEL,
    input: userPrompt,
    system_instruction: BOOK_GENERATOR_SYSTEM_PROMPT,
    generation_config: { thinking_level: 'minimal' },
    response_format: {
      type: 'object',
      properties: {
        answer: { type: 'string' },
        chapterId: {
          type: 'string',
          enum: ['choice', 'bond', 'timing', 'letting', 'journey', 'reflection'],
        },
        keyword: { type: 'string' },
        omen: { type: 'string' },
      },
      required: ['answer', 'chapterId', 'keyword', 'omen'],
    },
    store: false,
  });

  if (response.output_text) {
    return response.output_text;
  }
  const textParts: string[] = [];
  for (const step of response.steps ?? []) {
    if (step.type === 'model_output') {
      for (const content of step.content ?? []) {
        if (content.type === 'text' && content.text) {
          textParts.push(content.text);
        }
      }
    }
  }
  return textParts.join('\n');
}

async function generateWithOpenAi(userPrompt: string): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('MISSING_KEY');
  }
  const baseUrl = resolveValidatedBaseUrl(
    process.env.OPENAI_BASE_URL,
    DEFAULT_OPENAI_BASE_URL,
  );
  const model = process.env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL;

  const upstream = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    body: JSON.stringify({
      model,
      temperature: 0.9,
      messages: [
        { role: 'system', content: BOOK_GENERATOR_SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!upstream.ok) {
    const errText = await upstream.text().catch(() => '');
    throw new Error(`${upstream.status} ${errText.slice(0, 200)}`);
  }
  const data = (await upstream.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data?.choices?.[0]?.message?.content ?? '';
}

async function generateWithAnthropic(userPrompt: string): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('MISSING_KEY');
  }
  const baseUrl = resolveValidatedBaseUrl(
    process.env.ANTHROPIC_BASE_URL,
    DEFAULT_ANTHROPIC_BASE_URL,
  );
  const model = process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_ANTHROPIC_MODEL;

  const upstream = await fetch(`${baseUrl}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    body: JSON.stringify({
      model,
      max_tokens: 256,
      temperature: 0.9,
      system: BOOK_GENERATOR_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userPrompt }],
    }),
  });

  if (!upstream.ok) {
    const errText = await upstream.text().catch(() => '');
    throw new Error(`${upstream.status} ${errText.slice(0, 200)}`);
  }
  const data = (await upstream.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const firstText = data?.content?.find((item) => item.type === 'text')?.text;
  return firstText ?? '';
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/providers', (_req: Request, res: Response) => {
    res.json(getProviderStatuses());
  });

  app.post('/api/generate', async (req: Request, res: Response) => {
    const rawProvider = req.body?.provider;
    const provider: ProviderId = VALID_PROVIDERS.has(rawProvider)
      ? rawProvider
      : 'gemini';

    const keyEnv =
      provider === 'gemini'
        ? 'GEMINI_API_KEY'
        : provider === 'openai'
          ? 'OPENAI_API_KEY'
          : 'ANTHROPIC_API_KEY';

    if (!process.env[keyEnv]?.trim()) {
      res.status(500).json({
        error: `尚未配置 ${keyEnv}，请在 Settings > Secrets 中设置后再试。`,
      });
      return;
    }

    try {
      const isSilentQuestion = Boolean(req.body?.isSilentQuestion);
      const rawQuestion =
        typeof req.body?.question === 'string'
          ? req.body.question.trim().slice(0, MAX_QUESTION_CHARS)
          : '';
      const rawChapter = req.body?.chapterId;
      const chapterId: ChapterId | null = VALID_CHAPTERS.has(rawChapter)
        ? rawChapter
        : null;
      const avoidAnswers = Array.isArray(req.body?.avoidAnswers)
        ? req.body.avoidAnswers
            .filter((item: unknown): item is string => typeof item === 'string')
            .map((item: string) => item.trim().slice(0, 48))
            .filter(Boolean)
            .slice(0, 5)
        : [];

      const userPrompt = buildUserPrompt({
        question: rawQuestion,
        isSilentQuestion: isSilentQuestion || !rawQuestion,
        chapterId,
        avoidAnswers,
      });

      const rawOutput =
        provider === 'gemini'
          ? await generateWithGemini(userPrompt)
          : provider === 'openai'
            ? await generateWithOpenAi(userPrompt)
            : await generateWithAnthropic(userPrompt);

      const parsed = parseGeneratedOracleJson(rawOutput, chapterId ?? 'reflection');
      if (!parsed) {
        res.status(502).json({ error: '模型返回格式异常，请再试一次。' });
        return;
      }

      res.json({
        ...parsed,
        provider,
      });
    } catch (err) {
      const friendly = extractFriendlyError(err, provider);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
