import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 2000;

export type GithubOAuthPurpose = 'github_connect' | 'github_login';

interface PendingStateEntry {
  nonceHash: string;
  purpose: GithubOAuthPurpose;
  expiresAt: number;
}

interface DiscordPendingStateEntry {
  nonceHash: string;
  expiresAt: number;
}

interface GithubSessionEntry {
  accessToken: string;
  login: string;
  avatarUrl: string | null;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __hiloGhPendingStates?: Map<string, PendingStateEntry>;
  __hiloGhSessions?: Map<string, GithubSessionEntry>;
  __hiloDiscordPendingStates?: Map<string, DiscordPendingStateEntry>;
};

const pendingStates = (globalStore.__hiloGhPendingStates ??= new Map());
const sessions = (globalStore.__hiloGhSessions ??= new Map());
const discordPendingStates = (globalStore.__hiloDiscordPendingStates ??= new Map());

export const GH_STATE_COOKIE = 'oauth_state_nonce';
export const GH_SESSION_COOKIE = 'hilo_github_session';
export const DISCORD_STATE_COOKIE = 'discord_oauth_nonce';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedOAuthOrigin(originHeader: string | undefined): boolean {
  return Boolean(originHeader && originHeader === getExpectedOrigin());
}

export function getGithubRedirectUri(): string {
  return `${getAppUrl()}/auth/callback`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function isGithubOAuthConfigured(): boolean {
  return Boolean(
    process.env['GITHUB_CLIENT_ID']?.trim() &&
      process.env['GITHUB_CLIENT_SECRET']?.trim(),
  );
}

export function getDiscordRedirectUri(): string {
  return `${getAppUrl()}/auth/discord/callback`;
}

export function isDiscordOAuthConfigured(): boolean {
  return Boolean(
    process.env['DISCORD_CLIENT_ID']?.trim() &&
      process.env['DISCORD_CLIENT_SECRET']?.trim(),
  );
}

export function createGithubOAuthState(
  purpose: GithubOAuthPurpose = 'github_connect',
): { state: string; nonce: string } {
  const now = Date.now();
  for (const [k, v] of pendingStates.entries()) {
    if (v.expiresAt <= now) pendingStates.delete(k);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    purpose,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeGithubOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): { ok: true; purpose: GithubOAuthPurpose } | { ok: false } {
  if (!incomingState || !cookieNonce) return { ok: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { ok: false };
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return { ok: false };

  const expected = Buffer.from(entry.nonceHash, 'utf8');
  const actual = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const matched =
    expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  if (!matched) return { ok: false };
  return { ok: true, purpose: entry.purpose };
}

export function createDiscordOAuthState(): { state: string; nonce: string } {
  const now = Date.now();
  for (const [k, v] of discordPendingStates.entries()) {
    if (v.expiresAt <= now) discordPendingStates.delete(k);
  }
  while (discordPendingStates.size >= MAX_PENDING_STATES) {
    const oldest = discordPendingStates.keys().next().value;
    if (!oldest) break;
    discordPendingStates.delete(oldest);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  discordPendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeDiscordOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): boolean {
  if (!incomingState || !cookieNonce) return false;
  const entry = discordPendingStates.get(incomingState);
  if (!entry) return false;
  discordPendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return false;

  const expected = Buffer.from(entry.nonceHash, 'utf8');
  const actual = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function getGithubSessionKey(): Buffer | null {
  const secret = process.env['GITHUB_CLIENT_SECRET']?.trim();
  if (!secret) return null;
  return crypto
    .createHash('sha256')
    .update(`hilo-gh-session-v1:${secret}`, 'utf8')
    .digest();
}

function sealGithubSession(entry: GithubSessionEntry): string | null {
  const key = getGithubSessionKey();
  if (!key) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(entry), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function unsealGithubSession(token: string): GithubSessionEntry | null {
  if (!token.startsWith('v1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  const key = getGithubSessionKey();
  if (!key) return null;
  try {
    const iv = Buffer.from(parts[1]!, 'base64url');
    const tag = Buffer.from(parts[2]!, 'base64url');
    const ciphertext = Buffer.from(parts[3]!, 'base64url');
    if (iv.length !== 12 || tag.length !== 16) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const parsed = JSON.parse(decrypted.toString('utf8')) as Partial<GithubSessionEntry>;
    if (
      typeof parsed.accessToken !== 'string' ||
      !parsed.accessToken ||
      typeof parsed.login !== 'string' ||
      !parsed.login ||
      typeof parsed.expiresAt !== 'number'
    ) {
      return null;
    }
    if (parsed.expiresAt <= Date.now()) return null;
    return {
      accessToken: parsed.accessToken,
      login: parsed.login,
      avatarUrl: typeof parsed.avatarUrl === 'string' ? parsed.avatarUrl : null,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

export function saveGithubSession(
  data: { accessToken: string; login: string; avatarUrl: string | null },
  legacySessionId?: string,
): string {
  const now = Date.now();
  const entry: GithubSessionEntry = {
    accessToken: data.accessToken,
    login: data.login,
    avatarUrl: data.avatarUrl,
    expiresAt: now + SESSION_TTL_MS,
  };
  const sealed = sealGithubSession(entry);
  const id = sealed || legacySessionId || crypto.randomBytes(32).toString('hex');

  for (const [k, v] of sessions.entries()) {
    if (v.expiresAt <= now) sessions.delete(k);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldest = sessions.keys().next().value;
    if (!oldest) break;
    sessions.delete(oldest);
  }
  sessions.set(id, entry);
  return id;
}

export function getGithubSession(sessionToken: string | undefined): GithubSessionEntry | null {
  if (!sessionToken) return null;
  const cached = sessions.get(sessionToken);
  if (cached) {
    if (cached.expiresAt <= Date.now()) {
      sessions.delete(sessionToken);
      return null;
    }
    return cached;
  }
  const unsealed = unsealGithubSession(sessionToken);
  if (unsealed) {
    sessions.set(sessionToken, unsealed);
    return unsealed;
  }
  return null;
}

export function deleteGithubSession(sessionToken: string | undefined): void {
  if (sessionToken) sessions.delete(sessionToken);
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
  providerLabel = 'GitHub',
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : {
        type: 'OAUTH_AUTH_ERROR',
        error: errorMessage || `No se pudo conectar ${providerLabel}`,
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const safeLabel = providerLabel.replace(/[<>]/g, '');
  const text = success
    ? `${safeLabel} conectado correctamente. Esta ventana se cerrará sola.`
    : `No se pudo conectar ${safeLabel}. Puedes cerrar esta ventana e intentar de nuevo.`;

  return `<!doctype html>
<html lang="es">
  <head><meta charset="utf-8" /><title>Conexión ${safeLabel}</title></head>
  <body style="font-family:system-ui,sans-serif;background:#1e1f22;color:#f2f3f5;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center;padding:24px;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${text}</p>
  </body>
</html>`;
}

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'uploads',
  'release',
  'android',
  'ios',
  '.aistudio',
]);

const SKIP_FILE_PATTERNS = [
  /^\.env($|\.)/i,
  /firebase-admin/i,
  /service-account/i,
  /\.pem$/i,
  /\.key$/i,
  /\.p12$/i,
  /\.jks$/i,
  /\.keystore$/i,
];

function collectProjectFiles(rootDir: string, maxBytesPerFile = 900_000): Array<{ path: string; content: string; isBinary: boolean }> {
  const collected: Array<{ path: string; content: string; isBinary: boolean }> = [];

  function walk(currentDir: string) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');

      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        // Never upload user-attached chat/temp screenshots under public/assets/aistudio
        if (relPath === 'public/assets/aistudio') continue;
        walk(fullPath);
        continue;
      }

      if (!entry.isFile()) continue;
      // Keep .env.example (template with no secrets)
      if (entry.name !== '.env.example' && SKIP_FILE_PATTERNS.some((re) => re.test(entry.name))) {
        continue;
      }

      let stat: fs.Stats;
      try {
        stat = fs.statSync(fullPath);
      } catch {
        continue;
      }
      if (stat.size > maxBytesPerFile) continue;

      const raw = fs.readFileSync(fullPath);
      const isText = /\.(ts|tsx|js|jsx|cjs|mjs|json|yml|yaml|css|html|md|svg|txt|rs|toml|example|gitignore)$/i.test(entry.name) || entry.name === '.gitignore' || entry.name === '.env.example';
      if (isText) {
        collected.push({
          path: relPath,
          content: raw.toString('utf8'),
          isBinary: false,
        });
      } else {
        collected.push({
          path: relPath,
          content: raw.toString('base64'),
          isBinary: true,
        });
      }
      if (collected.length >= 220) return;
    }
  }

  walk(rootDir);
  return collected;
}

export async function publishProjectToGithub(params: {
  accessToken: string;
  login: string;
  repoName: string;
  isPrivate: boolean;
  publicServerUrl?: string;
  rootDir: string;
}): Promise<{
  repoUrl: string;
  actionsUrl: string;
  releasesUrl: string;
  filesUploaded: number;
  updated: boolean;
}> {
  const safeName =
    params.repoName
      .trim()
      .replace(/[^a-zA-Z0-9._-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 80) || 'hilo-app';

  const ghHeaders = {
    Authorization: `Bearer ${params.accessToken}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'User-Agent': 'Hilo-App-Publisher',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  // 1. Reuse existing repository if the account already has one with the same name
  let updated = false;
  let fullName = '';
  let branch = 'main';
  let repoUrl = '';

  const existingResp = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(params.login)}/${encodeURIComponent(safeName)}`,
    { headers: ghHeaders },
  );

  if (existingResp.ok) {
    const existingData = (await existingResp.json().catch(() => ({}))) as {
      html_url?: string;
      full_name?: string;
      default_branch?: string;
    };
    if (existingData.full_name) {
      updated = true;
      fullName = existingData.full_name;
      branch = existingData.default_branch || 'main';
      repoUrl = existingData.html_url || `https://github.com/${fullName}`;
    }
  } else if (existingResp.status !== 404) {
    const errData = (await existingResp.json().catch(() => ({}))) as { message?: string };
    throw new Error(errData.message || 'No se pudo comprobar si el repositorio ya existe en GitHub.');
  }

  if (!updated) {
    // Create repository initialized with a root commit so Git Data API works immediately
    const createResp = await fetch('https://api.github.com/user/repos', {
      method: 'POST',
      headers: ghHeaders,
      body: JSON.stringify({
        name: safeName,
        description: 'Hilo — Chat con amigos, servidores, voz, video y bots',
        private: params.isPrivate,
        auto_init: true,
      }),
    });
    const createData = (await createResp.json().catch(() => ({}))) as {
      html_url?: string;
      full_name?: string;
      default_branch?: string;
      message?: string;
    };
    if (!createResp.ok || !createData.full_name) {
      throw new Error(
        createData.message === 'Repository creation failed.'
          ? `Ya existe un repositorio llamado "${safeName}" o el nombre no es válido.`
          : createData.message || 'GitHub rechazó crear el repositorio.',
      );
    }
    fullName = createData.full_name;
    branch = createData.default_branch || 'main';
    repoUrl = createData.html_url || `https://github.com/${fullName}`;
  }

  // Locate current branch head (retry briefly when newly created with auto_init)
  let baseCommitSha = '';
  const maxAttempts = updated ? 2 : 5;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const refResp = await fetch(
      `https://api.github.com/repos/${fullName}/git/ref/heads/${encodeURIComponent(branch)}`,
      { headers: ghHeaders },
    );
    if (refResp.ok) {
      const refData = (await refResp.json()) as { object?: { sha?: string } };
      if (refData.object?.sha) {
        baseCommitSha = refData.object.sha;
        break;
      }
    } else if (updated && (refResp.status === 404 || refResp.status === 409)) {
      // Existing repository is completely empty (no commits yet)
      break;
    }
    await new Promise((r) => setTimeout(r, 600));
  }

  if (!baseCommitSha && !updated) {
    throw new Error('El repositorio se creó, pero GitHub tardó en inicializar la rama principal.');
  }

  // 2. Collect workspace files & upload blobs
  const files = collectProjectFiles(params.rootDir);
  const cleanServerUrl = (params.publicServerUrl || '').trim().replace(/\/+$/, '');
  if (cleanServerUrl && /^https?:\/\//i.test(cleanServerUrl)) {
    const endpointContent = `${JSON.stringify({ serverUrl: cleanServerUrl }, null, 2)}\n`;
    const existingIdx = files.findIndex((f) => f.path === 'src/lib/app-endpoint.json');
    if (existingIdx >= 0) {
      files[existingIdx] = {
        path: 'src/lib/app-endpoint.json',
        content: endpointContent,
        isBinary: false,
      };
    } else {
      files.push({
        path: 'src/lib/app-endpoint.json',
        content: endpointContent,
        isBinary: false,
      });
    }
  }
  const treeItems: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string }> = [];

  for (let i = 0; i < files.length; i += 6) {
    const chunk = files.slice(i, i + 6);
    const results = await Promise.all(
      chunk.map(async (f) => {
        const blobResp = await fetch(`https://api.github.com/repos/${fullName}/git/blobs`, {
          method: 'POST',
          headers: ghHeaders,
          body: JSON.stringify({
            content: f.content,
            encoding: f.isBinary ? 'base64' : 'utf-8',
          }),
        });
        if (!blobResp.ok) return null;
        const blobData = (await blobResp.json()) as { sha?: string };
        if (!blobData.sha) return null;
        return { path: f.path, mode: '100644' as const, type: 'blob' as const, sha: blobData.sha };
      }),
    );
    for (const item of results) {
      if (item) treeItems.push(item);
    }
  }

  if (treeItems.length === 0) {
    throw new Error('No se pudieron subir archivos al repositorio.');
  }

  // 3. Create tree (omit base_tree so removed/renamed files do not linger on updates)
  const treeResp = await fetch(`https://api.github.com/repos/${fullName}/git/trees`, {
    method: 'POST',
    headers: ghHeaders,
    body: JSON.stringify({
      tree: treeItems,
    }),
  });
  const treeData = (await treeResp.json().catch(() => ({}))) as { sha?: string; message?: string };
  if (!treeResp.ok || !treeData.sha) {
    throw new Error(treeData.message || 'No se pudo crear el árbol de archivos en GitHub.');
  }

  // 4. Create commit (preserving history when updating an existing branch)
  const newCommitResp = await fetch(`https://api.github.com/repos/${fullName}/git/commits`, {
    method: 'POST',
    headers: ghHeaders,
    body: JSON.stringify({
      message: updated
        ? 'Actualizar Hilo con compilación automática (Windows, macOS, Android e iOS)'
        : 'Publicar Hilo con compilación automática (Windows, macOS, Android e iOS)',
      tree: treeData.sha,
      parents: baseCommitSha ? [baseCommitSha] : [],
    }),
  });
  const newCommitData = (await newCommitResp.json().catch(() => ({}))) as { sha?: string; message?: string };
  if (!newCommitResp.ok || !newCommitData.sha) {
    throw new Error(newCommitData.message || 'No se pudo crear el commit en GitHub.');
  }

  // 5. Update existing branch ref (or create it if the existing repo was empty)
  const refResp = baseCommitSha
    ? await fetch(
        `https://api.github.com/repos/${fullName}/git/refs/heads/${encodeURIComponent(branch)}`,
        {
          method: 'PATCH',
          headers: ghHeaders,
          body: JSON.stringify({ sha: newCommitData.sha, force: true }),
        },
      )
    : await fetch(`https://api.github.com/repos/${fullName}/git/refs`, {
        method: 'POST',
        headers: ghHeaders,
        body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: newCommitData.sha }),
      });

  if (!refResp.ok) {
    throw new Error('No se pudo actualizar la rama principal del repositorio.');
  }

  return {
    repoUrl,
    actionsUrl: `${repoUrl}/actions`,
    releasesUrl: `${repoUrl}/releases`,
    filesUploaded: treeItems.length,
    updated,
  };
}
