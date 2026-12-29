import dns from 'node:dns/promises';
import net from 'node:net';

export interface VencordThemeMeta {
  name?: string;
  author?: string;
  description?: string;
  version?: string;
  website?: string;
  source?: string;
}

export interface BundledVencordTheme {
  url: string;
  meta: VencordThemeMeta;
  rawCss: string;
  importedCss: string;
  importedUrls: string[];
  extractedVars: Record<string, string>;
}

const MAX_BYTES = 2 * 1024 * 1024; // 2 MB per stylesheet
const MAX_IMPORTS = 6;
const MAX_IMPORT_DEPTH = 2;
const FETCH_TIMEOUT_MS = 10_000;
const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 25;

interface CacheEntry {
  data: BundledVencordTheme;
  expiresAt: number;
}

const themeCache = new Map<string, CacheEntry>();

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts as [number, number, number, number];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 169 && b === 254) return true; // Link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 168) return true; // RFC1918
  if (a === 192 && b === 0 && parts[2] === 2) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isPrivateIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  const ver = net.isIP(ip);
  if (ver === 4) return isPrivateIpv4(ip);
  if (ver !== 6) return true;

  if (ip === '::' || ip === '::1') return true;
  // IPv4-mapped IPv6 address (::ffff:a.b.c.d)
  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice(7);
    if (net.isIP(mapped) === 4) return isPrivateIpv4(mapped);
  }
  // Unique local fc00::/7
  if (/^f[cd][0-9a-f]{2}:/.test(ip)) return true;
  // Link-local fe80::/10
  if (/^fe[89ab][0-9a-f]:/.test(ip)) return true;
  // Multicast ff00::/8
  if (ip.startsWith('ff')) return true;
  return false;
}

async function validatePublicHttpsUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('La URL del tema no es válida.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Solo se permiten URLs HTTPS para importar temas.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URL no permitida.');
  }
  if (parsed.port && parsed.port !== '443') {
    throw new Error('Solo se permiten puertos HTTPS estándar (443).');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new Error('No se permiten direcciones locales o internas.');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error('Dirección IP no permitida.');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true }).catch(() => []);
  if (records.length === 0) {
    throw new Error(`No se pudo resolver el dominio "${host}".`);
  }
  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new Error('El dominio apunta a una red privada no permitida.');
    }
  }
  return parsed;
}

async function readResponseWithLimit(resp: Response, limit: number): Promise<string> {
  const contentLength = Number(resp.headers.get('content-length') || '0');
  if (contentLength > limit) {
    throw new Error('El archivo CSS supera el límite permitido (2 MB).');
  }
  if (!resp.body) {
    return (await resp.text()).slice(0, limit);
  }
  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel().catch(() => {});
        throw new Error('El archivo CSS supera el límite permitido (2 MB).');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

async function fetchSafeCssText(rawUrl: string, redirectsLeft = 3): Promise<{ url: string; css: string }> {
  const validated = await validatePublicHttpsUrl(rawUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const resp = await fetch(validated.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        Accept: 'text/css,text/plain,*/*;q=0.5',
        'User-Agent': 'Hilo-Theme-Loader/1.0',
      },
    });

    if (resp.status >= 300 && resp.status < 400) {
      if (redirectsLeft <= 0) {
        throw new Error('Demasiadas redirecciones al descargar el tema.');
      }
      const location = resp.headers.get('location');
      if (!location) {
        throw new Error('Redirección inválida al descargar el tema.');
      }
      const nextUrl = new URL(location, validated.toString()).toString();
      return fetchSafeCssText(nextUrl, redirectsLeft - 1);
    }

    if (!resp.ok) {
      throw new Error(`No se pudo descargar el tema (HTTP ${resp.status}).`);
    }

    const css = await readResponseWithLimit(resp, MAX_BYTES);
    return { url: validated.toString(), css: sanitizeDangerousCss(css) };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('La descarga del tema tardó demasiado.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function sanitizeDangerousCss(css: string): string {
  return css
    .replace(/@charset\s+[^;]+;/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, 'none')
    .replace(/javascript\s*:/gi, '')
    .replace(/vbscript\s*:/gi, '')
    .replace(/-moz-binding\s*:[^;}\n]*/gi, '')
    .replace(/behavior\s*:[^;}\n]*/gi, '')
    .replace(/<\s*\/?\s*style[^>]*>/gi, '')
    .replace(/<\s*\/?\s*script[^>]*>/gi, '');
}

