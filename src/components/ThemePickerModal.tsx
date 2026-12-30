import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Link2,
  LogOut,
  Monitor,
  Palette,
  RefreshCw,
  Rocket,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { COLOR_THEMES, applyThemeToDocument, getThemeById } from '../lib/themes.ts';
import {
  SKEUOCORD_THEME_ID,
  SKEUOCORD_URL,
  applyVencordThemeToDocument,
  buildVencordSwatch,
  extractCssVarsClient,
  getAllVencordThemes,
  getVencordThemeById,
  isVencordThemeId,
  loadSavedVencordThemes,
  parseVencordMetaClient,
  saveVencordThemes,
  type VencordThemeEntry,
} from '../lib/vencordThemes.ts';

interface ThemePickerModalProps {
  currentThemeId: string;
  initialTab?: 'themes' | 'vencord' | 'download';
  onSelectTheme: (themeId: string) => void;
  onClose: () => void;
}

interface GithubStatus {
  configured: boolean;
  connected: boolean;
  login: string | null;
  avatarUrl: string | null;
}

interface FetchedThemeResponse {
  url: string;
  meta: {
    name?: string;
    author?: string;
    description?: string;
    version?: string;
    website?: string;
    source?: string;
  };
  rawCss: string;
  importedCss: string;
  importedUrls: string[];
  extractedVars: Record<string, string>;
  error?: string;
}

function restoreThemeById(themeId: string): void {
  if (isVencordThemeId(themeId)) {
    const vc = getVencordThemeById(themeId);
    if (vc) {
      applyVencordThemeToDocument(vc);
      return;
    }
  }
  applyThemeToDocument(getThemeById(themeId));
}

