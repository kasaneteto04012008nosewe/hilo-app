import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowLeft, Heart, Link2, Search, TrendingUp, Upload, X } from 'lucide-react';
import { apiFetch, uploadMediaFile } from '../lib/api.ts';
import type { FavoriteGif, GifItem } from '../lib/types.ts';

interface GifPickerProps {
  onSelectGif: (gif: { url: string; title: string }) => void;
  onClose: () => void;
}

const CATEGORIES = [
  { key: '__trending__', label: 'GIFs populares', bg: 'from-[#0F766E] to-[#134E4A]', trending: true },
  { key: 'hello', label: 'hello', bg: 'from-[#334155] to-[#1E293B]' },
  { key: 'lol', label: 'lol', bg: 'from-[#3F3F46] to-[#18181B]' },
  { key: 'love', label: 'love', bg: 'from-[#9D174D] to-[#500724]' },
  { key: 'happy birthday', label: 'happy birthday', bg: 'from-[#4338CA] to-[#1E1B4B]' },
  { key: 'dance', label: 'baile', bg: 'from-[#0E7490] to-[#164E63]' },
  { key: 'applause', label: 'aplausos', bg: 'from-[#B45309] to-[#451A03]' },
  { key: 'cat', label: 'gatos', bg: 'from-[#4D7C0F] to-[#1A2E05]' },
];

export function GifPicker({ onSelectGif, onClose }: GifPickerProps) {
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'categories' | 'results' | 'favorites'>('categories');
  const [results, setResults] = useState<GifItem[]>([]);
  const [favorites, setFavorites] = useState<FavoriteGif[]>([]);
  const [provider, setProvider] = useState<string | null>(null);
  const [configured, setConfigured] = useState<boolean>(true);
  const [loading, setLoading] = useState(false);

  const [pasteUrl, setPasteUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void apiFetch<{ favorites: FavoriteGif[] }>('/api/gifs/favorites')
      .then((res) => setFavorites(res.favorites))
      .catch(() => {});
  }, []);

  async function runSearch(term: string) {
    setLoading(true);
    setError(null);
    setView('results');
    try {
      const apiQuery = term === '__trending__' ? '' : term;
      const res = await apiFetch<{
        provider: string | null;
        configured: boolean;
        results: GifItem[];
      }>(`/api/gifs?q=${encodeURIComponent(apiQuery)}`);
      setProvider(res.provider);
      setConfigured(res.configured);
      setResults(res.results);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al buscar GIFs.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) return;
    const timer = window.setTimeout(() => void runSearch(trimmed), 320);
    return () => window.clearTimeout(timer);
  }, [query]);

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
      onSelectGif({ url: up.url, title: up.name });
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
    onSelectGif({ url: cleaned, title: 'GIF' });
    onClose();
  }

  return (
    <div className="flex h-[440px] w-[340px] sm:w-[400px] flex-col overflow-hidden rounded-2xl border border-[#3F4147] bg-[#2B2D31] text-[#F2F3F5] shadow-2xl">
      {/* Top Search Bar (matching screenshot 3!) */}
      <div className="flex items-center gap-2 border-b border-[#1E1F22] p-3">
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
            placeholder={provider ? `Buscar en ${provider}...` : 'Buscar GIFs...'}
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

      {/* Body */}
      <div className="chat-scroll flex-1 overflow-y-auto p-3">
        {error && (
          <div className="mb-3 rounded-lg bg-[#450A0A]/50 px-3 py-2 text-xs text-[#FCA5A5]">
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
            <div className="rounded-xl border border-[#3F4147] bg-[#1E1F22] p-3 space-y-2.5">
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
            <div className="flex h-full flex-col items-center justify-center text-center px-4">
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
                      void handleToggleFav({ url: fav.url, previewUrl: fav.previewUrl || fav.url, title: fav.title })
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
          loading ? (
            <div className="grid grid-cols-2 gap-2">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-28 animate-pulse rounded-lg bg-[#1E1F22]" />
              ))}
            </div>
          ) : !configured ? (
            <div className="flex h-full flex-col items-center justify-center px-5 text-center">
              <p className="font-display text-sm font-bold text-white">
                Catálogo externo sin conectar aún
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#B5BAC1]">
                Para activar la búsqueda en vivo de GIFs, añade{' '}
                <span className="font-mono text-[#2DD4BF]">KLIPY_API_KEY</span>,{' '}
                <span className="font-mono text-[#2DD4BF]">GIPHY_API_KEY</span> o{' '}
                <span className="font-mono text-[#2DD4BF]">TENOR_API_KEY</span> en Secrets. Mientras tanto puedes subir GIFs o pegar enlaces desde el inicio.
              </p>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 text-xs font-semibold text-white hover:bg-[#115E59]"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Subir GIF ahora</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/gif,image/webp"
                onChange={handleUploadGif}
                className="hidden"
              />
            </div>
          ) : results.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <p className="text-sm text-[#B5BAC1]">Sin resultados para "{query}"</p>
            </div>
          ) : (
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
          )
        )}
      </div>
    </div>
  );
}
