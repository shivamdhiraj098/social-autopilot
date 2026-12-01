import { GoogleGenAI, Type } from '@google/genai';
import { getPillarForDate } from './calendar.js';
import type { ContentPillar, GeneratedContent, PersonaProfile, TrendItem } from './types.js';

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

export function formatLinkedInPost(text: string): string {
  let out = text.replace(/\r\n/g, '\n').trim();
  // Ensure arrow bullets always start on their own line even if a lightweight model omits newlines
  out = out.replace(/([^\n])\s*(→\s+)/g, '$1\n$2');
  // Strip any accidental trailing engagement-bait question line (preserving trailing hashtag-only line if present)
  const lines = out.split('\n');
  let hashtagTail: string[] = [];
  while (lines.length > 0 && /^(?:#[A-Za-z0-9_]+\s*)+$/.test(lines[lines.length - 1].trim())) {
    hashtagTail.unshift(lines.pop()!.trim());
  }
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
    lines.pop();
  }
  while (lines.length > 1 && lines[lines.length - 1].trim().endsWith('?')) {
    lines.pop();
    while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
      lines.pop();
    }
  }
  out = hashtagTail.length > 0 ? `${lines.join('\n')}\n\n${hashtagTail.join('\n')}` : lines.join('\n');
  // Collapse 3+ blank lines down to clean double-newline spacing
  out = out.replace(/\n{3,}/g, '\n\n').trim();
  return out;
}

export function enforceXLength(text: string, maxChars = 280): string {
  const cleaned = text.replace(/\r\n/g, '\n').trim();
  if (cleaned.length <= maxChars) return cleaned;

  const withoutTrailingTags = cleaned.replace(/(?:\s+#[A-Za-z0-9_]+)+\s*$/, '').trim();
  if (withoutTrailingTags.length > 0 && withoutTrailingTags.length <= maxChars) {
    return withoutTrailingTags;
  }

  const slice = cleaned.slice(0, maxChars - 1);
  const lastSentence = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('? '));
  if (lastSentence > maxChars * 0.65) {
    return slice.slice(0, lastSentence + 1).trim();
  }
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace > maxChars * 0.6 ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[\s,;:-]+$/, '')}…`;
}

export function buildGenerationPrompt(
  persona: PersonaProfile,
  trends: TrendItem[],
  pillar: ContentPillar = getPillarForDate()
): string {
  const { config, body } = persona;
  const candidateBlock = trends
    .map((t, i) => {
      const details = t.articleText
        ? `\nArticle Details:\n${t.articleText}`
        : `\nSummary: ${t.summary}`;
      return `[${i + 1}] Source: ${t.source}\nTitle: ${t.title}${details}\nURL: ${t.url}`;
    })
    .join('\n\n---\n\n');

  return `You are writing a high-value, super easy-to-read LinkedIn post for ${config.name}.

=== GOAL OF THIS LINKEDIN PAGE ===
People follow ${config.name} for ONE clear reason:
To stay 100% updated on social media, Instagram Reels/Shorts formats, organic follower growth, online positioning, brand campaigns, and practical video/content ideas they can actually use for their own business or client pages.

=== TODAY'S CONTENT PILLAR (${pillar.dayName.toUpperCase()}) ===
Pillar: ${pillar.label}
Goal: ${pillar.goal}

${pillar.promptBlueprint}

=== PERSONA & VOICE ===
Region: ${config.geo}
Core Niche: ${config.niche}

${body}

=== MANDATORY HOOK & SELECTION RULES ===
1. START WITH A SCROLL-STOPPING HOOK — AND NAME THE BRAND/ENTITY IN LINE 1 (EVERY DAY):
   - Your very first line MUST grab attention immediately so readers click "...see more" on LinkedIn.
   - CRITICAL RULE (APPLIES TO EVERY SINGLE DAY): Whenever your post is about a specific brand, company, corporation, creator, channel, or platform (e.g., Chime, Snitch, Zomato, @nothing, Instagram, YouTube), you MUST include its exact name in the VERY FIRST LINE of the post.
   - NEVER hide the name behind vague teasers like "This brand...", "A fast-rising fintech...", "This creator...", "A health brand...", or "This company..." in Line 1.
   - Good Line-1 hook examples (notice the exact name is ALWAYS in Line 1):
     • "Chime ditched outside agencies and brought its entire social team in-house. Here is why it worked:"
     • "@nothing beat Apple and Samsung in organic engagement using just a phone camera."
     • "Snitch skipped loud logos on India's Got Latent — and still won the whole show."
     • "Instagram Trial Reels lets you test wild video ideas without risking your main grid."
   - NEVER open with boring, flat throat-clearing like "Social media is changing..." or "Most companies waste months...".