export function ThemePickerModal({
  currentThemeId,
  initialTab = 'themes',
  onSelectTheme,
  onClose,
}: ThemePickerModalProps) {
  const [tab, setTab] = useState<'themes' | 'vencord' | 'download'>(initialTab);
  const [previewId, setPreviewId] = useState<string | null>(null);

  // Vencord themes state
  const [vencordThemes, setVencordThemes] = useState<VencordThemeEntry[]>(() =>
    getAllVencordThemes(),
  );
  const [vcUrl, setVcUrl] = useState('');
  const [vcLoading, setVcLoading] = useState(false);
  const [vcError, setVcError] = useState<string | null>(null);
  const [vcNotice, setVcNotice] = useState<string | null>(null);
  const [editingThemeId, setEditingThemeId] = useState<string | null>(null);
  const [editorName, setEditorName] = useState('');
  const [editorCss, setEditorCss] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // GitHub OAuth publisher state
  const [ghStatus, setGhStatus] = useState<GithubStatus | null>(null);
  const [ghConnecting, setGhConnecting] = useState(false);
  const [ghError, setGhError] = useState<string | null>(null);
  const [repoName, setRepoName] = useState('hilo-app');
  const [publicServerUrl, setPublicServerUrl] = useState('https://fkjdfiodfgjkdfg.ai.studio');
  const [isPrivate, setIsPrivate] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [publishResult, setPublishResult] = useState<{
    repoUrl: string;
    actionsUrl: string;
    releasesUrl: string;
    filesUploaded: number;
    updated?: boolean;
  } | null>(null);
  const [copiedCb, setCopiedCb] = useState(false);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const callbackUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '';

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const refreshGhStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/github/status', { credentials: 'include' });
      if (!resp.ok) return;
      const data = (await resp.json()) as GithubStatus;
      setGhStatus(data);
    } catch {
      // Ignore transient status error
    }
  }, []);

  useEffect(() => {
    if (tab === 'download') {
      void refreshGhStatus();
    }
  }, [tab, refreshGhStatus]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setGhConnecting(false);
        setGhError(null);
        void refreshGhStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setGhConnecting(false);
        setGhError(event.data?.error || 'No se pudo conectar GitHub.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [refreshGhStatus, stopPolling]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewId) restoreThemeById(currentThemeId);
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentThemeId, onClose, previewId]);

  const handleClose = () => {
    restoreThemeById(currentThemeId);
    onClose();
  };

  function upsertSavedVencordTheme(entry: VencordThemeEntry) {
    const saved = loadSavedVencordThemes();
    const idx = saved.findIndex((t) => t.id === entry.id);
    const next = idx >= 0 ? saved.map((t) => (t.id === entry.id ? entry : t)) : [...saved, entry];
    saveVencordThemes(next);
    setVencordThemes(getAllVencordThemes());
  }

  async function importThemeFromUrl(targetUrl: string, targetId?: string) {
    const cleanUrl = targetUrl.trim();
    if (!cleanUrl) {
      setVcError('Pega el enlace HTTPS de un tema .theme.css de Vencord o BetterDiscord.');
      return;
    }
    setVcError(null);
    setVcNotice(null);
    setVcLoading(true);
    try {
      const resp = await fetch(`/api/themes/fetch?url=${encodeURIComponent(cleanUrl)}`);
      const data = (await resp.json().catch(() => ({}))) as FetchedThemeResponse;
      if (!resp.ok || !data.rawCss) {
        throw new Error(data.error || 'No se pudo importar el tema desde esa URL.');
      }

      const isSkeuo = targetId === SKEUOCORD_THEME_ID || /skeuocord/i.test(cleanUrl);
      const id =
        targetId ||
        (isSkeuo
          ? SKEUOCORD_THEME_ID
          : `vencord:${(data.meta.name || 'tema')
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-|-$/g, '') || 'custom'}-${Date.now().toString(36)}`);
      const mergedVars = {
        ...data.extractedVars,
        ...extractCssVarsClient(data.rawCss),
      };
      const entry: VencordThemeEntry = {
        id,
        name: data.meta.name || (isSkeuo ? 'SkeuoCord' : 'Tema Vencord'),
        author: data.meta.author,
        description: data.meta.description,
        version: data.meta.version,
        website: data.meta.website,
        sourceUrl: data.url,
        css: data.rawCss,
        importedCss: data.importedCss,
        mode: 'dark',
        swatch: isSkeuo
          ? 'linear-gradient(180deg, rgb(88,88,88) 0%, rgb(29,29,29) 46%, rgb(12,13,14) 50%, rgb(43,46,52) 100%)'
          : buildVencordSwatch(mergedVars, 'dark'),
        isBuiltin: isSkeuo,
        presetKey: isSkeuo ? 'skeuocord' : undefined,
        extractedVars: mergedVars,
      };
      upsertSavedVencordTheme(entry);
      applyVencordThemeToDocument(entry);
      onSelectTheme(entry.id);
      setVcUrl('');
      setVcNotice(
        `Tema "${entry.name}" aplicado${
          data.importedUrls.length > 0
            ? ` (con ${data.importedUrls.length} archivo${data.importedUrls.length > 1 ? 's' : ''} @import incluido${data.importedUrls.length > 1 ? 's' : ''})`
            : ''
        }.`,
      );
    } catch (err) {
      setVcError(err instanceof Error ? err.message : 'No se pudo importar el tema.');
    } finally {
      setVcLoading(false);
    }
  }

  function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setVcError(null);
    setVcNotice(null);
    const reader = new FileReader();
    reader.onload = () => {
      const css = typeof reader.result === 'string' ? reader.result : '';
      if (!css.trim()) {
        setVcError('El archivo seleccionado está vacío.');
        return;
      }
      const meta = parseVencordMetaClient(css);
      const vars = extractCssVarsClient(css);
      const baseName = file.name.replace(/\.theme\.css$/i, '').replace(/\.css$/i, '');
      const entry: VencordThemeEntry = {
        id: `vencord:${baseName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'archivo'}-${Date.now().toString(36)}`,
        name: meta.name || baseName || 'Tema importado',
        author: meta.author,
        description: meta.description,
        version: meta.version,
        website: meta.website,
        css,
        mode: 'dark',
        swatch: buildVencordSwatch(vars, 'dark'),
        extractedVars: vars,
      };
      upsertSavedVencordTheme(entry);
      applyVencordThemeToDocument(entry);
      onSelectTheme(entry.id);
      setVcNotice(`Tema "${entry.name}" cargado desde ${file.name} y aplicado.`);
    };
    reader.onerror = () => setVcError('No se pudo leer el archivo CSS.');
    reader.readAsText(file);
  }

  function handleSaveEditorCss() {
    setVcError(null);
    setVcNotice(null);
    if (!editorCss.trim()) {
      setVcError('Escribe o pega CSS válido antes de guardar.');
      return;
    }
    const meta = parseVencordMetaClient(editorCss);
    const vars = extractCssVarsClient(editorCss);
    const existing = editingThemeId
      ? vencordThemes.find((t) => t.id === editingThemeId)
      : undefined;
    const isSkeuo = existing?.presetKey === 'skeuocord' || editingThemeId === SKEUOCORD_THEME_ID;
    const entry: VencordThemeEntry = {
      id:
        editingThemeId ||
        `vencord:${(editorName || meta.name || 'custom')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-') || 'custom'}-${Date.now().toString(36)}`,
      name: editorName.trim() || meta.name || existing?.name || 'Tema CSS personalizado',
      author: meta.author || existing?.author,
      description: meta.description || existing?.description,
      version: meta.version || existing?.version,
      website: meta.website || existing?.website,
      sourceUrl: existing?.sourceUrl,
      css: editorCss,
      importedCss: existing?.importedCss,
      mode: existing?.mode || 'dark',
      swatch: isSkeuo
        ? existing?.swatch ||
          'linear-gradient(180deg, rgb(88,88,88) 0%, rgb(29,29,29) 46%, rgb(12,13,14) 50%, rgb(43,46,52) 100%)'
        : buildVencordSwatch(vars, existing?.mode || 'dark'),
      isBuiltin: existing?.isBuiltin,
      presetKey: isSkeuo ? 'skeuocord' : existing?.presetKey,
      extractedVars: {
        ...(existing?.extractedVars || {}),
        ...vars,
      },
    };
    upsertSavedVencordTheme(entry);
    applyVencordThemeToDocument(entry);
    onSelectTheme(entry.id);
    setEditingThemeId(null);
    setEditorName('');
    setEditorCss('');
    setVcNotice(`Tema "${entry.name}" guardado y aplicado.`);
  }

  function handleDeleteVencordTheme(themeId: string) {
    const remaining = loadSavedVencordThemes().filter((t) => t.id !== themeId);
    saveVencordThemes(remaining);
    setVencordThemes(getAllVencordThemes());
    if (currentThemeId === themeId) {
      onSelectTheme('midnight');
    }
    setVcNotice('Tema eliminado.');
  }

  async function handleConnectGithub() {
    setGhError(null);
    setGhConnecting(true);
    const popup = window.open('about:blank', 'hilo_github_oauth', 'width=600,height=720');
    try {
      const resp = await fetch('/api/github/auth/url', { credentials: 'include' });
      const data = (await resp.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        throw new Error(data.error || 'No se pudo iniciar la conexión con GitHub.');
      }
      if (!popup || popup.closed) {
        window.location.href = data.url;
        return;
      }
      popup.location.href = data.url;
      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setGhConnecting(false);
        await refreshGhStatus();
      }, 500);
    } catch (err) {
      if (popup && !popup.closed) {
        popup.close();
      }
      setGhConnecting(false);
      setGhError(err instanceof Error ? err.message : 'Error de conexión.');
    }
  }

  async function handleDisconnectGithub() {
    setGhError(null);
    await fetch('/api/github/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
    setPublishResult(null);
    await refreshGhStatus();
  }

  async function handlePublishRepo() {
    setGhError(null);
    setPublishResult(null);
    setPublishing(true);
    try {
      const resp = await fetch('/api/github/publish', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoName: repoName.trim() || 'hilo-app',
          isPrivate,
          publicServerUrl: publicServerUrl.trim(),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        repoUrl?: string;
        actionsUrl?: string;
        releasesUrl?: string;
        filesUploaded?: number;
        updated?: boolean;
        error?: string;
      };
      if (resp.status === 401) {
        await refreshGhStatus();
      }
      if (!resp.ok || !data.repoUrl) {
        throw new Error(data.error || 'No se pudo subir Hilo a GitHub.');
      }
      setPublishResult({
        repoUrl: data.repoUrl,
        actionsUrl: data.actionsUrl || `${data.repoUrl}/actions`,
        releasesUrl: data.releasesUrl || `${data.repoUrl}/releases`,
        filesUploaded: data.filesUploaded ?? 0,
        updated: Boolean(data.updated),
      });
    } catch (err) {
      setGhError(err instanceof Error ? err.message : 'No se pudo subir Hilo a GitHub.');
    } finally {
      setPublishing(false);
    }
  }

  const skeuoTheme = vencordThemes.find((t) => t.id === SKEUOCORD_THEME_ID);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Apariencia y descargas"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="chat-scroll max-h-[90vh] w-full max-w-[660px] overflow-y-auto rounded-2xl border border-white/10 bg-[#232428] text-[#F2F3F5] shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab('themes')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                tab === 'themes'
                  ? 'bg-[#14B8A6] text-white'
                  : 'text-[#B5BAC1] hover:bg-white/10 hover:text-white'
              }`}
            >
              <Palette className="h-4 w-4" />
              <span>Temas gratis</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('vencord')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                tab === 'vencord'
                  ? 'bg-[#14B8A6] text-white'
                  : 'text-[#B5BAC1] hover:bg-white/10 hover:text-white'
              }`}
            >
              <Code2 className="h-4 w-4" />
              <span>Vencord / CSS</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('download')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                tab === 'download'
                  ? 'bg-[#14B8A6] text-white'
                  : 'text-[#B5BAC1] hover:bg-white/10 hover:text-white'
              }`}
            >
              <Download className="h-4 w-4" />
              <span>App (.exe / Móvil)</span>
            </button>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Cerrar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#949BA4] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {tab === 'themes' && (
          <div className="p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 font-display text-base font-bold">
                  <span>Temas de color y Vencord</span>
                  <Sparkles className="h-4 w-4 text-[#2DD4BF]" />
                </h3>
                <p className="text-xs text-[#949BA4]">
                  Todos los temas, degradados y temas Vencord (.theme.css) son 100% gratis.
                </p>
              </div>
              {previewId && previewId !== currentThemeId && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectTheme(previewId);
                    setPreviewId(null);
                  }}
                  className="rounded-lg bg-[#14B8A6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0D9488]"
                >
                  Aplicar vista previa
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
              {/* Featured default Vencord theme: SkeuoCord */}
              {skeuoTheme && (
                <button
                  type="button"
                  onClick={() => {
                    applyVencordThemeToDocument(skeuoTheme);
                    onSelectTheme(skeuoTheme.id);
                    setPreviewId(null);
                  }}
                  onMouseEnter={() => {
                    setPreviewId(skeuoTheme.id);
                    applyVencordThemeToDocument(skeuoTheme);
                  }}
                  onMouseLeave={() => {
                    setPreviewId(null);
                    restoreThemeById(currentThemeId);
                  }}
                  className={`group flex flex-col items-center gap-1.5 rounded-xl p-1.5 transition-all ${
                    currentThemeId === skeuoTheme.id
                      ? 'bg-white/10 ring-2 ring-[#4B9CE2]'
                      : previewId === skeuoTheme.id
                        ? 'bg-white/5 ring-1 ring-white/30'
                        : 'hover:bg-white/5'
                  }`}
                >
                  <div
                    className="relative h-14 w-full overflow-hidden rounded-xl border border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_2px_6px_rgba(0,0,0,0.6)]"
                    style={{ background: skeuoTheme.swatch }}
                  >
                    <span className="absolute left-1.5 top-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-[#93C5FD]">
                      VC
                    </span>
                    {currentThemeId === skeuoTheme.id && (
                      <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#4B9CE2] text-white shadow">
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <span className="w-full truncate text-center text-[11px] font-semibold text-[#F2F3F5]">
                    SkeuoCord
                  </span>
                </button>
              )}

              {/* Built-in Hilo Color Themes */}
              {COLOR_THEMES.map((theme) => {
                const selected = theme.id === currentThemeId;
                const previewing = theme.id === previewId;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => {
                      onSelectTheme(theme.id);
                      setPreviewId(null);
                    }}
                    onMouseEnter={() => {
                      setPreviewId(theme.id);
                      applyThemeToDocument(theme);
                    }}
                    onMouseLeave={() => {
                      setPreviewId(null);
                      restoreThemeById(currentThemeId);
                    }}
                    className={`group flex flex-col items-center gap-1.5 rounded-xl p-1.5 transition-all ${
                      selected
                        ? 'bg-white/10 ring-2 ring-[#2DD4BF]'
                        : previewing
                          ? 'bg-white/5 ring-1 ring-white/30'
                          : 'hover:bg-white/5'
                    }`}
                  >
                    <div
                      className="relative h-14 w-full overflow-hidden rounded-xl border border-white/15 shadow-inner"
                      style={{ background: theme.swatch }}
                    >
                      {selected && (
                        <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#14B8A6] text-white shadow">
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <span className="w-full truncate text-center text-[11px] font-medium text-[#DBDEE1]">
                      {theme.name}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex items-center justify-between rounded-xl border border-white/10 bg-[#1E1F22] px-3.5 py-2.5 text-xs">
              <span className="text-[#B5BAC1]">
                ¿Tienes un tema <code className="font-mono text-[#93C5FD]">.theme.css</code> de Vencord o BetterDiscord?
              </span>
              <button
                type="button"
                onClick={() => setTab('vencord')}
                className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1.5 font-semibold text-white hover:bg-white/20"
              >
                Importar tema
              </button>
            </div>
          </div>
        )}

        {tab === 'vencord' && (
          <div className="space-y-4 p-5">
            <div>
              <h3 className="font-display text-base font-bold">
                Temas de Vencord / BetterDiscord (.theme.css)
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#949BA4]">
                Compatible con variables de Discord (<code className="font-mono">--background-primary</code>, <code className="font-mono">--brand-experiment</code>, etc.), metadatos <code className="font-mono">@name</code>/<code className="font-mono">@author</code> y hojas <code className="font-mono">@import</code>. <strong>SkeuoCord</strong> ya viene incluido por defecto.
              </p>
            </div>

            {/* Import by URL or file */}
            <div className="space-y-2 rounded-2xl border border-white/10 bg-[#1E1F22] p-3.5">
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Link2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#949BA4]" />
                  <input
                    type="url"
                    value={vcUrl}
                    onChange={(e) => setVcUrl(e.target.value)}
                    placeholder="https://marda33.github.io/SkeuoCord/SkeuoCord.theme.css"
                    className="h-9 w-full rounded-lg bg-[#2B2D31] pl-8 pr-3 text-xs text-white placeholder:text-[#6D737C] focus:outline-none focus:ring-2 focus:ring-[#14B8A6]"
                  />
                </div>
                <button
                  type="button"
                  disabled={vcLoading}
                  onClick={() => void importThemeFromUrl(vcUrl)}
                  className="h-9 shrink-0 rounded-lg bg-[#14B8A6] px-3.5 text-xs font-semibold text-white hover:bg-[#0D9488] disabled:opacity-60"
                >
                  {vcLoading ? 'Importando…' : 'Importar URL'}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 px-3 text-xs font-medium text-[#DBDEE1] hover:bg-white/10"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Subir .theme.css</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".css,.theme.css,text/css"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => {
                    setEditingThemeId(null);
                    setEditorName('');
                    setEditorCss(
                      `/**\n * @name Mi Tema Vencord\n * @author Tú\n */\n:root {\n  --background-primary: #1a1b26;\n  --background-secondary: #16161e;\n  --background-tertiary: #0f0f14;\n  --text-normal: #c0caf5;\n  --brand-experiment: #7aa2f7;\n}`,
                    );
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 px-3 text-xs font-medium text-[#DBDEE1] hover:bg-white/10"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  <span>Pegar CSS nuevo</span>
                </button>
                {isVencordThemeId(currentThemeId) && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTheme('midnight');
                      setVcNotice('Volviste al tema base Hilo Oscuro.');
                    }}
                    className="ml-auto h-8 rounded-lg px-2.5 text-xs text-[#FCA5A5] hover:bg-red-500/15"
                  >
                    Restaurar tema normal
                  </button>
                )}
              </div>
            </div>

            {vcError && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/15 px-3 py-2 text-xs text-red-200">
                {vcError}
              </div>
            )}
            {vcNotice && (
              <div className="rounded-xl border border-[#22C55E]/30 bg-[#22C55E]/10 px-3 py-2 text-xs text-[#BBF7D0]">
                {vcNotice}
              </div>
            )}

            {/* CSS Editor when adding/editing a Vencord theme */}
            {editorCss !== '' && (
              <div className="space-y-2 rounded-2xl border border-[#14B8A6]/40 bg-[#1E1F22] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={editorName}
                    onChange={(e) => setEditorName(e.target.value)}
                    placeholder="Nombre del tema"
                    className="h-8 flex-1 rounded-lg bg-[#2B2D31] px-2.5 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-[#14B8A6]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setEditingThemeId(null);
                      setEditorName('');
                      setEditorCss('');
                    }}
                    className="h-8 rounded-lg px-2.5 text-xs text-[#949BA4] hover:text-white"
                  >
                    Cancelar
                  </button>
                </div>
                <textarea
                  rows={8}
                  value={editorCss}
                  onChange={(e) => setEditorCss(e.target.value)}
                  className="chat-scroll w-full rounded-lg bg-[#141518] p-2.5 font-mono text-[11px] leading-relaxed text-[#E5E7EB] focus:outline-none focus:ring-2 focus:ring-[#14B8A6]"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveEditorCss}
                    className="h-8 rounded-lg bg-[#14B8A6] px-3.5 text-xs font-semibold text-white hover:bg-[#0D9488]"
                  >
                    Guardar y aplicar
                  </button>
                </div>
              </div>
            )}

            {/* Installed Vencord Themes */}
            <div className="space-y-2">
              {vencordThemes.map((t) => {
                const active = currentThemeId === t.id;
                return (
                  <div
                    key={t.id}
                    className={`flex flex-col gap-3 rounded-2xl border p-3.5 sm:flex-row sm:items-center ${
                      active
                        ? 'border-[#4B9CE2] bg-[#4B9CE2]/10'
                        : 'border-white/10 bg-[#1E1F22]'
                    }`}
                  >
                    <div
                      className="h-12 w-12 shrink-0 rounded-xl border border-white/20 shadow-inner"
                      style={{ background: t.swatch }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-white">{t.name}</span>
                        {t.isBuiltin && (
                          <span className="rounded bg-[#4B9CE2]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[#93C5FD]">
                            Por defecto
                          </span>
                        )}
                        {t.version && (
                          <span className="text-[10px] text-[#949BA4]">v{t.version}</span>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-[#B5BAC1]">
                        {t.description || 'Tema compatible con Vencord / BetterDiscord'}
                      </p>
                      <p className="text-[10px] text-[#6D737C]">
                        {t.author ? `por ${t.author}` : 'Autor no especificado'}
                        {t.sourceUrl ? ' · Enlace conectado' : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          applyVencordThemeToDocument(t);
                          onSelectTheme(t.id);
                          setVcNotice(`Tema "${t.name}" aplicado.`);
                        }}
                        className={`h-8 rounded-lg px-3 text-xs font-semibold ${
                          active
                            ? 'bg-[#4B9CE2] text-white'
                            : 'bg-white/10 text-white hover:bg-white/20'
                        }`}
                      >
                        {active ? 'Activo' : 'Aplicar'}
                      </button>
                      {(t.sourceUrl || t.id === SKEUOCORD_THEME_ID) && (
                        <button
                          type="button"
                          disabled={vcLoading}
                          title="Actualizar CSS desde la URL original"
                          onClick={() =>
                            void importThemeFromUrl(t.sourceUrl || SKEUOCORD_URL, t.id)
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 text-[#B5BAC1] hover:bg-white/10 hover:text-white disabled:opacity-50"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${vcLoading ? 'animate-spin' : ''}`} />
                        </button>
                      )}
                      <button
                        type="button"
                        title="Editar variables CSS"
                        onClick={() => {
                          setEditingThemeId(t.id);
                          setEditorName(t.name);
                          setEditorCss(t.css);
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 text-[#B5BAC1] hover:bg-white/10 hover:text-white"
                      >
                        <Code2 className="h-3.5 w-3.5" />
                      </button>
                      {!t.isBuiltin && (
                        <button
                          type="button"
                          title="Eliminar tema"
                          onClick={() => handleDeleteVencordTheme(t.id)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 text-[#FCA5A5] hover:bg-red-500/20"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'download' && (
          <div className="space-y-4 p-5">
            <div>
              <h3 className="font-display text-base font-bold">
                Subir Hilo con GitHub OAuth y compilar (.exe / macOS / Android / iOS)
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#B5BAC1]">
                Conecta tu cuenta de GitHub aquí mismo: Hilo crea o actualiza el repositorio, sube el código automáticamente y lanza la compilación nativa para Windows, macOS, Android e iOS con el ícono oficial de Hilo.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-[#1E1F22] p-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Monitor className="h-4 w-4 text-[#2DD4BF]" />
                  <span>Windows (.exe) y macOS (.dmg)</span>
                </div>
                <p className="mt-1 text-[11px] text-[#949BA4]">
                  App nativa en Rust (Tauri v2) con ícono propio de Hilo, ligera y sin abrir el login de Google.
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#1E1F22] p-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Smartphone className="h-4 w-4 text-[#A78BFA]" />
                  <span>Android (.apk) e iOS (.zip)</span>
                </div>
                <p className="mt-1 text-[11px] text-[#949BA4]">
                  Capacitor nativo para móvil. Usa "Configurar servidor" dentro de la app con tu URL pública de Hilo.
                </p>
              </div>
            </div>

            {ghError && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/15 px-3.5 py-2.5 text-xs text-red-200">
                {ghError}
              </div>
            )}

            {/* GitHub OAuth Connection & One-click publisher */}
            <div className="space-y-3 rounded-2xl border border-white/10 bg-[#1E1F22] p-4">
              {ghStatus?.connected ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      {ghStatus.avatarUrl && (
                        <img
                          src={ghStatus.avatarUrl}
                          alt=""
                          className="h-8 w-8 rounded-full"
                        />
                      )}
                      <div>
                        <p className="text-xs font-semibold text-white">
                          Conectado como @{ghStatus.login}
                        </p>
                        <p className="text-[11px] text-[#4ADE80]">
                          Listo para crear repo y subir Hilo
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDisconnectGithub()}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/15 px-2.5 text-xs text-[#B5BAC1] hover:bg-white/10 hover:text-white"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Desconectar</span>
                    </button>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={repoName}
                      onChange={(e) => setRepoName(e.target.value)}
                      placeholder="Nombre del repo (ej: hilo-app)"
                      className="h-9 flex-1 rounded-lg bg-[#2B2D31] px-3 font-mono text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#14B8A6]"
                    />
                    <label className="flex items-center gap-1.5 text-xs text-[#E5E7EB]">
                      <input
                        type="checkbox"
                        checked={isPrivate}
                        onChange={(e) => setIsPrivate(e.target.checked)}
                        className="accent-[#14B8A6]"
                      />
                      <span>Privado</span>
                    </label>
                  </div>

                  <div className="space-y-1">
                    <input
                      type="url"
                      value={publicServerUrl}
                      onChange={(e) => setPublicServerUrl(e.target.value)}
                      placeholder="Enlace público gratis de Hilo (opcional, ej: https://hilo-xxx.run.app)"
                      className="h-9 w-full rounded-lg bg-[#2B2D31] px-3 text-xs text-white placeholder:text-[#8E9297] focus:outline-none focus:ring-2 focus:ring-[#14B8A6]"
                    />
                    <p className="text-[11px] text-[#949BA4]">
                      Si ya publicaste Hilo gratis (botón Publish en AI Studio), pega aquí el enlace para que el .exe y el .apk ya vengan conectados.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={publishing}
                    onClick={() => void handlePublishRepo()}
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#14B8A6] text-xs font-semibold text-white hover:bg-[#0D9488] disabled:opacity-50"
                  >
                    <Rocket className="h-4 w-4" />
                    <span>
                      {publishing
                        ? 'Subiendo archivos a GitHub…'
                        : 'Subir o actualizar repositorio en GitHub'}
                    </span>
                  </button>

                  {publishResult && (
                    <div className="space-y-2 rounded-xl border border-[#22C55E]/35 bg-[#22C55E]/10 p-3 text-xs text-[#DCFCE7]">
                      <p className="font-semibold">
                        ✓ {publishResult.updated ? 'Repositorio actualizado' : 'Repositorio creado'} ({publishResult.filesUploaded} archivos). La compilación ya empezó.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={publishResult.repoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 font-semibold hover:bg-white/25"
                        >
                          <span>Repositorio</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        <a
                          href={publishResult.actionsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 font-semibold hover:bg-white/25"
                        >
                          <span>Ver compilación</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        <a
                          href={publishResult.releasesUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-[#14B8A6] px-2.5 py-1.5 font-semibold text-white hover:bg-[#0D9488]"
                        >
                          <span>Descargar apps</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={ghConnecting || ghStatus?.configured === false}
                    onClick={() => void handleConnectGithub()}
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-white text-xs font-bold text-[#111827] hover:bg-[#E5E7EB] disabled:opacity-50"
                  >
                    <Rocket className="h-4 w-4" />
                    <span>
                      {ghConnecting
                        ? 'Esperando autorización de GitHub…'
                        : 'Conectar con GitHub OAuth'}
                    </span>
                  </button>

                  {ghStatus?.configured === false && (
                    <div className="space-y-1.5 rounded-xl border border-[#F59E0B]/35 bg-[#F59E0B]/10 p-3 text-[11px] text-[#FEF3C7]">
                      <p className="font-semibold">
                        Configura GitHub OAuth una sola vez para activar este botón:
                      </p>
                      <ol className="list-decimal space-y-1 pl-4">
                        <li>
                          En GitHub abre <strong>Settings → Developer settings → OAuth Apps → New OAuth App</strong>.
                        </li>
                        <li>
                          En <strong>Authorization callback URL</strong> pega esta dirección:
                        </li>
                      </ol>
                      <div className="flex items-center gap-1.5 rounded-lg bg-black/30 px-2 py-1.5">
                        <code className="flex-1 truncate font-mono text-[10px] text-[#93C5FD]">
                          {callbackUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(callbackUrl).catch(() => {});
                            setCopiedCb(true);
                            window.setTimeout(() => setCopiedCb(false), 1400);
                          }}
                          className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] hover:bg-white/20"
                        >
                          {copiedCb ? <Check className="h-3 w-3 text-[#4ADE80]" /> : <Copy className="h-3 w-3" />}
                        </button>
                      </div>
                      <p>
                        Luego guarda <code className="font-mono">GITHUB_CLIENT_ID</code> y{' '}
                        <code className="font-mono">GITHUB_CLIENT_SECRET</code> en{' '}
                        <strong>AI Studio → Secretos</strong>.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
