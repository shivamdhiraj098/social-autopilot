import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import { getPillarForDate } from './calendar.js';
import { loadHistory } from './history.js';
import { loadPersona, PROJECT_ROOT, savePersona } from './persona.js';
import { runPipeline } from './pipeline.js';
import { fetchAllTrends } from './trends.js';
import type { PersonaConfig } from './types.js';

dotenv.config({ path: path.join(PROJECT_ROOT, '.env') });

const PORT = Number(process.env.STUDIO_PORT || 4321);

function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf-8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

const HTML_PAGE = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Social Autopilot — Weekly Persona Studio</title>
  <style>
    :root {
      --bg: #0f1117;
      --panel: #171a23;
      --border: #262b3a;
      --text: #eef1f7;
      --muted: #98a2b3;
      --accent: #ff6a00;
      --accent-hover: #ff8229;
      --ok: #22c55e;
      --warn: #f59e0b;
      --err: #ef4444;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    header {
      padding: 18px 28px;
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      background: #12151d;
      position: sticky;
      top: 0;
      z-index: 10;
    }
    header h1 { margin: 0; font-size: 18px; letter-spacing: -0.01em; }
    header p { margin: 2px 0 0; font-size: 13px; color: var(--muted); }
    .actions { display: flex; gap: 10px; flex-wrap: wrap; }
    button {
      border: 1px solid var(--border);
      background: #202534;
      color: var(--text);
      padding: 9px 14px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.15s ease;
    }
    button:hover { background: #2a3144; }
    button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
    button.primary:hover { background: var(--accent-hover); }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
    main {
      max-width: 1280px;
      margin: 0 auto;
      padding: 24px;
      display: grid;
      grid-template-columns: 1.25fr 1fr;
      gap: 20px;
    }
    @media (max-width: 960px) { main { grid-template-columns: 1fr; } }
    .card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 18px;
      margin-bottom: 18px;
    }
    .card h2 { margin: 0 0 12px; font-size: 15px; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    label { display: block; font-size: 12px; color: var(--muted); margin-bottom: 5px; font-weight: 600; }
    input, textarea {
      width: 100%;
      background: #0f1219;
      border: 1px solid var(--border);
      color: var(--text);
      border-radius: 8px;
      padding: 9px 11px;
      font-size: 13px;
      font-family: inherit;
    }
    textarea { resize: vertical; min-height: 90px; }
    textarea.body-editor { min-height: 360px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; }
    .field { margin-bottom: 12px; }
    .checks { display: flex; gap: 18px; margin: 10px 0 4px; }
    .checks label { display: flex; align-items: center; gap: 6px; margin: 0; color: var(--text); cursor: pointer; }
    .checks input { width: auto; }
    .status {
      padding: 10px 12px;
      border-radius: 8px;
      font-size: 13px;
      margin-bottom: 14px;
      display: none;
    }
    .status.ok { display: block; background: rgba(34,197,94,0.14); border: 1px solid rgba(34,197,94,0.35); color: #86efac; }
    .status.err { display: block; background: rgba(239,68,68,0.14); border: 1px solid rgba(239,68,68,0.35); color: #fca5a5; }
    .post-box {
      background: #0f1219;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 12px;
      white-space: pre-wrap;
      font-size: 13px;
      margin-top: 6px;
    }
    .meta { font-size: 12px; color: var(--muted); margin-top: 6px; }
    .trend-item {
      padding: 9px 0;
      border-bottom: 1px solid var(--border);
      font-size: 13px;
    }
    .trend-item:last-child { border-bottom: none; }
    .trend-item a { color: #93c5fd; text-decoration: none; font-weight: 600; }
    .trend-item a:hover { text-decoration: underline; }
    .pill {
      display: inline-block;
      font-size: 11px;
      padding: 2px 7px;
      border-radius: 999px;
      background: #252b3d;
      color: #cbd5e1;
      margin-right: 6px;
    }
    a.link-btn {
      display: inline-block;
      margin-top: 8px;
      color: var(--accent);
      font-size: 12.5px;
      font-weight: 600;
      text-decoration: none;
    }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>Social Autopilot — Weekly Persona Studio</h1>
      <p>Edit your thinking, voice &amp; weekly focus in <code>persona.md</code>, then preview live trend-to-post drafts.</p>
    </div>
    <div class="actions">
      <button id="btnTrends">Fetch Live Trends</button>
      <button id="btnDryRun">Preview AI Draft (Dry Run)</button>
      <button id="btnSave" class="primary">Save persona.md</button>
    </div>
  </header>

  <main>
    <section>
      <div id="status" class="status"></div>
      <div class="card">
        <h2>1. Profile &amp; Trend Sources</h2>
        <div class="grid2">
          <div class="field">
            <label for="name">Your Name</label>
            <input id="name" />
          </div>
          <div class="field">
            <label for="geo">Google Trends Country Code (e.g. IN, US)</label>
            <input id="geo" />
          </div>
        </div>
        <div class="field">
          <label for="niche">Core Niche</label>
          <input id="niche" />
        </div>
        <div class="grid2">
          <div class="field">
            <label for="subreddits">Subreddits (one per line)</label>
            <textarea id="subreddits"></textarea>
          </div>
          <div class="field">
            <label for="rssFeeds">RSS / Atom Feeds (one URL per line)</label>
            <textarea id="rssFeeds"></textarea>
          </div>
        </div>
        <div class="grid2">
          <div class="field">
            <label for="linkedinMaxChars">LinkedIn Max Chars</label>
            <input id="linkedinMaxChars" type="number" />
          </div>
          <div class="field">
            <label for="maxHashtags">Max Hashtags</label>
            <input id="maxHashtags" type="number" />
          </div>
        </div>
        <div class="checks">
          <label><input id="includeGoogleTrends" type="checkbox" /> Include Google Trends</label>
          <label><input id="includeHackerNews" type="checkbox" /> Include Hacker News</label>
        </div>
      </div>

      <div class="card">
        <h2>2. Your Brain, Voice &amp; Weekly Focus (Markdown)</h2>
        <div class="field">
          <textarea id="body" class="body-editor"></textarea>
        </div>
      </div>
    </section>

    <section>
      <div class="card" id="previewCard">
        <h2>Live AI Preview (Dry Run)</h2>
        <div id="previewContent" class="meta">Click <b>Preview AI Draft (Dry Run)</b> to pull today's live trends and preview what Gemini will post for LinkedIn &amp; X.</div>
      </div>

      <div class="card">
        <h2>Live Trend Feed Check</h2>
        <div id="trendsContent" class="meta">Click <b>Fetch Live Trends</b> to inspect what your India &amp; marketing/AI sources are returning right now (no Gemini key required).</div>
      </div>

      <div class="card">
        <h2>Recent Run History</h2>
        <div id="historyContent" class="meta">Loading history...</div>
      </div>
    </section>
  </main>

  <script>
    const $ = (id) => document.getElementById(id);

    function showStatus(msg, isError = false) {
      const el = $('status');
      el.textContent = msg;
      el.className = 'status ' + (isError ? 'err' : 'ok');
    }

    function escapeHtml(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    async function loadPersonaUI() {
      const res = await fetch('/api/persona');
      const data = await res.json();
      const c = data.config;
      $('name').value = c.name || '';
      $('geo').value = c.geo || 'IN';
      $('niche').value = c.niche || '';
      $('subreddits').value = (c.subreddits || []).join('\\n');
      $('rssFeeds').value = (c.rssFeeds || []).join('\\n');
      $('linkedinMaxChars').value = c.linkedinMaxChars || 1200;
      $('maxHashtags').value = c.maxHashtags ?? 3;
      $('includeGoogleTrends').checked = Boolean(c.includeGoogleTrends);
      $('includeHackerNews').checked = Boolean(c.includeHackerNews);
      $('body').value = data.body || '';
    }

    async function loadHistoryUI() {
      const res = await fetch('/api/history');
      const items = await res.json();
      if (!items.length) {
        $('historyContent').innerHTML = 'No published runs yet. Once you run <code>npm run post</code> or GitHub Actions runs, your history appears here.';
        return;
      }
      $('historyContent').innerHTML = items.slice(0, 8).map((item) => {
        const date = new Date(item.timestamp).toLocaleString();
        const li = item.publish?.linkedin;
        const x = item.publish?.x;
        return '<div class="trend-item">'
          + '<span class="pill">' + escapeHtml(date) + '</span>'
          + '<span class="pill">LI: ' + escapeHtml(li?.status || '-') + '</span>'
          + '<span class="pill">X: ' + escapeHtml(x?.status || '-') + '</span>'
          + '<div style="margin-top:4px;"><b>' + escapeHtml(item.trend?.title) + '</b></div>'
          + (x?.intentUrl && x?.status !== 'published'
              ? '<a class="link-btn" target="_blank" href="' + escapeHtml(x.intentUrl) + '">1-Click Open on X &rarr;</a>'
              : '')
          + '</div>';
      }).join('');
    }

    $('btnSave').onclick = async () => {
      $('btnSave').disabled = true;
      try {
        const payload = {
          config: {
            name: $('name').value.trim() || 'Your Name',
            geo: ($('geo').value.trim() || 'IN').toUpperCase(),
            niche: $('niche').value.trim(),
            subreddits: $('subreddits').value.split(/\\r?\\n/).map(s => s.trim()).filter(Boolean),
            rssFeeds: $('rssFeeds').value.split(/\\r?\\n/).map(s => s.trim()).filter(Boolean),
            includeGoogleTrends: $('includeGoogleTrends').checked,
            includeHackerNews: $('includeHackerNews').checked,
            linkedinMaxChars: Number($('linkedinMaxChars').value) || 1200,
            xMaxChars: 280,
            maxHashtags: Number($('maxHashtags').value) || 3
          },
          body: $('body').value
        };
        const res = await fetch('/api/persona', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (!res.ok) throw new Error(await res.text());
        showStatus('Saved to social-autopilot/persona.md! Remember to git commit & push so GitHub Actions uses your updated weekly persona.');
      } catch (err) {
        showStatus('Save failed: ' + err.message, true);
      } finally {
        $('btnSave').disabled = false;
      }
    };

    $('btnTrends').onclick = async () => {
      $('btnTrends').disabled = true;
      $('trendsContent').textContent = 'Fetching live trends from Google Trends, Reddit, HN & RSS...';
      try {
        const res = await fetch('/api/trends');
        const data = await res.json();
        const summary = (data.sourceSummary || []).map(s =>
          '<span class="pill">' + escapeHtml(s.source) + ': ' + (s.error ? 'err' : s.count) + '</span>'
        ).join('');
        const list = (data.trends || []).slice(0, 12).map(t =>
          '<div class="trend-item"><span class="pill">' + escapeHtml(t.source) + '</span>'
          + '<a target="_blank" href="' + escapeHtml(t.url) + '">' + escapeHtml(t.title) + '</a></div>'
        ).join('');
        $('trendsContent').innerHTML = '<div style="margin-bottom:8px;">' + summary + '</div>' + list;
      } catch (err) {
        $('trendsContent').textContent = 'Failed: ' + err.message;
      } finally {
        $('btnTrends').disabled = false;
      }
    };

    $('btnDryRun').onclick = async () => {
      $('btnDryRun').disabled = true;
      $('previewContent').textContent = 'Fetching live trends & generating LinkedIn + X drafts with Gemini...';
      try {
        const res = await fetch('/api/dry-run', { method: 'POST' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Dry run failed');
        const g = data.generated;
        $('previewContent').innerHTML =
          '<div class="meta"><b>Pillar:</b> <span class="pill">' + escapeHtml(g.pillarLabel || data.pillar?.label || '') + '</span></div>'
          + '<div class="meta"><b>Trend:</b> <a target="_blank" style="color:#93c5fd;" href="' + escapeHtml(g.selectedTrendUrl) + '">' + escapeHtml(g.selectedTrendTitle) + '</a> (' + escapeHtml(g.selectedTrendSource) + ')</div>'
          + '<div class="meta"><b>Angle:</b> ' + escapeHtml(g.angle) + ' &bull; <b>Model:</b> ' + escapeHtml(g.modelUsed) + '</div>'
          + '<h3 style="font-size:13px;margin:14px 0 4px;">LinkedIn (' + g.linkedinPost.length + ' chars)</h3>'
          + '<div class="post-box">' + escapeHtml(g.linkedinPost) + '</div>'
          + '<h3 style="font-size:13px;margin:14px 0 4px;">X / Twitter (' + g.xPost.length + '/280 chars)</h3>'
          + '<div class="post-box">' + escapeHtml(g.xPost) + '</div>'
          + (data.x?.intentUrl ? '<a class="link-btn" target="_blank" href="' + escapeHtml(data.x.intentUrl) + '">Test 1-Click X Intent Link &rarr;</a>' : '');
      } catch (err) {
        $('previewContent').innerHTML = '<span style="color:#fca5a5;">' + escapeHtml(err.message) + '</span>';
      } finally {
        $('btnDryRun').disabled = false;
      }
    };

    loadPersonaUI();
    loadHistoryUI();
  </script>
</body>
</html>`;

export function createStudioServer(): http.Server {
  return http.createServer(async (req, res) => {
    const method = req.method || 'GET';
    const url = req.url || '/';

    try {
      if (method === 'GET' && url === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(HTML_PAGE);
        return;
      }

      if (method === 'GET' && url === '/api/persona') {
        const persona = await loadPersona();
        sendJson(res, 200, persona);
        return;
      }

      if (method === 'POST' && url === '/api/persona') {
        const body = (await readJsonBody(req)) as { config?: PersonaConfig; body?: string };
        if (!body.config || typeof body.body !== 'string') {
          sendJson(res, 400, { error: 'Expected { config, body } payload.' });
          return;
        }
        const saved = await savePersona(body.config, body.body);
        sendJson(res, 200, saved);
        return;
      }

      if (method === 'GET' && url === '/api/trends') {
        const persona = await loadPersona();
        const pillar = getPillarForDate();
        const result = await fetchAllTrends(persona.config, pillar);
        sendJson(res, 200, { ...result, pillar });
        return;
      }

      if (method === 'POST' && url === '/api/dry-run') {
        const result = await runPipeline({ dryRun: true, persistHistory: false });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && url === '/api/history') {
        const history = await loadHistory();
        sendJson(res, 200, history);
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]).endsWith('studio.ts')) {
  const server = createStudioServer();
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`\nSocial Autopilot Persona Studio running at: http://127.0.0.1:${PORT}`);
    console.log(`Edit your weekly persona, test live trends, and press Ctrl+C when done.\n`);
  });
}
