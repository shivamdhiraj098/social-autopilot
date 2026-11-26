# Social Autopilot

Fully automated, **\$0-hosting** trend-to-social workflow tailored for **India (`geo: IN`)** and your niche (**trending products/brands with standout marketing campaigns, social media & AI marketing tools, and Gen AI**).

## How It Works (Every Day, Hands-Free)
1. **Reads your brain (`persona.md`)** — who you are, how you think, your writing style, and this week's focus.
2. **Pulls live trends for free (no scraping/search API keys)** from:
   - Google Trends India RSS (`geo=IN`)
   - Google News India RSS (7-day fresh searches for Indian brand campaigns & Gen AI marketing tools)
   - Social Samosa & Inc42 (Indian brand & D2C campaigns)
   - Product Hunt, Marketing Dive, TechCrunch AI & Hacker News (trending AI & marketing tools)
   - Optional custom RSS feeds or subreddits you add in `persona.md`
3. **Filters out repeats** using `data/history.json` (30-day deduplication).
4. **Generates tailored LinkedIn & X posts** in **1 single structured JSON call** using the **Google Gemini API Free Tier**.
5. **Auto-publishes** to LinkedIn (`POST /rest/posts`) and X (`POST /2/tweets`), logging links & fallback 1-click X links in `data/history.json` and the GitHub Actions run summary.

---

## 10-Minute Free Setup

### 1. Install dependencies & create `.env`
```bash
cd social-autopilot
npm install
cp .env.example .env
```

### 2. Get your Free Google Gemini API Key (No Credit Card)
1. Visit [Google AI Studio API Keys](https://aistudio.google.com/apikey) and click **Create API key**.
2. Paste it into `GEMINI_API_KEY` in `social-autopilot/.env`.
3. Test immediately with zero publishing:
   ```bash
   npm run dry-run
   ```

### 3. Connect LinkedIn (Free Developer App — 1-Command OAuth)
1. Go to [LinkedIn Developers](https://www.linkedin.com/developers/apps) -> **Create app** (attach any LinkedIn Page you own, or create a quick free personal brand page).
2. In the **Products** tab, request access (instant approval) to:
   - **Share on LinkedIn**
   - **Sign In with LinkedIn using OpenID Connect**
3. In the **Auth** tab -> **OAuth 2.0 settings**, add this Redirect URL:
   ```text
   http://localhost:3333/callback
   ```
4. Copy **Client ID** and **Client Secret** into `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET` in `social-autopilot/.env`.
5. Run our 1-command helper:
   ```bash
   npm run auth:linkedin
   ```
   Sign in once in your browser — it automatically saves `LINKEDIN_ACCESS_TOKEN`, `LINKEDIN_PERSON_URN`, and `LINKEDIN_TOKEN_EXPIRES_AT` into `.env`.
   *(LinkedIn free tokens last 60 days. The workflow warns you 7 days before expiry so you can re-run `npm run auth:linkedin` in 20 seconds.)*

### 4. Connect X / Twitter API v2
1. Go to [X Developer Portal](https://developer.x.com), open your App -> **User authentication settings** -> enable **Read and Write** permissions.
2. Generate OAuth 1.0a credentials (**API Key**, **API Secret**, **Access Token**, **Access Token Secret**) and add them to `.env`:
   - `X_API_KEY`
   - `X_API_SECRET`
   - `X_ACCESS_TOKEN`
   - `X_ACCESS_TOKEN_SECRET`
3. **Note on X 2026 API limits:** If X returns a tier/credit error (`402`/`403`) or credentials are left blank, LinkedIn still auto-posts normally and a **1-click pre-filled X publish link** is saved to `data/history.json` and your GitHub Actions summary.

### 5. Turn On 24/7 Free Cloud Automation (GitHub Actions)
1. Push this repo to GitHub.
2. Go to **Repository Settings -> Secrets and variables -> Actions -> New repository secret** and add:
   - `GEMINI_API_KEY`
   - `LINKEDIN_ACCESS_TOKEN`
   - `LINKEDIN_PERSON_URN`
   - `LINKEDIN_TOKEN_EXPIRES_AT`
   - `X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`, `X_ACCESS_TOKEN_SECRET`
3. Go to the **Actions** tab -> **Social Autopilot (Daily Trend-to-Social)** -> **Run workflow** (try with `dry_run = true` first!).
4. After that, it runs automatically every day at **9:30 AM IST** (`0 4 * * *` UTC). Edit `.github/workflows/social-autopilot.yml` to change the time.

---

## Your 2-Minute Weekly Persona Ritual
Every week, update your current focus, opinions, or trend feeds using either method:
- **Visual Studio (local browser):**
  ```bash
  cd social-autopilot
  npm run studio
  ```
  Open `http://127.0.0.1:4321`, tweak your persona, click **Save persona.md**, preview a dry run, and `git commit && git push`.
- **Direct Markdown edit:** Edit `social-autopilot/persona.md` directly in VS Code or on GitHub.com (even from your phone). The very next scheduled run uses your new persona immediately!
