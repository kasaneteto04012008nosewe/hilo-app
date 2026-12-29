import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Search, UserPlus, X } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { PublicPeer } from '../lib/types.ts';
import { Avatar } from './Avatar.tsx';

interface NewChatModalProps {
  currentUsername: string;
  onClose: () => void;
  onSelectUser: (peer: PublicPeer) => Promise<void>;
}

export function NewChatModal({
  currentUsername,
  onClose,
  onSelectUser,
}: NewChatModalProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PublicPeer[]>([]);
  const [loading, setLoading] = useState(true);
  const [openingId, setOpeningId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const timer = window.setTimeout(async () => {
      try {
        const res = await apiFetch<{ users: PublicPeer[] }>(
          `/api/users/search?q=${encodeURIComponent(query.trim())}`,
        );
        if (!cancelled) {
          setResults(res.users);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'No se pudo buscar usuarios.',
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  async function handleCopyHandle() {
    try {
      await navigator.clipboard.writeText(`@${currentUsername}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable inside restricted iframes.
    }
  }

  async function handlePick(peer: PublicPeer) {
    setError(null);
    setOpeningId(peer.id);
    try {
      await onSelectUser(peer);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo abrir la conversación.',
      );
      setOpeningId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/40 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Nuevo mensaje directo"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[82vh] w-full max-w-[460px] flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-xl dark:border-[#2E3036] dark:bg-[#1E1F22]">
        <div className="flex items-center justify-between border-b border-[#F3F4F6] px-5 py-4 dark:border-[#2B2D31]">
          <div className="flex items-center gap-2.5">
            <UserPlus className="h-4.5 w-4.5 text-[#0F766E] dark:text-[#2DD4BF]" />
            <h2 className="font-display text-lg font-bold tracking-tight text-[#111827] dark:text-[#F2F3F5]">
              Nuevo mensaje directo
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827] dark:text-[#949BA4] dark:hover:bg-[#35373C] dark:hover:text-[#F2F3F5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 pt-4 pb-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF] dark:text-[#80848E]" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por @usuario o correo..."
              className="h-11 w-full rounded-xl border border-[#D1D5DB] bg-[#F9FAFB] pl-10 pr-3.5 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 dark:border-[#383A40] dark:bg-[#111214] dark:text-[#F2F3F5] dark:placeholder:text-[#80848E] dark:focus:border-[#2DD4BF] dark:focus:bg-[#111214]"
            />
          </div>
        </div>

        <div className="chat-scroll flex-1 overflow-y-auto px-3 pb-3">
          {error && (
            <div className="mx-2 mb-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#450A0A]/60 dark:text-[#FCA5A5]">
              {error}
            </div>
          )}

          {loading ? (
            <div className="space-y-2 p-2">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="flex animate-pulse items-center gap-3 rounded-xl px-2 py-2.5"
                >
                  <div className="h-10 w-10 rounded-full bg-[#EEF0F3] dark:bg-[#2B2D31]" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3.5 w-32 rounded bg-[#EEF0F3] dark:bg-[#2B2D31]" />
                    <div className="h-3 w-20 rounded bg-[#F3F4F6] dark:bg-[#35373C]" />
                  </div>
                </div>
              ))}
            </div>
          ) : results.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="font-display text-sm font-semibold text-[#111827] dark:text-[#F2F3F5]">
                {query.trim()
                  ? 'No encontramos usuarios con ese nombre'
                  : 'Todavía no hay otros usuarios registrados'}
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#6B7280] dark:text-[#949BA4]">
                Aquí solo aparecen cuentas reales. Comparte tu usuario con un amigo o crea una segunda cuenta de prueba para chatear.
              </p>
              <button
                type="button"
                onClick={handleCopyHandle}
                className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl border border-[#D1D5DB] bg-white px-4 text-xs font-medium text-[#111827] hover:bg-[#F9FAFB] dark:border-[#383A40] dark:bg-[#2B2D31] dark:text-[#F2F3F5] dark:hover:bg-[#35373C]"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                    <span>Copiado: @{currentUsername}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#6B7280] dark:text-[#949BA4]" />
                    <span>Copiar @{currentUsername}</span>
                  </>
                )}
              </button>
            </div>
          ) : (
            <ul className="space-y-0.5">
              {results.map((peer) => {
                const name = peer.displayName || `@${peer.username}`;
                return (
                  <li key={peer.id}>
                    <button
                      type="button"
                      disabled={openingId !== null}
                      onClick={() => void handlePick(peer)}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[#F3F4F6] disabled:opacity-60 dark:hover:bg-[#2B2D31]"
                    >
                      <Avatar
                        src={peer.avatarUrl}
                        name={name}
                        size="md"
                        online={peer.online}
                        showPresence
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-[#111827] dark:text-[#F2F3F5]">
                          {peer.displayName || peer.username}
                        </p>
                        <p className="truncate text-xs text-[#6B7280] dark:text-[#949BA4]">
                          @{peer.username}
                          {peer.online ? ' · En línea' : ''}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs font-medium text-[#0F766E] dark:text-[#2DD4BF]">
                        {openingId === peer.id ? 'Abriendo...' : 'Escribir'}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
