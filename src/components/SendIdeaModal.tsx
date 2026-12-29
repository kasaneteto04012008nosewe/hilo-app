import { useState, type FormEvent } from 'react';
import { Bug, CheckCircle2, Lightbulb, MessageSquare, Palette, Send, Sparkles, X } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';

interface SendIdeaModalProps {
  onClose: () => void;
  onOpenDm?: (conversationId: number) => void;
}

type IdeaCategory = 'feature' | 'bug' | 'design' | 'other';

const CATEGORIES: Array<{ id: IdeaCategory; label: string; icon: typeof Sparkles }> = [
  { id: 'feature', label: 'Función', icon: Sparkles },
  { id: 'bug', label: 'Error', icon: Bug },
  { id: 'design', label: 'Diseño / Tema', icon: Palette },
  { id: 'other', label: 'Otro', icon: MessageSquare },
];

export function SendIdeaModal({ onClose, onOpenDm }: SendIdeaModalProps) {
  const [category, setCategory] = useState<IdeaCategory>('feature');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentConversationId, setSentConversationId] = useState<number | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (title.trim().length < 3) {
      setError('Escribe un título corto de al menos 3 caracteres.');
      return;
    }
    if (body.trim().length < 5) {
      setError('Cuéntale un poco más de detalle a @mellamowey.');
      return;
    }

    setSending(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        conversationId: number;
      }>('/api/feedback/idea', {
        method: 'POST',
        body: JSON.stringify({
          category,
          title: title.trim(),
          body: body.trim(),
        }),
      });
      setSentConversationId(res.conversationId);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo enviar tu idea en este momento.',
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Enviar idea al creador"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[460px] overflow-hidden rounded-2xl border border-white/10 bg-[#232428] text-[#F2F3F5] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Lightbulb className="h-4.5 w-4.5 text-[#FBBF24]" />
            <h2 className="font-display text-sm font-bold">Enviar idea a @mellamowey</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#949BA4] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {sentConversationId !== null ? (
          <div className="p-6 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#22C55E]/15 text-[#4ADE80]">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-white">
                ¡Idea enviada!
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#B5BAC1]">
                Tu mensaje ya llegó directamente a las DMs de{' '}
                <strong className="text-white">@mellamowey</strong>.
              </p>
            </div>
            <div className="flex justify-center gap-2 pt-1">
              {onOpenDm && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenDm(sentConversationId);
                    onClose();
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#14B8A6] px-4 text-xs font-semibold text-white hover:bg-[#0D9488]"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>Abrir DM</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="h-9 rounded-xl border border-white/15 px-4 text-xs font-medium text-[#DBDEE1] hover:bg-white/10"
              >
                Listo
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 p-5">
            <p className="text-xs leading-relaxed text-[#B5BAC1]">
              Tu sugerencia se enviará directamente como mensaje privado a{' '}
              <strong className="text-white">@mellamowey</strong> (el creador de Hilo).
            </p>

            <div>
              <span className="mb-1.5 block text-[11px] font-semibold text-[#949BA4]">
                Categoría
              </span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {CATEGORIES.map((cat) => {
                  const Icon = cat.icon;
                  const active = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(cat.id)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors ${
                        active
                          ? 'border-[#14B8A6] bg-[#14B8A6]/20 text-white'
                          : 'border-white/10 bg-[#1E1F22] text-[#B5BAC1] hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{cat.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="idea-title"
                className="mb-1.5 block text-[11px] font-semibold text-[#949BA4]"
              >
                Título de tu idea
              </label>
              <input
                id="idea-title"
                type="text"
                maxLength={100}
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej: Estados personalizados con música o stickers"
                className="h-10 w-full rounded-xl border border-white/10 bg-[#1E1F22] px-3 text-sm text-white placeholder:text-[#6D737C] focus:border-[#14B8A6] focus:outline-none focus:ring-2 focus:ring-[#14B8A6]/25"
              />
            </div>

            <div>
              <label
                htmlFor="idea-body"
                className="mb-1.5 block text-[11px] font-semibold text-[#949BA4]"
              >
                Detalles
              </label>
              <textarea
                id="idea-body"
                rows={4}
                maxLength={1500}
                required
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Explica cómo debería funcionar o qué te gustaría ver en Hilo..."
                className="chat-scroll w-full resize-none rounded-xl border border-white/10 bg-[#1E1F22] p-3 text-sm text-white placeholder:text-[#6D737C] focus:border-[#14B8A6] focus:outline-none focus:ring-2 focus:ring-[#14B8A6]/25"
              />
              <p className="mt-1 text-right text-[10px] text-[#6D737C]">
                {body.length}/1500
              </p>
            </div>

            {error && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/15 px-3 py-2 text-xs text-red-200">
                {error}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="h-9 rounded-xl border border-white/15 px-4 text-xs font-medium text-[#B5BAC1] hover:bg-white/10 hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={sending}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#14B8A6] px-4 text-xs font-semibold text-white hover:bg-[#0D9488] disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{sending ? 'Enviando…' : 'Enviar a @mellamowey'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
