# Social Autopilot — \$0/Month Autonomous LinkedIn Content Engine

> **Setup & configuration:** Jump straight into [`social-autopilot/`](./social-autopilot) and its [setup guide](./social-autopilot/README.md).

An automated, zero-hosting-cost personal-brand marketing workflow powered by **Google Gemini Free Tier**, **public trend feeds**, **GitHub Actions**, and **Make.com**.

## How It Works
1. **Persona Brain ([`social-autopilot/persona.md`](./social-autopilot/persona.md)):** Define who you are, how you think, your writing style, and your weekly focus.
2. **Free Live Trend Discovery:** Pulls ~60 fresh stories daily with zero scraping/search API keys from Google Trends India, Google News RSS, Social Samosa, Inc42, Product Hunt, Marketing Dive, TechCrunch AI, and Hacker News.
3. **30-Day Deduplication ([`social-autopilot/data/history.json`](./social-autopilot/data/history.json)):** Never repeats a previously published topic.
4. **AI Content Generation:** Google Gemini (`@google/genai`) picks the best-fit trend for your persona and writes a platform-native LinkedIn post in a single structured JSON call with automatic model failover.
5. **Auto-Publishing & Cloud Scheduling:** Make.com triggers the GitHub Actions workflow daily at **9:30 AM IST** and publishes the generated post directly to LinkedIn, then commits the updated history back to the repo.
