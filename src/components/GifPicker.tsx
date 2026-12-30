import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  FolderSearch,
  Globe,
  Heart,
  Link2,
  Search,
  ShieldAlert,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, isNativeApp, uploadMediaFile } from '../lib/api.ts';
import type { FavoriteGif, GifItem } from '../lib/types.ts';

interface GifPickerProps {
  onSelectGif: (gif: { url: string; title: string }) => void;
  onClose: () => void;
}

type GifSearchMode = 'auto' | 'local' | 'klipy';

interface GifSearchResponse {
  provider: string | null;
  source?: 'external' | 'local';
  fallbackUsed?: boolean;
  fallbackReason?: string;
  rateLimited?: boolean;
  configured: boolean;
  hasMore?: boolean;
  results: Array<GifItem & { source?: 'favorite' | 'chat' | 'catalog' }>;
}

const CATEGORIES = [
  { key: '__trending__', label: 'GIFs populares', bg: 'from-[#0F766E] to-[#134E4A]', trending: true },
  { key: 'hola', label: 'hola', bg: 'from-[#334155] to-[#1E293B]' },
  { key: 'risa', label: 'risa / lol', bg: 'from-[#3F3F46] to-[#18181B]' },
  { key: 'amor', label: 'amor', bg: 'from-[#9D174D] to-[#500724]' },
  { key: 'fiesta', label: 'fiesta', bg: 'from-[#4338CA] to-[#1E1B4B]' },
  { key: 'baile', label: 'baile', bg: 'from-[#0E7490] to-[#164E63]' },
  { key: 'aplausos', label: 'aplausos', bg: 'from-[#B45309] to-[#451A03]' },
  { key: 'gato', label: 'gatos', bg: 'from-[#4D7C0F] to-[#1A2E05]' },
  { key: 'perro', label: 'perros', bg: 'from-[#9A3412] to-[#431407]' },
  { key: 'anime', label: 'anime', bg: 'from-[#6D28D9] to-[#2E1065]' },
  { key: 'gaming', label: 'gaming', bg: 'from-[#0369A1] to-[#082F49]' },
];

