# Social Autopilot — \$0/Month Autonomous LinkedIn Content Engine

> **Looking for Social Autopilot?** Jump straight into [`social-autopilot/`](./social-autopilot) and its [setup guide](./social-autopilot/README.md).

An automated, zero-hosting-cost personal-brand marketing workflow powered by **Google Gemini Free Tier**, **public trend feeds**, **GitHub Actions**, and **Make.com**.

## How It Works
1. **Persona Brain ([`social-autopilot/persona.md`](./social-autopilot/persona.md)):** Define who you are, how you think, your writing style, and your weekly focus.
2. **Free Live Trend Discovery:** Pulls ~60 fresh stories daily with zero scraping/search API keys from Google Trends India, Google News RSS, Social Samosa, Inc42, Product Hunt, Marketing Dive, TechCrunch AI, and Hacker News.
3. **30-Day Deduplication ([`social-autopilot/data/history.json`](./social-autopilot/data/history.json)):** Never repeats a previously published topic.
4. **AI Content Generation:** Google Gemini (`@google/genai`) picks the best-fit trend for your persona and writes a platform-native LinkedIn post in a single structured JSON call with automatic model failover.
5. **Auto-Publishing & Cloud Scheduling:** Make.com triggers the GitHub Actions workflow daily at **9:30 AM IST** and publishes the generated post directly to LinkedIn, then commits the updated history back to the repo.

---

# JIMMY — AI Personal Fitness Companion

Mobile-first React Native + Expo + TypeScript MVP built with a clean **Warm Light (`#F6F6F8`), Deep Charcoal (`#14151A`), and Vibrant Tangerine (`#FF6A00`)** design system.

## Quick Start

```bash
npm install
npx expo start          # Mobile (Expo Go / iOS / Android)
npx expo start --web    # Browser preview
```

## Current Mode (Local Demo Database)
- All user profiles, 7-day workout & nutrition plans, set-level exercise logs, exercise substitutions, camera meal evidence, difficulty feedback, physical measurements, and weekly adaptations persist locally on-device via `AsyncStorage` (`src/services/repository.ts`).
- Clearly labeled **"Explore with Demo Profile"** option on Auth lets you preview immediately, or walk through the full one-question-at-a-time conversational onboarding.

## Plugging In Supabase Later
1. Copy `.env.example` to `.env` and add your `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
2. Run `supabase/migrations/001_initial_schema.sql` in your Supabase SQL Editor — it creates all 17 tables (including `trainer_client_relationships`), Row Level Security policies, and private `meal-photos` / `progress-photos` storage buckets.
3. `src/services/supabase.ts` and `src/services/repository.ts` will automatically activate cloud sync and Storage uploads.

## Plugging In an AI API (Gemini / OpenAI) Later
- **Never** add AI API keys to frontend `EXPO_PUBLIC_*` variables.
- Deploy the server-side Edge Functions in `supabase/functions/generate-plan` and `supabase/functions/weekly-analysis`, set `GEMINI_API_KEY` or `OPENAI_API_KEY` via `supabase secrets set`, and invoke them from `src/services/planGenerator.ts` / `src/services/adaptationEngine.ts`.
- All AI responses pass through JIMMY's deterministic safety guardrails before reaching the user.