2. PRIORITIZE NEWER & FAST-RISING PLAYERS:
   - Whenever you choose between candidates, ALWAYS prefer newer, challenger, or fast-rising brands, D2C pages, and breakout creators who grew fast in a short time over giant decades-old legacy companies (unless today is Monday's Big Brand Campaign and a huge campaign is clearly the freshest story).

=== STRICT SIMPLE ENGLISH RULES (MUST FOLLOW) ===
1. Write in VERY SIMPLE, everyday English (6th–8th grade reading level). Anyone should read and understand the whole post in 20 seconds on a phone.
2. Use short, common words. Short sentences (mostly 6–14 words). One clear idea per line.
3. BANNED JARGON & AI WORDS — NEVER use words like: "regulatory transparency", "experiential touchpoints", "synthetic fatigue", "health halo", "leverage", "paradigm", "ecosystem", "synergy", "elevate", "delve", "landscape", "game-changer", "unlock", "revolutionize", "resonate deeply", "holistic", "cutting-edge", "robust", "utilize", "amplify", "testament", "pivoting hard".
   - Instead of "leverage", write "use".
   - Instead of "experiential touchpoints", write "real-life events".
   - Instead of "audience retention mechanics", write "why people keep watching".
   - Instead of "online positioning dynamics", write "how a page stands out".
4. Zero fake facts: only use real details from the provided candidates/notes below. Never make up follower counts, percentages, or revenue numbers.
5. Make it genuinely useful for social media managers, creators, and business owners — give concrete hooks, examples, or steps they can actually copy.
6. NO CLOSING QUESTIONS: NEVER end the post with a question (no "What do you think?", "Have you tried...?", "What is your take?"). Just end cleanly on your final statement or takeaway and stop.
7. Keep LinkedIn post under ${config.linkedinMaxChars} characters (sweet spot: 650–1,050 chars), max ${config.maxHashtags} simple hashtags (or 0 if cleaner), 0–2 emojis max.
8. Also return a short X post under ${config.xMaxChars} characters in the same simple English (no closing question either).

=== FRESH SOURCES FOR TODAY'S PILLAR ===
${candidateBlock}

=== OUTPUT ===
Pick the SINGLE best candidate (index 1..${trends.length}) that fits today's pillar ("${pillar.label}") and write the post following today's blueprint and the Simple English rules strictly.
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
  pillar: ContentPillar = getPillarForDate(),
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

  const candidates = trends.slice(0, 20);
  const prompt = buildGenerationPrompt(persona, candidates, pillar);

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
            temperature: 0.75,
            abortSignal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                selectedTrendIndex: {
                  type: Type.INTEGER,
                  description: `1-based index of the chosen candidate between 1 and ${candidates.length}.`,
                },
                angle: {
                  type: Type.STRING,
                  description: 'One simple sentence explaining the angle for today.',
                },
                linkedinPost: {
                  type: Type.STRING,
                  description: `Ready-to-publish LinkedIn post in very simple English. If the post mentions any company, brand, creator, or platform, its exact name MUST appear in the very first line (never use vague teasers like "This brand"). NEVER end with a question — just end cleanly on the final statement. MUST include blank lines (\\n\\n) between short 1–2 line paragraphs and a newline (\\n) before every → bullet. Max ${persona.config.linkedinMaxChars} characters.`,
                },
                xPost: {
                  type: Type.STRING,
                  description: `Ready-to-publish X post in very simple English, strictly <= ${persona.config.xMaxChars} characters.`,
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

        const linkedinPost = formatLinkedInPost(parsed.linkedinPost || '');
        const xPost = enforceXLength(parsed.xPost || '', persona.config.xMaxChars);

        if (!linkedinPost || !xPost) {
          throw new Error(`Model ${model} returned empty post content.`);
        }

        return {
          pillarId: pillar.id,
          pillarLabel: pillar.label,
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
