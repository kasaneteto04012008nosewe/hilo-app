import { BarChart3, Check, Clock } from 'lucide-react';
import type { PollSummary } from '../lib/types.ts';

interface PollCardProps {
  poll: PollSummary;
  currentUserId: number;
  onVote: (pollId: number, optionId: number) => void;
}

function formatExpiry(expiresAt: string | null, closed: boolean): string {
  if (closed) return 'Encuesta cerrada';
  if (!expiresAt) return 'Sin fecha límite';
  const diff = new Date(expiresAt).getTime() - Date.now();
  if (diff <= 0) return 'Encuesta cerrada';
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `Cierra en ${Math.max(1, mins)} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Cierra en ${hours} h`;
  const days = Math.floor(hours / 24);
  return `Cierra en ${days} ${days === 1 ? 'día' : 'días'}`;
}

export function PollCard({ poll, currentUserId, onVote }: PollCardProps) {
  return (
    <div className="mt-2 w-full max-w-[430px] rounded-2xl border border-[#E5E7EB] dark:border-white/10 bg-[#F8F9FB] dark:bg-[#232428] p-4 shadow-md">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#0F766E] dark:text-[#2DD4BF]">
            <BarChart3 className="h-3.5 w-3.5" />
            <span>Encuesta · {poll.allowMultiple ? 'Varias respuestas' : 'Una respuesta'}</span>
          </p>
          <h4 className="mt-1 font-display text-[15px] font-bold text-[#111827] dark:text-[#F2F3F5]">
            {poll.question}
          </h4>
        </div>
      </div>

      <div className="space-y-2">
        {poll.options.map((opt) => {
          const picked = opt.userIds.includes(currentUserId);
          const pct =
            poll.totalVotes > 0
              ? Math.round((opt.votes / poll.totalVotes) * 100)
              : 0;

          return (
            <button
              key={opt.id}
              type="button"
              disabled={poll.closed}
              onClick={() => onVote(poll.id, opt.id)}
              className={`group relative w-full overflow-hidden rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                picked
                  ? 'border-[#14B8A6] bg-[#14B8A6]/10'
                  : 'border-[#E5E7EB] dark:border-white/10 bg-white dark:bg-[#2B2D31] hover:border-[#14B8A6]/60'
              } disabled:cursor-default`}
            >
              <div
                aria-hidden="true"
                className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                  picked ? 'bg-[#14B8A6]/25' : 'bg-[#6B7280]/15 dark:bg-white/10'
                }`}
                style={{ width: `${pct}%` }}
              />
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-medium text-[#111827] dark:text-[#F2F3F5]">
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                      picked
                        ? 'border-[#14B8A6] bg-[#14B8A6] text-white'
                        : 'border-[#9CA3AF] dark:border-[#6D6F78]'
                    }`}
                  >
                    {picked && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                  </span>
                  <span>{opt.text}</span>
                </span>
                <span className="shrink-0 font-mono text-xs font-semibold text-[#4B5563] dark:text-[#B5BAC1] tabular-nums">
                  {pct}% ({opt.votes})
                </span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex items-center justify-between text-[11px] text-[#6B7280] dark:text-[#949BA4]">
        <span>
          {poll.totalVotes} {poll.totalVotes === 1 ? 'voto' : 'votos'}
        </span>
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3 w-3" />
          <span>{formatExpiry(poll.expiresAt, poll.closed)}</span>
        </span>
      </div>
    </div>
  );
}