export function GifPicker({ onSelectGif, onClose }: GifPickerProps) {
  const compiledApp = isNativeApp();

  // Compiled app stays completely seamless in 'auto' mode; web preview exposes mode & failover visibility
  const [mode, setMode] = useState<GifSearchMode>('auto');
  const [simulateLimit, setSimulateLimit] = useState(false);

  const [query, setQuery] = useState('');
  const [view, setView] = useState<'categories' | 'results' | 'favorites'>('categories');

  const [results, setResults] = useState<GifSearchResponse['results']>([]);
  const [favorites, setFavorites] = useState<FavoriteGif[]>([]);
  const [resultSource, setResultSource] = useState<'external' | 'local' | null>(null);
  const [resultProvider, setResultProvider] = useState<string | null>(null);
  const [fallbackUsed, setFallbackUsed] = useState(false);
  const [fallbackReason, setFallbackReason] = useState<string | undefined>(undefined);
  const [configured, setConfigured] = useState(true);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const [uploadTitle, setUploadTitle] = useState('');
  const [pasteUrl, setPasteUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const skipNextDebounceRef = useRef(false);
  const lastTermRef = useRef('__trending__');

  useEffect(() => {
    void apiFetch<{ favorites: FavoriteGif[] }>('/api/gifs/favorites')
      .then((res) => setFavorites(res.favorites))
      .catch(() => {});
  }, []);

  async function runSearch(
    term: string,
    overrideMode?: GifSearchMode,
    overrideSim?: boolean,
    nextPage = 1,
    append = false,
  ) {
    const activeMode = compiledApp ? 'auto' : overrideMode ?? mode;
    const activeSim = compiledApp ? false : overrideSim ?? simulateLimit;
    lastTermRef.current = term;

    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
      setPage(1);
    }
    setError(null);
    setView('results');
    try {
      const apiQuery = term === '__trending__' ? '' : term;
      const params = new URLSearchParams({
        q: apiQuery,
        mode: activeMode,
        page: String(nextPage),
      });
      if (activeSim) {
        params.set('simulateLimit', '1');
      }
      const res = await apiFetch<GifSearchResponse>(`/api/gifs?${params.toString()}`);
      setResultProvider(res.provider);
      setResultSource(res.source ?? (res.provider === 'Local' ? 'local' : 'external'));
      setFallbackUsed(Boolean(res.fallbackUsed));
      setFallbackReason(res.fallbackReason);
      setConfigured(res.configured);
      setHasMore(Boolean(res.hasMore));
      setPage(nextPage);
      if (append) {
        setResults((prev) => {
          const seen = new Set(prev.map((x) => x.url));
          const merged = [...prev];
          for (const item of res.results) {
            if (!seen.has(item.url)) {
              seen.add(item.url);
              merged.push(item);
            }
          }
          return merged;
        });
      } else {
        setResults(res.results);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al buscar GIFs.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    if (skipNextDebounceRef.current) {
      skipNextDebounceRef.current = false;
      return;
    }
    const trimmed = query.trim();
    if (!trimmed) return;
    const timer = window.setTimeout(() => {
      void runSearch(trimmed);
    }, 260);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, mode, simulateLimit]);

  const favUrls = new Set(favorites.map((f) => f.url));

  async function handleToggleFav(item: { url: string; previewUrl?: string; title: string }) {
    try {
      const res = await apiFetch<{ saved: boolean; favorites: FavoriteGif[] }>(
        '/api/gifs/favorites',
        {
          method: 'POST',
          body: JSON.stringify(item),
        },
      );
      setFavorites(res.favorites);
    } catch {
      // Ignore favorite error.
    }
  }

  async function handleUploadGif(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const up = await uploadMediaFile(file);
      if (up.type !== 'gif' && up.type !== 'image') {
        throw new Error('Selecciona un archivo GIF o WebP animado.');
      }
      const label = uploadTitle.trim() || up.name.replace(/\.[^.]+$/, '') || 'GIF';
      if (!favUrls.has(up.url)) {
        void handleToggleFav({ url: up.url, previewUrl: up.url, title: label });
      }
      setUploadTitle('');
      onSelectGif({ url: up.url, title: label });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir el GIF.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  function handlePasteSend(e: FormEvent) {
    e.preventDefault();
    const cleaned = pasteUrl.trim();
    if (!cleaned.startsWith('https://')) {
      setError('Pega un enlace que empiece con https://');
      return;
    }
    const label = uploadTitle.trim() || 'GIF';
    if (!favUrls.has(cleaned)) {
      void handleToggleFav({ url: cleaned, previewUrl: cleaned, title: label });
    }
    setUploadTitle('');
    setPasteUrl('');
    onSelectGif({ url: cleaned, title: label });
    onClose();
  }

  const placeholderText = compiledApp
    ? 'Busca GIFs de Klipy'
    : mode === 'local'
      ? 'Buscar en catálogo local (sin límite)...'
      : 'Busca GIFs de Klipy';

  return (
    <div className="flex h-[470px] w-[340px] sm:w-[410px] flex-col overflow-hidden rounded-2xl border border-[#3F4147] bg-[#2B2D31] text-[#F2F3F5] shadow-2xl">
      {/* Top Search Bar */}
      <div className="border-b border-[#1E1F22] p-3 space-y-2">
        <div className="flex items-center gap-2">
          {view !== 'categories' && (
            <button
              type="button"
              onClick={() => {
                setView('categories');
                setQuery('');
                setError(null);
              }}
              aria-label="Volver a categorías"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#B5BAC1] hover:bg-[#35373C] hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#949BA4]" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (!e.target.value.trim()) setView('categories');
              }}
              placeholder={placeholderText}
              className="h-10 w-full rounded-xl border border-[#3F4147] bg-[#1E1F22] pl-9 pr-3 text-sm text-[#F2F3F5] placeholder:text-[#949BA4] focus:border-[#14B8A6] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar GIFs"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#B5BAC1] hover:bg-[#35373C] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Preview-only mode switcher & limit test toggle (hidden in compiled app!) */}
        {!compiledApp && (
          <div className="space-y-1.5">
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#1E1F22] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('auto');
                  if (view === 'results') void runSearch(query || '__trending__', 'auto', simulateLimit);
                }}
                className={`flex h-7 items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition-colors ${
                  mode === 'auto'
                    ? 'bg-[#0F766E] text-white'
                    : 'text-[#B5BAC1] hover:text-white'
                }`}
              >
                <span>Auto (Klipy→Local)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('klipy');
                  if (view === 'results') void runSearch(query || '__trending__', 'klipy', simulateLimit);
                }}
                className={`flex h-7 items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition-colors ${
                  mode === 'klipy'
                    ? 'bg-[#35373C] text-white'
                    : 'text-[#B5BAC1] hover:text-white'
                }`}
              >
                <Globe className="h-3 w-3" />
                <span>Solo Klipy</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('local');
                  void runSearch(query || '__trending__', 'local', false);
                }}
                className={`flex h-7 items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition-colors ${
                  mode === 'local'
                    ? 'bg-[#0F766E] text-white'
                    : 'text-[#B5BAC1] hover:text-white'
                }`}
              >
                <FolderSearch className="h-3 w-3" />
                <span>Solo Local</span>
              </button>
            </div>
            {mode !== 'local' && (
              <label className="flex items-center justify-between rounded-lg bg-[#1E1F22]/70 px-2.5 py-1 text-[11px] text-[#B5BAC1] cursor-pointer">
                <span>Simular límite de Klipy (probar fallback local)</span>
                <input
                  type="checkbox"
                  checked={simulateLimit}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setSimulateLimit(next);
                    if (view === 'results') void runSearch(query || '__trending__', mode, next);
                  }}
                  className="accent-[#F59E0B]"
                />
              </label>
            )}
          </div>
        )}
      </div>

      {/* Body */}
      <div className="chat-scroll flex-1 overflow-y-auto p-3 space-y-3">
        {error && (
          <div className="rounded-lg bg-[#450A0A]/50 px-3 py-2 text-xs text-[#FCA5A5]">
            {error}
          </div>
        )}

        {view === 'categories' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              {/* Favoritos tile */}
              <button
                type="button"
                onClick={() => setView('favorites')}
                className="relative flex h-24 items-center justify-center overflow-hidden rounded-xl border border-[#3F4147] bg-gradient-to-br from-[#2563EB] to-[#1E3A8A] font-display text-sm font-bold text-white transition-transform hover:scale-[1.02]"
              >
                {favorites[0]?.previewUrl && (
                  <img
                    src={favorites[0].previewUrl}
                    alt="Favoritos"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 h-full w-full object-cover opacity-40"
                  />
                )}
                <span className="relative flex items-center gap-1.5 drop-shadow">
                  <Heart className="h-4 w-4 fill-white" />
                  <span>Favoritos ({favorites.length})</span>
                </span>
              </button>

              {CATEGORIES.map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => {
                    if (cat.trending) {
                      void runSearch('__trending__');
                    } else {
                      skipNextDebounceRef.current = true;
                      setQuery(cat.label);
                      void runSearch(cat.key);
                    }
                  }}
                  className={`relative flex h-24 items-center justify-center overflow-hidden rounded-xl border border-[#3F4147] bg-gradient-to-br ${cat.bg} font-display text-sm font-bold text-white transition-transform hover:scale-[1.02]`}
                >
                  <span className="relative flex items-center gap-1.5 drop-shadow">
                    {cat.trending && <TrendingUp className="h-4 w-4" />}
                    <span>{cat.label}</span>
                  </span>
                </button>
              ))}
            </div>

            {/* Direct Upload GIF or Paste HTTPS URL */}
            <div className="rounded-xl border border-[#3F4147] bg-[#1E1F22] p-3 space-y-2">
              <input
                type="text"
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="Título opcional (para buscarlo luego)"
                maxLength={80}
                className="h-8 w-full rounded-lg bg-[#2B2D31] px-2.5 text-xs text-white placeholder:text-[#949BA4] focus:outline-none focus:ring-1 focus:ring-[#14B8A6]"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{uploading ? 'Subiendo GIF...' : 'Subir GIF desde tu equipo'}</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/gif,image/webp"
                onChange={handleUploadGif}
                className="hidden"
              />
              <form onSubmit={handlePasteSend} className="flex gap-1.5">
                <div className="relative flex-1">
                  <Link2 className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#949BA4]" />
                  <input
                    type="url"
                    value={pasteUrl}
                    onChange={(e) => setPasteUrl(e.target.value)}
                    placeholder="O pega enlace https://...gif"
                    className="h-8 w-full rounded-lg bg-[#2B2D31] pl-7 pr-2 text-xs text-white placeholder:text-[#949BA4] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="h-8 rounded-lg bg-[#35373C] px-2.5 text-xs font-semibold text-white hover:bg-[#404249]"
                >
                  Enviar
                </button>
              </form>
            </div>
          </div>
        )}

        {view === 'favorites' && (
          favorites.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-4 text-center">
              <Heart className="mb-2 h-8 w-8 text-[#949BA4]" />
              <p className="text-sm font-semibold">Aún no tienes GIFs favoritos</p>
              <p className="mt-1 text-xs text-[#949BA4]">
                Pulsa el corazón en cualquier GIF de un chat o del buscador para guardarlo aquí.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {favorites.map((fav) => (
                <div key={fav.id} className="group relative overflow-hidden rounded-lg bg-[#1E1F22]">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectGif({ url: fav.url, title: fav.title });
                      onClose();
                    }}
                    className="block w-full"
                  >
                    <img
                      src={fav.previewUrl || fav.url}
                      alt={fav.title}
                      referrerPolicy="no-referrer"
                      className="h-28 w-full object-cover"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleToggleFav({
                        url: fav.url,
                        previewUrl: fav.previewUrl || fav.url,
                        title: fav.title,
                      })
                    }
                    aria-label="Quitar de favoritos"
                    className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-[#FB7185]"
                  >
                    <Heart className="h-3.5 w-3.5 fill-current" />
                  </button>
                </div>
              ))}
            </div>
          )
        )}

        {view === 'results' && (
          <>
            {/* Preview-only live source comparison banner (invisible in compiled app) */}
            {!compiledApp && !loading && resultSource && (
              <div
                className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                  fallbackUsed
                    ? 'border border-[#F59E0B]/35 bg-[#F59E0B]/15 text-[#FDE68A]'
                    : resultSource === 'local'
                      ? 'border border-[#14B8A6]/35 bg-[#14B8A6]/15 text-[#99F6E4]'
                      : 'border border-[#60A5FA]/35 bg-[#3B82F6]/15 text-[#BFDBFE]'
                }`}
              >
                {fallbackUsed ? (
                  <>
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {fallbackReason === 'simulated'
                        ? 'Simulación: Klipy sin cuota → usando catálogo Local'
                        : 'Klipy sin respuesta/límite → usando catálogo Local automáticamente'}
                    </span>
                  </>
                ) : resultSource === 'local' ? (
                  <>
                    <FolderSearch className="h-3.5 w-3.5 shrink-0" />
                    <span>Catálogo Local ({results.length}) · Sin límites de API</span>
                  </>
                ) : (
                  <>
                    <Globe className="h-3.5 w-3.5 shrink-0" />
                    <span>API en vivo: {resultProvider || 'KLIPY'} ({results.length})</span>
                  </>
                )}
              </div>
            )}

            {loading ? (
              <div className="grid grid-cols-2 gap-2">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="h-28 animate-pulse rounded-lg bg-[#1E1F22]" />
                ))}
              </div>
            ) : !configured && !compiledApp && mode === 'klipy' ? (
              <div className="flex h-full flex-col items-center justify-center px-5 text-center">
                <p className="font-display text-sm font-bold text-white">
                  Catálogo externo sin conectar o limitado
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#B5BAC1]">
                  En modo <strong>Auto (Klipy→Local)</strong> o <strong>Solo Local</strong> nunca te quedarás sin GIFs.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setMode('local');
                    void runSearch(query || '__trending__', 'local', false);
                  }}
                  className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 text-xs font-semibold text-white hover:bg-[#115E59]"
                >
                  <FolderSearch className="h-3.5 w-3.5" />
                  <span>Usar búsqueda local</span>
                </button>
              </div>
            ) : results.length === 0 ? (
              <div className="flex h-48 flex-col items-center justify-center text-center px-4">
                <p className="text-sm font-semibold text-[#E5E7EB]">
                  {simulateLimit && mode === 'klipy'
                    ? 'Klipy bloqueado por simulación de límite'
                    : `Sin resultados para "${query}"`}
                </p>
                {simulateLimit && mode === 'klipy' && (
                  <p className="mt-1 text-xs text-[#949BA4]">
                    Cambia a <strong>Auto (Klipy→Local)</strong> para ver cómo entra la búsqueda local automáticamente.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  {results.map((item) => {
                    const isFav = favUrls.has(item.url);
                    return (
                      <div key={item.id} className="group relative overflow-hidden rounded-lg bg-[#1E1F22]">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectGif({ url: item.url, title: item.title });
                            onClose();
                          }}
                          className="block w-full"
                        >
                          <img
                            src={item.previewUrl}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="h-28 w-full object-cover"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleFav(item)}
                          aria-label={isFav ? 'Quitar de favoritos' : 'Guardar en favoritos'}
                          className={`absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 transition-opacity ${
                            isFav ? 'text-[#FB7185] opacity-100' : 'text-white opacity-0 group-hover:opacity-100'
                          }`}
                        >
                          <Heart className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`} />
                        </button>
                      </div>
                    );
                  })}
                </div>
                {hasMore && (
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() =>
                      void runSearch(lastTermRef.current, undefined, undefined, page + 1, true)
                    }
                    className="flex h-9 w-full items-center justify-center rounded-lg border border-[#3F4147] bg-[#1E1F22] text-xs font-semibold text-[#E5E7EB] hover:bg-[#35373C] disabled:opacity-60"
                  >
                    {loadingMore ? 'Cargando más GIFs...' : 'Cargar más GIFs'}
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>

      <div className="flex items-center justify-end border-t border-[#1E1F22] bg-[#232428] px-3 py-1.5">
        <span className="text-[10px] font-medium tracking-wide text-[#949BA4]">
          Powered by <span className="font-semibold text-[#CBD5E1]">Klipy</span>
        </span>
      </div>
    </div>
  );
}
