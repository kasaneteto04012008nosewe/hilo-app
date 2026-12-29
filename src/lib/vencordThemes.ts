export interface VencordThemeEntry {
  id: string;
  name: string;
  author?: string;
  description?: string;
  version?: string;
  website?: string;
  sourceUrl?: string;
  css: string;
  importedCss?: string;
  mode: 'dark' | 'light';
  swatch: string;
  isBuiltin?: boolean;
  presetKey?: 'skeuocord';
  extractedVars?: Record<string, string>;
}

const STORAGE_KEY = 'hilo_vencord_themes';
const STYLE_ELEMENT_ID = 'hilo-vencord-theme';
const BASE_STYLE_ELEMENT_ID = 'hilo-vencord-base-imports';

export const SKEUOCORD_URL = 'https://marda33.github.io/SkeuoCord/SkeuoCord.theme.css';
export const SKEUOCORD_THEME_ID = 'vencord:skeuocord';

export const SKEUOCORD_DEFAULT_CSS = `/**
 * @name SkeuoCord
 * @author Marda33
 * @version Auto Update
 * @description A complete skeuomorphic overhaul for Discord.
 * @website https://github.com/Marda33/SkeuoCord
 * @source https://marda33.github.io/SkeuoCord/updates/SkeuoCordBase.css
 */
@import url("https://marda33.github.io/SkeuoCord/updates/SkeuoCordBase.css");

:root {
  /* Imagen de fondo personalizada (cambia 'here' por un enlace HTTPS) */
  --bg-image: url('here') center/cover no-repeat;
  /* Bordes de avatares (usa 999px para redondos o 3px para estilo SkeuoCord) */
  --maskradius: 2px;
  --avatarradius: 3px;
  --smallavatarradius: 2px;
  --medavatarradius: 4px;
  --largeavatarradius: 5px;
  /* Sombras y biseles */
  --smallborder_dark: 2px solid rgba(152,152,153);
  --chatborder_dark: 0 0 0 2px rgba(230,230,230,0.6), 0 0 4px 4px rgba(0,0,0,0.5);
  --medborder_dark: 0 0 0 3px rgba(230,230,230,0.6), 0 0 4px 4px rgba(0,0,0,0.6);
  --largeborder_dark: 0 0 0 4px rgba(230,230,230,0.6), 0 0 5px 5px rgba(0,0,0,0.6);
  --dark_shadows: 0px 0px 5px rgba(0,0,0,0.6);
  --button_shadows: 0px 0px 5px rgba(0,0,0,0.5);
  /* Gradientes de interfaz SkeuoCord */
  --header_dark_top: rgb(58,58,58);
  --header_dark_bottom: rgb(0,0,0);
  --toolbar_dark_top: rgb(88,88,88);
  --toolbar_dark_bottom: rgb(29,29,29);
  --cell_dark_top: hsl(220, 7.7%, 22.9%);
  --cell_dark_bottom: hsl(210, 3.4%, 11.4%);
  --mainbg_dark_top: hsl(210, 7.7%, 5.1%);
  --mainbg_dark_bottom: hsl(216, 5.7%, 17.1%);
  --listbg_dark_top: hsl(240, 3.7%, 10.6%);
  --listbg_dark_bottom: hsl(225, 8.0%, 19.6%);
  --sidebar_dark_top: hsl(223, 7.5%, 18.2%);
  --sidebar_dark_bottom: hsl(210, 4.0%, 9.8%);
}`;

export const DEFAULT_VENCORD_THEMES: VencordThemeEntry[] = [
  {
    id: SKEUOCORD_THEME_ID,
    name: 'SkeuoCord',
    author: 'Marda33',
    version: 'Auto Update',
    description:
      'Overhaul esqueuomórfico completo con relieves metálicos, botones 3D, avatares biselados y brillos clásicos.',
    website: 'https://github.com/Marda33/SkeuoCord',
    sourceUrl: SKEUOCORD_URL,
    css: SKEUOCORD_DEFAULT_CSS,
    mode: 'dark',
    swatch:
      'linear-gradient(180deg, rgb(88,88,88) 0%, rgb(29,29,29) 46%, rgb(12,13,14) 50%, rgb(43,46,52) 100%)',
    isBuiltin: true,
    presetKey: 'skeuocord',
  },
];

export function isVencordThemeId(id: string | null | undefined): boolean {
  return Boolean(id && id.startsWith('vencord:'));
}

export function loadSavedVencordThemes(): VencordThemeEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is VencordThemeEntry =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof (item as VencordThemeEntry).id === 'string' &&
            typeof (item as VencordThemeEntry).name === 'string' &&
            typeof (item as VencordThemeEntry).css === 'string',
        ),
    );
  } catch {
    return [];
  }
}

