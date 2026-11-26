import { exec } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import { PROJECT_ROOT } from './persona.js';

const ENV_PATH = path.join(PROJECT_ROOT, '.env');
dotenv.config({ path: ENV_PATH });

const CALLBACK_PORT = 3333;
const REDIRECT_URI = `http://localhost:${CALLBACK_PORT}/callback`;
const SCOPES = ['openid', 'profile', 'w_member_social'];

function openBrowser(url: string): void {
  const cmd =
    process.platform === 'win32'
      ? `start "" "${url}"`
      : process.platform === 'darwin'
        ? `open "${url}"`
        : `xdg-open "${url}"`;
  exec(cmd, () => {
    // Ignore errors if running headless; URL is always printed to terminal
  });
}

async function upsertEnvVars(updates: Record<string, string>): Promise<void> {
  let content = '';
  try {
    content = await fs.readFile(ENV_PATH, 'utf-8');
  } catch {
    content = '';
  }

  let lines = content ? content.replace(/\r\n/g, '\n').split('\n') : [];
  for (const [key, value] of Object.entries(updates)) {
    const idx = lines.findIndex((line) => line.startsWith(`${key}=`));
    if (idx >= 0) {
      lines[idx] = `${key}=${value}`;
    } else {
      lines.push(`${key}=${value}`);
    }
  }

  const finalContent = `${lines.join('\n').trim()}\n`;
  await fs.writeFile(ENV_PATH, finalContent, 'utf-8');
}

async function main(): Promise<void> {
  const clientId = process.env.LINKEDIN_CLIENT_ID?.trim();
  const clientSecret = process.env.LINKEDIN_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    console.error('\nMissing LINKEDIN_CLIENT_ID or LINKEDIN_CLIENT_SECRET in social-autopilot/.env');
    console.error('1. Go to https://www.linkedin.com/developers/apps and create a free app.');
    console.error('2. Under Products, add "Share on LinkedIn" AND "Sign In with LinkedIn using OpenID Connect".');
    console.error(`3. Under Auth -> OAuth 2.0 settings, add Redirect URL: ${REDIRECT_URI}`);
    console.error('4. Copy Client ID & Client Secret into social-autopilot/.env and re-run `npm run auth:linkedin`.\n');
    process.exit(1);
  }

  const state = crypto.randomBytes(16).toString('hex');
  const authUrl = new URL('https://www.linkedin.com/oauth/v2/authorization');
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', REDIRECT_URI);
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('scope', SCOPES.join(' '));

  const server = http.createServer(async (req, res) => {
    const parsed = new URL(req.url || '/', `http://localhost:${CALLBACK_PORT}`);
    if (parsed.pathname !== '/callback') {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const code = parsed.searchParams.get('code');
    const returnedState = parsed.searchParams.get('state');
    const err = parsed.searchParams.get('error_description') || parsed.searchParams.get('error');

    if (err || !code || returnedState !== state) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<h2>LinkedIn OAuth failed</h2><p>${err || 'Invalid code/state'}</p>`);
      server.close();
      process.exit(1);
      return;
    }

    try {
      const tokenRes = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: REDIRECT_URI,
          client_id: clientId,
          client_secret: clientSecret,
        }),
      });

      if (!tokenRes.ok) {
        throw new Error(`Token exchange failed (${tokenRes.status}): ${await tokenRes.text()}`);
      }

      const tokenJson = (await tokenRes.json()) as {
        access_token: string;
        expires_in: number;
      };

      const userRes = await fetch('https://api.linkedin.com/v2/userinfo', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });

      if (!userRes.ok) {
        throw new Error(`Userinfo fetch failed (${userRes.status}): ${await userRes.text()}`);
      }

      const userJson = (await userRes.json()) as { sub: string; name?: string };
      const personUrn = `urn:li:person:${userJson.sub}`;
      const expiresAt = new Date(Date.now() + (tokenJson.expires_in || 5184000) * 1000).toISOString();

      await upsertEnvVars({
        LINKEDIN_ACCESS_TOKEN: tokenJson.access_token,
        LINKEDIN_PERSON_URN: personUrn,
        LINKEDIN_TOKEN_EXPIRES_AT: expiresAt,
      });

      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        `<h2>LinkedIn connected for ${userJson.name || 'your account'}!</h2><p>Saved token &amp; URN to <code>social-autopilot/.env</code>. You can close this tab.</p>`
      );

      console.log(`\nLinkedIn connected successfully for: ${userJson.name || personUrn}`);
      console.log(`Saved to social-autopilot/.env! Valid until: ${expiresAt}\n`);
      console.log('Copy these 3 values into GitHub Repository Secrets for 24/7 cloud automation:');
      console.log(`  LINKEDIN_ACCESS_TOKEN     = ${tokenJson.access_token}`);
      console.log(`  LINKEDIN_PERSON_URN       = ${personUrn}`);
      console.log(`  LINKEDIN_TOKEN_EXPIRES_AT = ${expiresAt}\n`);
    } catch (exchangeErr) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Failed: ${exchangeErr instanceof Error ? exchangeErr.message : String(exchangeErr)}`);
      console.error('\nLinkedIn OAuth error:', exchangeErr);
      process.exitCode = 1;
    } finally {
      server.close();
    }
  });

  server.listen(CALLBACK_PORT, '127.0.0.1', () => {
    console.log('\nOpening LinkedIn login in your browser...');
    console.log(`If it does not open automatically, visit:\n${authUrl.toString()}\n`);
    openBrowser(authUrl.toString());
  });
}

main();
