import { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';

interface PollModalProps {
  onClose: () => void;
  onCreate: (payload: {
    question: string;
    options: string[];
    allowMultiple: boolean;
    durationHours: number | null;
  }) => Promise<void>;
}

const DURATIONS: Array<{ label: string; hours: number | null }> = [
  { label: '1 hora', hours: 1 },
  { label: '1 día', hours: 24 },
  { label: '3 días', hours: 72 },
  { label: '1 semana', hours: 168 },
  { label: 'Nunca', hours: null },
];

export function PollModal({ onClose, onCreate }: PollModalProps) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [durationHours, setDurationHours] = useState<number | null>(24);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    const cleanOpts = options.map((o) => o.trim()).filter(Boolean);
    if (q.length < 2) {
      setError('Escribe una pregunta.');
      return;
    }
    if (cleanOpts.length < 2) {
      setError('Añade al menos 2 opciones.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onCreate({ question: q, options: cleanOpts, allowMultiple, durationHours });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo publicar la encuesta.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Crear una encuesta"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-[440px] rounded-2xl border border-white/10 bg-[#232428] p-5 text-[#F2F3F5] shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-display text-lg font-bold">Crear una encuesta</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#949BA4] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <label className="block text-[11px] font-bold uppercase tracking-wider text-[#B5BAC1]">
          Pregunta
        </label>
        <input
          type="text"
          value={question}
          maxLength={200}
          autoFocus
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="¿Qué jugamos hoy?"
          className="mt-1.5 h-11 w-full rounded-xl border border-[#F97316]/60 bg-[#1E1F22] px-3.5 text-sm text-white placeholder:text-[#6D6F78] focus:border-[#F97316] focus:outline-none"
        />

        <div className="mt-4">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#B5BAC1]">
            Opciones
          </label>
          <div className="mt-1.5 max-h-[210px] space-y-2 overflow-y-auto pr-1 chat-scroll">
            {options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={opt}
                  maxLength={100}
                  onChange={(e) =>
                    setOptions((prev) =>
                      prev.map((item, i) => (i === idx ? e.target.value : item)),
                    )
                  }
                  placeholder={`Opción ${idx + 1}`}
                  className="h-10 flex-1 rounded-xl bg-[#1E1F22] px-3 text-sm text-white placeholder:text-[#6D6F78] focus:outline-none focus:ring-2 focus:ring-[#F97316]/60"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      setOptions((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label="Eliminar opción"
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-[#949BA4] hover:bg-red-500/20 hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {options.length < 10 && (
            <button
              type="button"
              onClick={() => setOptions((prev) => [...prev, ''])}
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/15 py-2 text-xs font-semibold text-[#B5BAC1] hover:border-white/30 hover:text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Añadir opción</span>
            </button>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3.5">
          <span className="text-sm font-medium text-[#E5E7EB]">
            Permitir varias respuestas
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={allowMultiple}
            onClick={() => setAllowMultiple((v) => !v)}
            className={`relative h-6 w-11 rounded-full transition-colors ${
              allowMultiple ? 'bg-[#F97316]' : 'bg-[#4E5058]'
            }`}
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                allowMultiple ? 'left-[22px]' : 'left-0.5'
              }`}
            />
          </button>
        </div>

        <div className="mt-4">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#B5BAC1]">
            Se cierra después de
          </label>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {DURATIONS.map((d) => {
              const active = durationHours === d.hours;
              return (
                <button
                  key={d.label}
                  type="button"
                  onClick={() => setDurationHours(d.hours)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#F97316] text-white'
                      : 'bg-[#1E1F22] text-[#B5BAC1] hover:bg-[#313338] hover:text-white'
                  }`}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <p className="mt-3 text-xs font-medium text-[#F87171]">{error}</p>
        )}

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg px-4 text-sm font-medium text-[#B5BAC1] hover:text-white"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="h-9 rounded-lg bg-[#F97316] px-4 text-sm font-semibold text-white hover:bg-[#EA580C] disabled:opacity-50"
          >
            {submitting ? 'Publicando…' : 'Publicar encuesta'}
          </button>
        </div>
      </form>
    </div>
  );
}