export function parseVencordMeta(css: string): VencordThemeMeta {
  const match = css.match(/\/\*[\s\S]*?\*\//);
  if (!match) return {};
  const block = match[0];
  const get = (tag: string) => {
    const re = new RegExp(`@${tag}\\s+([^\\r\\n*@]+)`, 'i');
    const found = block.match(re);
    return found?.[1]?.trim().replace(/\*\/$/, '').trim() || undefined;
  };
  return {
    name: get('name'),
    author: get('author'),
    description: get('description'),
    version: get('version'),
    website: get('website'),
    source: get('source'),
  };
}

export function extractImportUrls(css: string, baseUrl: string): string[] {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const urls: string[] = [];
  const importRe = /@import\s+(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|(['"])([^'"]+)\3)[^;]*;/gi;
  let m: RegExpExecArray | null;
  while ((m = importRe.exec(withoutComments)) !== null) {
    const raw = (m[2] || m[4] || '').trim();
    if (!raw) continue;
    try {
      const resolved = new URL(raw, baseUrl);
      if (resolved.protocol === 'https:') {
        urls.push(resolved.toString());
      }
    } catch {
      // Skip malformed import URL
    }
    if (urls.length >= MAX_IMPORTS) break;
  }
  return urls;
}

export function extractCssVariables(css: string): Record<string, string> {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const vars: Record<string, string> = {};
  const blockRe = /(?:^|[\s,}])(?::root|html|\.theme-dark|\.theme-light|\[data-theme=["'](?:dark|light)["']\])\s*\{([^}]*)\}/gi;
  let match: RegExpExecArray | null;
  while ((match = blockRe.exec(clean)) !== null) {
    const body = match[1] || '';
    const declRe = /(--[a-zA-Z0-9_-]+)\s*:\s*([^;]+);?/g;
    let d: RegExpExecArray | null;
    while ((d = declRe.exec(body)) !== null) {
      const key = d[1]?.trim();
      const val = d[2]?.trim().replace(/\s*!important\s*$/i, '').trim();
      if (key && val) {
        vars[key] = val;
      }
    }
  }
  return vars;
}

export async function fetchAndBundleVencordTheme(rawUrl: string): Promise<BundledVencordTheme> {
  const cacheKey = rawUrl.trim();
  const cached = themeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const rootResult = await fetchSafeCssText(cacheKey);
  const meta = parseVencordMeta(rootResult.css);
  const visited = new Set<string>([rootResult.url]);
  const importedUrls: string[] = [];
  const importedChunks: string[] = [];
  const extractedVars: Record<string, string> = {};

  async function walkImports(cssText: string, baseUrl: string, depth: number) {
    if (depth > MAX_IMPORT_DEPTH || importedUrls.length >= MAX_IMPORTS) return;
    const refs = extractImportUrls(cssText, baseUrl);
    for (const ref of refs) {
      if (visited.has(ref) || importedUrls.length >= MAX_IMPORTS) continue;
      visited.add(ref);
      try {
        const fetched = await fetchSafeCssText(ref);
        importedUrls.push(fetched.url);
        Object.assign(extractedVars, extractCssVariables(fetched.css));
        importedChunks.push(fetched.css);
        await walkImports(fetched.css, fetched.url, depth + 1);
      } catch {
        // Ignore broken optional @import so the root theme still loads cleanly
      }
    }
  }

  await walkImports(rootResult.css, rootResult.url, 1);
  // Root theme variables override imported base defaults
  Object.assign(extractedVars, extractCssVariables(rootResult.css));

  const data: BundledVencordTheme = {
    url: rootResult.url,
    meta,
    rawCss: rootResult.css,
    importedCss: importedChunks.join('\n'),
    importedUrls,
    extractedVars,
  };

  if (themeCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = themeCache.keys().next().value;
    if (oldestKey) themeCache.delete(oldestKey);
  }
  themeCache.set(cacheKey, { data, expiresAt: Date.now() + CACHE_TTL_MS });
  return data;
}
