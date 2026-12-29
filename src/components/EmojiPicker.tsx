import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import rawEmojis from 'emojibase-data/es/compact.json';
import { Plus, Search, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { apiFetch, uploadMediaFile } from '../lib/api.ts';
import type { CustomEmoji } from '../lib/types.ts';
import { CustomEmojiImg } from './SafeMedia.tsx';

interface CompactEmoji {
  unicode: string;
  label: string;
  group?: number;
  tags?: string[];
}

const ALL_EMOJIS: CompactEmoji[] = (rawEmojis as CompactEmoji[]).filter(
  (e) => e.group !== undefined && e.group !== 2 && e.unicode,
);

const GROUPS: Array<{ id: number; label: string; icon: string }> = [
  { id: 0, label: 'Emoticonos', icon: '😀' },
  { id: 1, label: 'Personas', icon: '👋' },
  { id: 3, label: 'Animales', icon: '🐱' },
  { id: 4, label: 'Comida', icon: '🍕' },
  { id: 5, label: 'Viajes', icon: '✈️' },
  { id: 6, label: 'Actividades', icon: '⚽' },
  { id: 7, label: 'Objetos', icon: '💡' },
  { id: 8, label: 'Símbolos', icon: '❤️' },
  { id: 9, label: 'Banderas', icon: '🏳️' },
];

const RECENTS_KEY = 'hilo_recent_emojis';

function loadRecents(): string[] {
  try {
    const raw = localStorage.getItem(RECENTS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string').slice(0, 24) : [];
  } catch {
    return [];
  }
}

function saveRecent(value: string) {
  try {
    const prev = loadRecents().filter((x) => x !== value);
    localStorage.setItem(RECENTS_KEY, JSON.stringify([value, ...prev].slice(0, 24)));
  } catch {
    // Ignore storage error.
  }
}

interface EmojiPickerProps {
  customEmojis: CustomEmoji[];
  currentUserId: number;
  mode?: 'insert' | 'react';
  onSelectUnicode: (emoji: string) => void;
  onSelectCustom: (emoji: CustomEmoji) => void;
  onEmojiCreated: (emoji: CustomEmoji) => void;
  onEmojiDeleted: (emojiId: number) => void;
  onClose: () => void;
}

export function EmojiPicker({
  customEmojis,
  currentUserId,
  mode = 'insert',
  onSelectUnicode,
  onSelectCustom,
  onEmojiCreated,
  onEmojiDeleted,
  onClose,
}: EmojiPickerProps) {
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'custom' | 'recents' | number>(
    customEmojis.length > 0 ? 'custom' : 0,
  );
  const [showCreator, setShowCreator] = useState(false);

  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState<string | null>(null);
  const [newAnimated, setNewAnimated] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const recents = useMemo(() => loadRecents(), []);

  const filteredUnicode = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) {
      if (activeTab === 'recents' || activeTab === 'custom') return [];
      return ALL_EMOJIS.filter((e) => e.group === activeTab);
    }
    return ALL_EMOJIS.filter(
      (e) =>
        e.label.toLowerCase().includes(q) ||
        e.tags?.some((t) => t.toLowerCase().includes(q)),
    ).slice(0, 160);
  }, [search, activeTab]);

  const filteredCustom = useMemo(() => {
    const q = search.trim().replace(/^:+|:+$/g, '').toLowerCase();
    if (!q) return customEmojis;
    return customEmojis.filter(
      (e) =>
        e.name.includes(q) ||
        e.shortcode.toLowerCase().includes(q) ||
        e.creatorUsername.toLowerCase().includes(q),
    );
  }, [customEmojis, search]);

  async function handleUploadEmojiFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const up = await uploadMediaFile(file);
      if (up.type === 'video') {
        throw new Error('Para emojis usa PNG, JPG, WebP o GIF animado.');
      }
      setNewUrl(up.url);
      setNewAnimated(up.animated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir la imagen.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleCreateEmoji(e: FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newUrl) {
      setError('Ponle nombre y sube una imagen o GIF.');
      return;
    }
    setError(null);
    setCreating(true);
    try {
      const res = await apiFetch<{ emoji: CustomEmoji }>('/api/emojis', {
        method: 'POST',
        body: JSON.stringify({
          name: newName,
          imageUrl: newUrl,
          animated: newAnimated,
        }),
      });
      onEmojiCreated(res.emoji);
      setNewName('');
      setNewUrl(null);
      setNewAnimated(false);
      setShowCreator(false);
      setActiveTab('custom');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el emoji.');
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteCustom(id: number) {
    try {
      await apiFetch(`/api/emojis/${id}`, { method: 'DELETE' });
      onEmojiDeleted(id);
    } catch {
      // Ignore error.
    }
  }

  const pickUnicode = (u: string) => {
    saveRecent(u);
    onSelectUnicode(u);
    if (mode === 'react') onClose();
  };

  const pickCustom = (ce: CustomEmoji) => {
    onSelectCustom(ce);
    if (mode === 'react') onClose();
  };

  return (
    <div className="flex h-[420px] w-[340px] sm:w-[368px] flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] dark:border-[#3F4147] bg-white dark:bg-[#2B2D31] shadow-2xl">
      {/* Search Header */}
      <div className="flex items-center gap-2 border-b border-[#E5E7EB] dark:border-[#1E1F22] p-2.5">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]" />
          <input
            type="text"
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar emojis..."
            className="h-9 w-full rounded-lg bg-[#F3F4F6] dark:bg-[#1E1F22] pl-8 pr-2.5 text-sm text-[#111827] dark:text-[#F2F3F5] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#14B8A6]/40"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowCreator((v) => !v)}
          title="Crear emoji personalizado"
          className={`flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
            showCreator
              ? 'bg-[#0F766E] text-white'
              : 'bg-[#F0FDFA] dark:bg-[#1E1F22] text-[#0F766E] dark:text-[#2DD4BF] hover:bg-[#CCFBF1] dark:hover:bg-[#35373C]'
          }`}
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Crear</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar emojis"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] dark:text-[#B5BAC1] hover:bg-[#F3F4F6] dark:hover:bg-[#35373C]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {showCreator ? (
        <form onSubmit={handleCreateEmoji} className="flex flex-1 flex-col gap-3 p-4">
          <div>
            <h3 className="font-display text-sm font-bold text-[#111827] dark:text-[#F2F3F5]">
              Crear emoji personalizado
            </h3>
            <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#949BA4]">
              Sube un PNG, WebP o GIF animado. Se usa con{' '}
              <span className="font-mono text-[#14B8A6]">:nombre:</span>. Si hay 2 iguales, se añade tu usuario.
            </p>
          </div>

          {error && (
            <div className="rounded-lg bg-[#FEF2F2] dark:bg-[#450A0A]/40 px-3 py-2 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">
              {error}
            </div>
          )}

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-[#D1D5DB] dark:border-[#4E5058] bg-[#F9FAFB] dark:bg-[#1E1F22] hover:border-[#14B8A6]"
            >
              {newUrl ? (
                <img
                  src={newUrl}
                  alt="Preview emoji"
                  className="h-full w-full object-contain"
                />
              ) : (
                <Upload className="h-5 w-5 text-[#9CA3AF]" />
              )}
            </button>
            <div className="flex-1">
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#B5BAC1]">
                Nombre del emoji
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="ej: gatito_feliz"
                maxLength={32}
                className="h-9 w-full rounded-lg border border-[#D1D5DB] dark:border-[#1E1F22] bg-white dark:bg-[#1E1F22] px-2.5 font-mono text-xs text-[#111827] dark:text-[#F2F3F5] focus:border-[#14B8A6] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="mt-1.5 text-[11px] font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline"
              >
                {uploading ? 'Subiendo...' : newUrl ? 'Cambiar imagen / GIF' : 'Subir imagen o GIF animado'}
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleUploadEmojiFile}
              className="hidden"
            />
          </div>

          <div className="mt-auto flex gap-2">
            <button
              type="button"
              onClick={() => setShowCreator(false)}
              className="h-10 flex-1 rounded-xl border border-[#D1D5DB] dark:border-[#4E5058] text-xs font-semibold text-[#374151] dark:text-[#DBDEE1] hover:bg-[#F3F4F6] dark:hover:bg-[#35373C]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={creating || uploading || !newUrl || !newName.trim()}
              className="h-10 flex-1 rounded-xl bg-[#0F766E] text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
            >
              {creating ? 'Guardando...' : 'Guardar emoji'}
            </button>
          </div>
        </form>
      ) : (
        <>
          {/* Category tabs */}
          {!search.trim() && (
            <div className="flex items-center gap-0.5 overflow-x-auto border-b border-[#E5E7EB] dark:border-[#1E1F22] px-2 py-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('custom')}
                title="Personalizados"
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                  activeTab === 'custom'
                    ? 'bg-[#0F766E]/20 text-[#0F766E] dark:text-[#2DD4BF]'
                    : 'text-[#6B7280] dark:text-[#949BA4] hover:bg-[#F3F4F6] dark:hover:bg-[#35373C]'
                }`}
              >
                <Sparkles className="h-4 w-4" />
              </button>
              {recents.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('recents')}
                  title="Recientes"
                  className={`flex h-8 px-2 shrink-0 items-center justify-center rounded-lg text-[11px] font-semibold transition-colors ${
                    activeTab === 'recents'
                      ? 'bg-[#0F766E]/20 text-[#0F766E] dark:text-[#2DD4BF]'
                      : 'text-[#6B7280] dark:text-[#949BA4] hover:bg-[#F3F4F6] dark:hover:bg-[#35373C]'
                  }`}
                >
                  ↺
                </button>
              )}
              {GROUPS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setActiveTab(g.id)}
                  title={g.label}
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-base transition-colors ${
                    activeTab === g.id
                      ? 'bg-[#0F766E]/20'
                      : 'hover:bg-[#F3F4F6] dark:hover:bg-[#35373C]'
                  }`}
                >
                  {g.icon}
                </button>
              ))}
            </div>
          )}

          {/* Emoji Grid */}
          <div className="chat-scroll flex-1 overflow-y-auto p-2.5">
            {(search.trim() || activeTab === 'custom') && filteredCustom.length > 0 && (
              <div className="mb-3">
                <p className="mb-1.5 px-1 text-[11px] font-semibold text-[#6B7280] dark:text-[#949BA4]">
                  Personalizados ({filteredCustom.length})
                </p>
                <div className="grid grid-cols-6 gap-1">
                  {filteredCustom.map((ce) => (
                    <div key={ce.id} className="group relative">
                      <button
                        type="button"
                        onClick={() => pickCustom(ce)}
                        title={`${ce.shortcode} · por @${ce.creatorUsername}`}
                        className="flex h-11 w-full items-center justify-center rounded-lg p-1 hover:bg-[#F3F4F6] dark:hover:bg-[#35373C]"
                      >
                        <CustomEmojiImg
                          src={ce.imageUrl}
                          shortcode={ce.shortcode}
                          className="h-8 w-8 object-contain"
                        />
                      </button>
                      {ce.creatorId === currentUserId && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteCustom(ce.id);
                          }}
                          title="Borrar emoji"
                          className="absolute -right-1 -top-1 hidden h-4 w-4 items-center justify-center rounded-full bg-[#EF4444] text-white group-hover:flex"
                        >
                          <Trash2 className="h-2.5 w-2.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'custom' && !search.trim() && filteredCustom.length === 0 && (
              <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                <Sparkles className="mb-2 h-8 w-8 text-[#14B8A6]/70" />
                <p className="text-sm font-semibold text-[#111827] dark:text-[#F2F3F5]">
                  Aún no hay emojis personalizados
                </p>
                <p className="mt-1 text-xs text-[#6B7280] dark:text-[#949BA4]">
                  Crea uno estático o animado y úsalo con tus amigos escribiendo :nombre:.
                </p>
                <button
                  type="button"
                  onClick={() => setShowCreator(true)}
                  className="mt-3 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#115E59]"
                >
                  Crear mi primer emoji
                </button>
              </div>
            )}

            {activeTab === 'recents' && !search.trim() && (
              <div>
                <p className="mb-1.5 px-1 text-[11px] font-semibold text-[#6B7280] dark:text-[#949BA4]">
                  Recientes
                </p>
                <div className="grid grid-cols-8 gap-0.5">
                  {recents.map((u, i) => (
                    <button
                      key={`${u}-${i}`}
                      type="button"
                      onClick={() => pickUnicode(u)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-2xl hover:bg-[#F3F4F6] dark:hover:bg-[#35373C]"
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {filteredUnicode.length > 0 && (
              <div>
                <p className="mb-1.5 px-1 text-[11px] font-semibold text-[#6B7280] dark:text-[#949BA4]">
                  {search.trim()
                    ? 'Resultados'
                    : GROUPS.find((g) => g.id === activeTab)?.label || 'Emojis'}
                </p>
                <div className="grid grid-cols-8 gap-0.5">
                  {filteredUnicode.map((e) => (
                    <button
                      key={e.unicode}
                      type="button"
                      title={e.label}
                      onClick={() => pickUnicode(e.unicode)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-[22px] hover:bg-[#F3F4F6] dark:hover:bg-[#35373C]"
                    >
                      {e.unicode}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
