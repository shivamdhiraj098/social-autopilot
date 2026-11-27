import { GoogleGenAI, Type } from '@google/genai';
import type { GeneratedContent, PersonaProfile, TrendItem } from './types.js';

export const FALLBACK_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.1-flash-lite',
];

const MODEL_TIMEOUT_MS = 25_000;
const RETRYABLE_ERROR_RE =
  /\b(429|500|502|503|504)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|ETIMEDOUT|ECONNRESET|fetch failed|TimeoutError|aborted/i;
const MAX_ROUNDS = 2;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

export function enforceXLength(text: string, maxChars = 280): string {
  const cleaned = text.replace(/\r\n/g, '\n').trim();
  if (cleaned.length <= maxChars) return cleaned;

  // First try dropping trailing hashtags if that brings it under the limit
  const withoutTrailingTags = cleaned.replace(/(?:\s+#[A-Za-z0-9_]+)+\s*$/, '').trim();
  if (withoutTrailingTags.length > 0 && withoutTrailingTags.length <= maxChars) {
    return withoutTrailingTags;
  }

  // Otherwise trim cleanly at the last sentence or word boundary
  const slice = cleaned.slice(0, maxChars - 1);
  const lastSentence = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('? '));
  if (lastSentence > maxChars * 0.65) {
    return slice.slice(0, lastSentence + 1).trim();
  }
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace > maxChars * 0.6 ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[\s,;:-]+$/, '')}…`;
}

export function buildGenerationPrompt(persona: PersonaProfile, trends: TrendItem[]): string {
  const { config, body } = persona;
  const candidateBlock = trends
    .map(
      (t, i) =>
        `[${i + 1}] Source: ${t.source}\nTitle: ${t.title}\nSummary: ${t.summary}\nURL: ${t.url}`
    )
    .join('\n\n');

  return `You are ghostwriting authentic, high-signal short social media content for ${config.name}.

=== PERSONA, THINKING & RULES ===
Primary Region: ${config.geo}
Core Niche: ${config.niche}

${body}

=== LIVE TRENDS AVAILABLE TODAY ===
${candidateBlock}

=== YOUR TASK ===
1. Pick the SINGLE best trend (by index 1..${trends.length}) that strongly fits the persona's niche (${config.niche}), region (${config.geo}), and "This Week's Focus". Prefer standout brand marketing campaigns, D2C/product launches, social media strategies, AI marketing tools, or practical Gen AI breakthroughs over generic politics/sports/celebrity gossip.
2. Formulate a sharp, original angle reflecting how ${config.name} thinks.
3. Write two platform-native short marketing posts based ONLY on the facts in the chosen trend (never fabricate statistics or claims):
   - **LinkedIn post**:
     - Strong 1-line hook that earns the click/read.
     - Short, mobile-friendly 1–2 line paragraphs.
     - Specific takeaway marketers/founders/creators can actually apply.
     - Natural closing question or takeaway.
     - Maximum ${config.linkedinMaxChars} characters.
     - At most ${config.maxHashtags} relevant hashtags at the very end (or 0 if cleaner).
   - **X (Twitter) post**:
     - Razor-sharp standalone insight on the same trend.
     - STRICTLY under ${config.xMaxChars} characters (aim for 190–255 characters so it reads effortlessly).
     - At most 1–2 hashtags (or 0 if cleaner).
4. Strictly follow every rule in the "Never Do" section. Avoid robotic AI clichés.

Return ONLY valid JSON matching the requested schema.`;
}

interface RawGeminiOutput {
  selectedTrendIndex: number;
  angle: string;
  linkedinPost: string;
  xPost: string;
}

function sanitizeErrorMessage(err: unknown, secret?: string): string {
  let msg = err instanceof Error ? err.message : String(err);
  if (secret && secret.length >= 6) {
    msg = msg.split(secret).join('[REDACTED]');
  }
  return msg.slice(0, 400);
}

export async function generateSocialContent(
  persona: PersonaProfile,
  trends: TrendItem[],
  apiKey = process.env.GEMINI_API_KEY
): Promise<GeneratedContent> {
  const trimmedKey = apiKey?.trim();
  if (!trimmedKey) {
    throw new Error(
      'Missing GEMINI_API_KEY. Get a free API key at https://aistudio.google.com/apikey and add it to social-autopilot/.env (or GitHub Secrets).'
    );
  }

  if (trends.length === 0) {
    throw new Error('No fresh trends available to generate content from.');
  }

  const candidates = trends.slice(0, 28);
  const prompt = buildGenerationPrompt(persona, candidates);

  const preferred = process.env.GEMINI_MODEL?.trim();
  const modelsToTry = Array.from(
    new Set([preferred, ...FALLBACK_MODELS].filter((m): m is string => Boolean(m)))
  );

  const ai = new GoogleGenAI({
    apiKey: trimmedKey,
    httpOptions: { timeout: MODEL_TIMEOUT_MS },
  });
  let lastErrorMsg = 'Unknown error';

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    let sawRetryable = false;

    for (const model of modelsToTry) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            temperature: 0.8,
            abortSignal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                selectedTrendIndex: {
                  type: Type.INTEGER,
                  description: `1-based index of the chosen trend between 1 and ${candidates.length}.`,
                },
                angle: {
                  type: Type.STRING,
                  description: 'One-sentence explanation of the unique angle chosen for this persona.',
                },
                linkedinPost: {
                  type: Type.STRING,
                  description: `Ready-to-publish LinkedIn post, max ${persona.config.linkedinMaxChars} characters.`,
                },
                xPost: {
                  type: Type.STRING,
                  description: `Ready-to-publish X/Twitter post, strictly <= ${persona.config.xMaxChars} characters.`,
                },
              },
              required: ['selectedTrendIndex', 'angle', 'linkedinPost', 'xPost'],
            },
          },
        });

        const rawText = response.text ? stripJsonCodeFences(response.text) : '';
        if (!rawText) {
          throw new Error(`Empty response from ${model}`);
        }

        const parsed = JSON.parse(rawText) as RawGeminiOutput;
        const idx = Math.max(
          0,
          Math.min(candidates.length - 1, (Number(parsed.selectedTrendIndex) || 1) - 1)
        );
        const chosen = candidates[idx];

        const linkedinPost = (parsed.linkedinPost || '').replace(/\r\n/g, '\n').trim();
        const xPost = enforceXLength(parsed.xPost || '', persona.config.xMaxChars);

        if (!linkedinPost || !xPost) {
          throw new Error(`Model ${model} returned empty post content.`);
        }

        return {
          selectedTrendTitle: chosen.title,
          selectedTrendUrl: chosen.url,
          selectedTrendSource: chosen.source,
          angle: (parsed.angle || '').trim(),
          linkedinPost,
          xPost,
          modelUsed: model,
        };
      } catch (err) {
        lastErrorMsg = sanitizeErrorMessage(err, trimmedKey);
        if (RETRYABLE_ERROR_RE.test(lastErrorMsg)) {
          sawRetryable = true;
        }
        console.warn(
          `[Gemini] Round ${round}/${MAX_ROUNDS} model "${model}" failed (${lastErrorMsg}). Failing over immediately...`
        );
      }
    }

    if (!sawRetryable || round === MAX_ROUNDS) break;
    console.warn(`[Gemini] All models busy in round ${round}; retrying after 3s backoff...`);
    await sleep(3000);
  }

  throw new Error(`All Gemini models failed. Last error: ${lastErrorMsg}`);
}