export function saveVencordThemes(themes: VencordThemeEntry[]): void {
  try {
    // Strip large importedCss blobs before storing in localStorage to stay within quota
    const compact = themes.map((t) => ({
      ...t,
      importedCss: t.importedCss && t.importedCss.length < 180_000 ? t.importedCss : undefined,
    }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
  } catch {
    // Ignore storage quota errors
  }
}

export function getAllVencordThemes(): VencordThemeEntry[] {
  const saved = loadSavedVencordThemes();
  const overridesById = new Map(saved.map((t) => [t.id, t]));
  const mergedBuiltins = DEFAULT_VENCORD_THEMES.map((b) => {
    const override = overridesById.get(b.id);
    return override
      ? {
          ...b,
          css: override.css || b.css,
          importedCss: override.importedCss ?? b.importedCss,
          extractedVars: override.extractedVars ?? b.extractedVars,
        }
      : b;
  });
  const customOnly = saved.filter(
    (s) => !DEFAULT_VENCORD_THEMES.some((b) => b.id === s.id),
  );
  return [...mergedBuiltins, ...customOnly];
}

export function getVencordThemeById(id: string | null | undefined): VencordThemeEntry | null {
  if (!id) return null;
  return getAllVencordThemes().find((t) => t.id === id) ?? null;
}

export function sanitizeVencordCssClient(css: string): string {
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

export function parseVencordMetaClient(css: string): {
  name?: string;
  author?: string;
  description?: string;
  version?: string;
  website?: string;
  source?: string;
} {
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

export function extractCssVarsClient(css: string): Record<string, string> {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const vars: Record<string, string> = {};
  const blockRe =
    /(?:^|[\s,}])(?::root|html|\.theme-dark|\.theme-light|\[data-theme=["'](?:dark|light)["']\])\s*\{([^}]*)\}/gi;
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

function isUsableBgImage(val: string | undefined): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  const urlMatch = trimmed.match(/url\(\s*(['"]?)([^'")]+)\1\s*\)/i);
  if (!urlMatch?.[2]) return null;
  const target = urlMatch[2].trim();
  if (
    !target ||
    target === 'here' ||
    target === 'link' ||
    target === 'URL' ||
    !target.startsWith('https://')
  ) {
    return null;
  }
  return `url("${target}") center/cover no-repeat`;
}

function guessLuminanceMode(vars: Record<string, string>, fallback: 'dark' | 'light'): 'dark' | 'light' {
  const sample = (
    vars['--background-primary'] ||
    vars['--bg-base-primary'] ||
    vars['--mainbg_dark_top'] ||
    ''
  ).trim();
  const hex = sample.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!hex) return fallback;
  let h = hex[1]!;
  if (h.length === 3) h = `${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`;
  const r = Number.parseInt(h.slice(0, 2), 16);
  const g = Number.parseInt(h.slice(2, 4), 16);
  const b = Number.parseInt(h.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.6 ? 'light' : 'dark';
}

function firstVar(vars: Record<string, string>, keys: string[]): string | undefined {
  for (const k of keys) {
    const v = vars[k]?.trim();
    if (v && !/^inherit$/i.test(v)) return v;
  }
  return undefined;
}

const MIRRORED_DISCORD_VARS = [
  '--background-primary',
  '--background-secondary',
  '--background-secondary-alt',
  '--background-tertiary',
  '--background-floating',
  '--background-modifier-hover',
  '--background-modifier-selected',
  '--background-modifier-accent',
  '--bg-base-primary',
  '--bg-base-secondary',
  '--bg-base-tertiary',
  '--channeltextarea-background',
  '--input-background',
  '--text-normal',
  '--text-muted',
  '--header-primary',
  '--header-secondary',
  '--brand-experiment',
  '--brand-500',
  '--text-link',
  '--vc-bg-image',
];

export function clearVencordThemeFromDocument(): void {
  const root = document.documentElement;
  delete root.dataset['vencordTheme'];
  for (const key of MIRRORED_DISCORD_VARS) {
    root.style.removeProperty(key);
  }
  document.getElementById(STYLE_ELEMENT_ID)?.remove();
  document.getElementById(BASE_STYLE_ELEMENT_ID)?.remove();
}

export function buildVencordSwatch(vars: Record<string, string>, mode: 'dark' | 'light'): string {
  const c1 =
    firstVar(vars, ['--header_dark_top', '--background-tertiary', '--bg-base-tertiary', '--main-color']) ||
    (mode === 'dark' ? '#1e1f22' : '#dfe3e8');
  const c2 =
    firstVar(vars, ['--listbg_dark_bottom', '--background-secondary', '--bg-base-secondary']) ||
    (mode === 'dark' ? '#2b2d31' : '#f2f3f5');
  const c3 =
    firstVar(vars, ['--brand-experiment', '--brand-500', '--accent-color', '--text-link', '--toolbar_dark_top']) ||
    (mode === 'dark' ? '#5865f2' : '#0f766e');
  return `linear-gradient(135deg, ${c1} 0%, ${c2} 55%, ${c3} 100%)`;
}

/**
 * Strips @import lines so browser won't trigger blocked/CORS errors for already-bundled or raw imports,
 * and keeps all custom CSS rules intact.
 */
function stripImportDirectives(css: string): string {
  return css.replace(/@import\s+(?:url\([^)]*\)|['"][^'"]+['"])[^;]*;/gi, '');
}

/**
 * Generates an automatic CSS bridge translating common Discord/Vencord class names & CSS vars
 * into Hilo's semantic layout classes (vc-rail, vc-sidebar, vc-main, vc-header, vc-composer, etc.).
 */
function buildCompatibilityCssBlock(vars: Record<string, string>, isSkeuo: boolean): string {
  const lines: string[] = [];
  if (Object.keys(vars).length > 0) {
    lines.push(':root {');
    for (const [k, v] of Object.entries(vars)) {
      if (k === '--bg-image') {
        const usable = isUsableBgImage(v);
        lines.push(`  --bg-image: ${usable || 'none'};`);
      } else {
        lines.push(`  ${k}: ${v};`);
      }
    }
    lines.push('}');
  }

  if (!isSkeuo) {
    const bgImg = isUsableBgImage(
      vars['--bg-image'] || vars['--background-image'] || vars['--main-bg'] || vars['--app-bg'],
    );
    if (bgImg) {
      lines.push(`
html[data-vencord-theme="custom"] body,
html[data-vencord-theme="custom"] .vc-app-root {
  background: ${bgImg} !important;
  background-attachment: fixed !important;
}
html[data-vencord-theme="custom"] .vc-main,
html[data-vencord-theme="custom"] .vc-sidebar,
html[data-vencord-theme="custom"] .vc-rail {
  backdrop-filter: blur(8px);
}`);
    }
  }
  return lines.join('\n');
}

export function applyVencordThemeToDocument(theme: VencordThemeEntry): void {
  const root = document.documentElement;
  const localVars = extractCssVarsClient(theme.css);
  const vars: Record<string, string> = {
    ...(theme.extractedVars || {}),
    ...localVars,
  };

  const isSkeuo =
    theme.presetKey === 'skeuocord' ||
    theme.id === SKEUOCORD_THEME_ID ||
    /skeuocord/i.test(theme.name) ||
    /skeuocord/i.test(theme.sourceUrl || '');

  const effectiveMode = isSkeuo ? 'dark' : guessLuminanceMode(vars, theme.mode);
  if (effectiveMode === 'dark') root.classList.add('dark');
  else root.classList.remove('dark');

  root.dataset['vencordTheme'] = isSkeuo ? 'skeuocord' : 'custom';

  // Map Discord / Vencord CSS vars -> Hilo theme vars
  const rail = isSkeuo
    ? 'rgb(20, 22, 26)'
    : firstVar(vars, [
        '--background-tertiary',
        '--bg-base-tertiary',
        '--mainbg_dark_top',
        '--server-rail-bg',
        '--dark-bg',
      ]) || (effectiveMode === 'dark' ? '#1E1F22' : '#E3E5E8');

  const sidebar = isSkeuo
    ? 'rgb(30, 32, 38)'
    : firstVar(vars, [
        '--background-secondary',
        '--background-secondary-alt',
        '--bg-base-secondary',
        '--listbg_dark_top',
        '--sidebar_dark_top',
      ]) || (effectiveMode === 'dark' ? '#2B2D31' : '#F2F3F5');

  const bg = isSkeuo
    ? 'rgb(41, 43, 46)'
    : firstVar(vars, [
        '--background-primary',
        '--bg-base-primary',
        '--chat-background',
        '--cell_dark_top',
      ]) || (effectiveMode === 'dark' ? '#313338' : '#FFFFFF');

  const panel = isSkeuo
    ? 'rgb(32, 34, 38)'
    : firstVar(vars, [
        '--background-floating',
        '--modal-background',
        '--background-surface-high',
        '--header_dark_top',
        '--cell_dark_bottom',
      ]) || (effectiveMode === 'dark' ? '#232428' : '#F8F9FB');

  const input = isSkeuo
    ? 'rgb(22, 23, 27)'
    : firstVar(vars, [
        '--channeltextarea-background',
        '--input-background',
        '--bg-overlay-3',
      ]) || (effectiveMode === 'dark' ? '#383A40' : '#EBEDEF');

  const border = isSkeuo
    ? 'rgba(255, 255, 255, 0.14)'
    : firstVar(vars, [
        '--background-modifier-accent',
        '--border-subtle',
        '--scrollbar-thin-thumb',
      ]) || (effectiveMode === 'dark' ? '#1E1F22' : '#E5E7EB');

  const text = isSkeuo
    ? '#F3F4F6'
    : firstVar(vars, ['--text-normal', '--header-primary', '--interactive-active']) ||
      (effectiveMode === 'dark' ? '#F2F3F5' : '#111827');

  const muted = isSkeuo
    ? '#B5BAC1'
    : firstVar(vars, ['--text-muted', '--channels-default', '--interactive-normal']) ||
      (effectiveMode === 'dark' ? '#949BA4' : '#6B7280');

  const accent = isSkeuo
    ? '#4B9CE2'
    : firstVar(vars, [
        '--brand-experiment',
        '--brand-500',
        '--brand-560',
        '--text-link',
        '--accent-color',
        '--main-color',
        '--button-filled-brand-background',
      ]) || (effectiveMode === 'dark' ? '#5865F2' : '#0F766E');

  const hover = isSkeuo
    ? 'rgba(255, 255, 255, 0.1)'
    : firstVar(vars, ['--background-modifier-hover', '--bg-overlay-hover']) ||
      (effectiveMode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)');

  const gradient = isSkeuo
    ? `linear-gradient(180deg, ${vars['--cell_dark_top'] || '#3a3d45'} 0%, ${vars['--mainbg_dark_bottom'] || '#262930'} 100%)`
    : bg;

  root.style.setProperty('--hilo-rail', rail);
  root.style.setProperty('--hilo-sidebar', sidebar);
  root.style.setProperty('--hilo-bg', bg);
  root.style.setProperty('--hilo-panel', panel);
  root.style.setProperty('--hilo-input', input);
  root.style.setProperty('--hilo-border', border);
  root.style.setProperty('--hilo-text', text);
  root.style.setProperty('--hilo-muted', muted);
  root.style.setProperty('--hilo-accent', accent);
  root.style.setProperty('--hilo-accent-soft', isSkeuo ? 'rgba(75, 156, 226, 0.28)' : 'color-mix(in srgb, var(--hilo-accent) 22%, transparent)');
  root.style.setProperty('--hilo-hover', hover);
  root.style.setProperty('--hilo-gradient', gradient);

  // Mirror standard Discord variables onto :root so raw Vencord CSS rules resolve seamlessly
  root.style.setProperty('--background-primary', bg);
  root.style.setProperty('--background-secondary', sidebar);
  root.style.setProperty('--background-secondary-alt', panel);
  root.style.setProperty('--background-tertiary', rail);
  root.style.setProperty('--background-floating', panel);
  root.style.setProperty('--background-modifier-hover', hover);
  root.style.setProperty('--background-modifier-accent', border);
  root.style.setProperty('--bg-base-primary', bg);
  root.style.setProperty('--bg-base-secondary', sidebar);
  root.style.setProperty('--bg-base-tertiary', rail);
  root.style.setProperty('--channeltextarea-background', input);
  root.style.setProperty('--input-background', input);
  root.style.setProperty('--text-normal', text);
  root.style.setProperty('--text-muted', muted);
  root.style.setProperty('--header-primary', text);
  root.style.setProperty('--header-secondary', muted);
  root.style.setProperty('--brand-experiment', accent);
  root.style.setProperty('--brand-500', accent);
  root.style.setProperty('--text-link', accent);

  const usableBg = isUsableBgImage(vars['--bg-image']);
  if (usableBg) {
    root.style.setProperty('--vc-bg-image', usableBg);
  } else {
    root.style.removeProperty('--vc-bg-image');
  }

  // Inject bundled imported base CSS safely
  let baseStyleEl = document.getElementById(BASE_STYLE_ELEMENT_ID) as HTMLStyleElement | null;
  if (!baseStyleEl) {
    baseStyleEl = document.createElement('style');
    baseStyleEl.id = BASE_STYLE_ELEMENT_ID;
    document.head.appendChild(baseStyleEl);
  }
  baseStyleEl.textContent = theme.importedCss
    ? sanitizeVencordCssClient(stripImportDirectives(theme.importedCss))
    : '';

  // Inject compatibility vars + user theme CSS
  let styleEl = document.getElementById(STYLE_ELEMENT_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ELEMENT_ID;
    document.head.appendChild(styleEl);
  }
  const bridge = buildCompatibilityCssBlock(vars, isSkeuo);
  const cleanedUserCss = sanitizeVencordCssClient(stripImportDirectives(theme.css));
  styleEl.textContent = `${bridge}\n${cleanedUserCss}`;
}
