import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Check, ImagePlus, Search, Users, X } from 'lucide-react';
import { apiFetch, uploadMediaFile } from '../lib/api.ts';
import type { ConversationSummary, PublicPeer } from '../lib/types.ts';
import { Avatar } from './Avatar.tsx';

interface GroupModalProps {
  existingGroup?: ConversationSummary | null;
  onClose: () => void;
  onDone: (conversation: ConversationSummary) => void;
}

export function GroupModal({ existingGroup, onClose, onDone }: GroupModalProps) {
  const [name, setName] = useState(existingGroup?.name || '');
  const [iconUrl, setIconUrl] = useState<string | null>(existingGroup?.iconUrl || null);
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<PublicPeer[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const isAdding = Boolean(existingGroup);
  const existingIds = new Set(existingGroup?.members.map((m) => m.id) ?? []);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiFetch<{ users: PublicPeer[] }>(
          `/api/users/search?q=${encodeURIComponent(query.trim())}`,
        );
        if (!cancelled) {
          setUsers(res.users.filter((u) => !existingIds.has(u.id)));
        }
      } catch {
        // Ignore search error.
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  async function handleIconUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const up = await uploadMediaFile(file);
      if (up.type === 'video') throw new Error('Usa imagen o GIF para el icono.');
      setIconUrl(up.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir el icono.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  function toggleUser(id: number) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      if (isAdding && existingGroup) {
        if (name.trim() !== (existingGroup.name || '') || iconUrl !== existingGroup.iconUrl) {
          await apiFetch(`/api/groups/${existingGroup.id}`, {
            method: 'PUT',
            body: JSON.stringify({ name: name.trim(), iconUrl }),
          });
        }
        let conv = existingGroup;
        if (selectedIds.length > 0) {
          const res = await apiFetch<{ conversation: ConversationSummary }>(
            `/api/groups/${existingGroup.id}/members`,
            {
              method: 'POST',
              body: JSON.stringify({ userIds: selectedIds }),
            },
          );
          conv = res.conversation;
        } else {
          const res = await apiFetch<{ conversation: ConversationSummary }>(
            `/api/groups/${existingGroup.id}`,
            {
              method: 'PUT',
              body: JSON.stringify({ name: name.trim(), iconUrl }),
            },
          );
          conv = res.conversation;
        }
        onDone(conv);
      } else {
        if (!name.trim()) {
          throw new Error('Ponle un nombre al grupo.');
        }
        if (selectedIds.length === 0) {
          throw new Error('Selecciona al menos 1 amigo.');
        }
        const res = await apiFetch<{ conversation: ConversationSummary }>(
          '/api/groups',
          {
            method: 'POST',
            body: JSON.stringify({
              name: name.trim(),
              iconUrl,
              memberIds: selectedIds,
            }),
          },
        );
        onDone(res.conversation);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el grupo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={isAdding ? 'Gestionar grupo' : 'Crear grupo'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[86vh] w-full max-w-[460px] flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] dark:border-[#3F4147] bg-white dark:bg-[#2B2D31] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#E5E7EB] dark:border-[#1E1F22] px-5 py-4">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-[#14B8A6]" />
            <h2 className="font-display text-lg font-bold text-[#111827] dark:text-[#F2F3F5]">
              {isAdding ? 'Gestionar grupo' : 'Nuevo grupo'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] dark:text-[#B5BAC1] hover:bg-[#F3F4F6] dark:hover:bg-[#35373C]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {error && (
            <div className="rounded-xl bg-[#FEF2F2] dark:bg-[#450A0A]/40 px-3.5 py-2.5 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">
              {error}
            </div>
          )}

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              title="Subir icono o GIF"
              className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-[#D1D5DB] dark:border-[#4E5058] bg-[#F9FAFB] dark:bg-[#1E1F22] hover:border-[#14B8A6]"
            >
              {iconUrl ? (
                <img src={iconUrl} alt="Icono grupo" className="h-full w-full object-cover" />
              ) : (
                <ImagePlus className="h-5 w-5 text-[#949BA4]" />
              )}
            </button>
            <div className="flex-1">
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#B5BAC1]">
                Nombre del grupo
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej: Amigos del colegio"
                maxLength={60}
                className="h-10 w-full rounded-xl border border-[#D1D5DB] dark:border-[#1E1F22] bg-white dark:bg-[#1E1F22] px-3 text-sm text-[#111827] dark:text-[#F2F3F5] focus:border-[#14B8A6] focus:outline-none"
              />
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleIconUpload}
              className="hidden"
            />
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-[#374151] dark:text-[#B5BAC1]">
              {isAdding ? 'Añadir más amigos' : `Añadir amigos (${selectedIds.length} seleccionados)`}
            </p>
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#949BA4]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar por @usuario..."
                className="h-9 w-full rounded-xl bg-[#F3F4F6] dark:bg-[#1E1F22] pl-9 pr-3 text-sm text-[#111827] dark:text-[#F2F3F5] focus:outline-none"
              />
            </div>
            <div className="chat-scroll max-h-48 overflow-y-auto space-y-1">
              {users.length === 0 ? (
                <p className="py-5 text-center text-xs text-[#6B7280] dark:text-[#949BA4]">
                  No hay más usuarios reales disponibles para añadir.
                </p>
              ) : (
                users.map((u) => {
                  const picked = selectedIds.includes(u.id);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => toggleUser(u.id)}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                        picked
                          ? 'bg-[#0F766E]/15 dark:bg-[#14B8A6]/15'
                          : 'hover:bg-[#F3F4F6] dark:hover:bg-[#35373C]'
                      }`}
                    >
                      <Avatar src={u.avatarUrl} name={u.displayName || u.username} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-[#111827] dark:text-[#F2F3F5]">
                          {u.displayName || u.username}
                        </p>
                        <p className="truncate text-xs text-[#6B7280] dark:text-[#949BA4]">
                          @{u.username}
                        </p>
                      </div>
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                          picked
                            ? 'border-[#0F766E] bg-[#0F766E] text-white'
                            : 'border-[#D1D5DB] dark:border-[#4E5058]'
                        }`}
                      >
                        {picked && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || uploading}
            className="flex h-11 w-full items-center justify-center rounded-xl bg-[#0F766E] text-sm font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
          >
            {saving
              ? 'Guardando...'
              : isAdding
                ? 'Guardar cambios'
                : 'Crear grupo'}
          </button>
        </div>
      </form>
    </div>
  );
}
