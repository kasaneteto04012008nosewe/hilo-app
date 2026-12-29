import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { buildEmojiLookup } from '../lib/emojiShortcodes.ts';
import type { CustomEmoji, ServerRole } from '../lib/types.ts';
import { CustomEmojiImg } from './SafeMedia.tsx';

interface MessageTextProps {
  text: string;
  customEmojis: CustomEmoji[];
  roles?: ServerRole[];
  currentUsername?: string | null;
  onMentionClick?: (username: string) => void;
}

function SpoilerSpan({ children }: { children: ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <button
      type="button"
      onClick={() => setRevealed((r) => !r)}
      title={revealed ? 'Spoiler visible' : 'Toca para revelar spoiler'}
      className={`inline rounded px-1 transition-all ${
        revealed
          ? 'bg-black/15 dark:bg-white/15 text-inherit'
          : 'bg-[#1E1F22] dark:bg-[#1E1F22] text-transparent select-none hover:bg-[#2B2D31]'
      }`}
    >
      {children}
    </button>
  );
}

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="my-1.5 overflow-hidden rounded-xl border border-white/10 bg-[#18191C] text-[#E5E7EB]">
      <div className="flex items-center justify-between border-b border-white/10 bg-black/25 px-3 py-1 text-[11px] font-mono text-[#949BA4]">
        <span>{lang || 'código'}</span>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(code).catch(() => {});
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1200);
          }}
          className="inline-flex items-center gap-1 hover:text-white"
        >
          {copied ? <Check className="h-3 w-3 text-[#22C55E]" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Copiado' : 'Copiar'}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[13px] leading-relaxed chat-scroll">
        <code>{code}</code>
      </pre>
    </div>
  );
}

const INLINE_TOKEN_SOURCE =
  '(`[^`\\n]+`|\\|\\|[^|\\n]+\\|\\||\\*\\*[^*\\n]+\\*\\*|__[^_\\n]+__|~~[^~\\n]+~~|\\*[^*\\n]+\\*|_[^_\\n]+_|:[a-z0-9_]{2,64}:|https?:\\/\\/[^\\s<>"\']+|@[a-zA-Z0-9._ÁÉÍÓÚáéíóúÑñ-]+)';

export function MessageText({
  text,
  customEmojis,
  roles = [],
  currentUsername,
  onMentionClick,
}: MessageTextProps) {
  if (!text) return null;

  const { byShortcode } = buildEmojiLookup(customEmojis);
  const roleByName = new Map(roles.map((r) => [r.name.toLowerCase(), r]));

  // Jumbo check: ONLY 1-3 custom emojis
  const trimmedParts = text
    .split(/(:[a-z0-9_]{2,64}:)/gi)
    .filter((p) => p.trim().length > 0);
  const onlyCustomEmojis =
    trimmedParts.length > 0 &&
    trimmedParts.length <= 3 &&
    trimmedParts.every((p) => byShortcode.has(p.toLowerCase()));

  function renderInline(line: string, keyPrefix: string, depth = 0): ReactNode[] {
    if (depth > 4) return [line];
    const re = new RegExp(INLINE_TOKEN_SOURCE, 'gi');
    const out: ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = re.exec(line)) !== null) {
      if (match.index > lastIndex) {
        out.push(line.slice(lastIndex, match.index));
      }
      const token = match[0];
      if (!token) break;
      const key = `${keyPrefix}-${match.index}`;

      if (token.startsWith('`') && token.endsWith('`') && token.length >= 2) {
        out.push(
          <code
            key={key}
            className="rounded bg-black/10 dark:bg-[#1E1F22] px-1.5 py-0.5 font-mono text-[13px] text-[#0F766E] dark:text-[#2DD4BF]"
          >
            {token.slice(1, -1)}
          </code>,
        );
      } else if (token.startsWith('||') && token.endsWith('||') && token.length >= 4) {
        out.push(
          <SpoilerSpan key={key}>
            {renderInline(token.slice(2, -2), `${key}-sp`, depth + 1)}
          </SpoilerSpan>,
        );
      } else if (token.startsWith('**') && token.endsWith('**') && token.length >= 4) {
        out.push(
          <strong key={key} className="font-bold">
            {renderInline(token.slice(2, -2), `${key}-b`, depth + 1)}
          </strong>,
        );
      } else if (token.startsWith('__') && token.endsWith('__') && token.length >= 4) {
        out.push(
          <u key={key} className="underline underline-offset-2">
            {renderInline(token.slice(2, -2), `${key}-u`, depth + 1)}
          </u>,
        );
      } else if (token.startsWith('~~') && token.endsWith('~~') && token.length >= 4) {
        out.push(
          <s key={key} className="line-through opacity-75">
            {renderInline(token.slice(2, -2), `${key}-s`, depth + 1)}
          </s>,
        );
      } else if (
        ((token.startsWith('*') && token.endsWith('*')) ||
          (token.startsWith('_') && token.endsWith('_'))) &&
        token.length >= 3
      ) {
        out.push(
          <em key={key} className="italic">
            {renderInline(token.slice(1, -1), `${key}-i`, depth + 1)}
          </em>,
        );
      } else if (token.startsWith(':') && token.endsWith(':')) {
        const emoji = byShortcode.get(token.toLowerCase());
        if (emoji) {
          out.push(
            <CustomEmojiImg
              key={key}
              src={emoji.imageUrl}
              shortcode={emoji.shortcode}
              title={`${emoji.shortcode} · por @${emoji.creatorUsername}`}
              className={`inline-block align-middle object-contain ${
                onlyCustomEmojis ? 'h-11 w-11 mx-0.5' : 'h-[22px] w-[22px] mx-[1px] -mt-0.5'
              }`}
            />,
          );
        } else {
          out.push(token);
        }
      } else if (/^https?:\/\//i.test(token)) {
        out.push(
          <a
            key={key}
            href={token}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#0EA5E9] hover:underline break-all"
          >
            {token}
          </a>,
        );
      } else if (token.startsWith('@')) {
        const target = token.slice(1).toLowerCase();
        const isEveryone = target === 'everyone' || target === 'todos';
        const roleMatch = roleByName.get(target);
        const isMe = Boolean(currentUsername && target === currentUsername.toLowerCase());

        if (isEveryone) {
          out.push(
            <span
              key={key}
              className="rounded bg-[#F97316]/25 px-1 py-0.5 font-semibold text-[#FB923C]"
            >
              {token}
            </span>,
          );
        } else if (roleMatch) {
          const c = roleMatch.color || '#14B8A6';
          out.push(
            <span
              key={key}
              style={{ color: c, backgroundColor: `${c}26` }}
              className="rounded px-1 py-0.5 font-semibold"
            >
              {token}
            </span>,
          );
        } else {
          out.push(
            <button
              key={key}
              type="button"
              onClick={() => onMentionClick?.(target)}
              className={`rounded px-1 py-0.5 font-semibold transition-colors ${
                isMe
                  ? 'bg-[#F59E0B]/30 text-[#FDE68A]'
                  : 'bg-[#14B8A6]/20 text-[#0F766E] dark:text-[#5EEAD4] hover:bg-[#14B8A6]/35'
              }`}
            >
              {token}
            </button>,
          );
        }
      } else {
        out.push(token);
      }

      lastIndex = match.index + token.length;
    }

    if (lastIndex < line.length) out.push(line.slice(lastIndex));
    return out;
  }

  // Split by fenced code blocks ```lang\n...\n```
  const segments = text.split(/(```[\s\S]*?```)/g);

  return (
    <div className="break-words leading-relaxed space-y-1">
      {segments.map((seg, segIdx) => {
        if (seg.startsWith('```') && seg.endsWith('```') && seg.length >= 6) {
          const inner = seg.slice(3, -3);
          const nlIdx = inner.indexOf('\n');
          const lang = nlIdx >= 0 ? inner.slice(0, nlIdx).trim() : '';
          const code = nlIdx >= 0 ? inner.slice(nlIdx + 1) : inner;
          return <CodeBlock key={`cb-${segIdx}`} code={code} lang={lang} />;
        }

        const lines = seg.split('\n');
        return (
          <div key={`txt-${segIdx}`} className="whitespace-pre-wrap">
            {lines.map((line, lineIdx) => {
              const lk = `${segIdx}-${lineIdx}`;
              if (line.startsWith('### ')) {
                return (
                  <h4 key={lk} className="font-display text-[15px] font-bold mt-1">
                    {renderInline(line.slice(4), lk)}
                  </h4>
                );
              }
              if (line.startsWith('## ')) {
                return (
                  <h3 key={lk} className="font-display text-[17px] font-bold mt-1">
                    {renderInline(line.slice(3), lk)}
                  </h3>
                );
              }
              if (line.startsWith('# ')) {
                return (
                  <h2 key={lk} className="font-display text-[19px] font-bold mt-1">
                    {renderInline(line.slice(2), lk)}
                  </h2>
                );
              }
              if (line.startsWith('> ')) {
                return (
                  <blockquote
                    key={lk}
                    className="my-0.5 border-l-4 border-[#949BA4]/60 pl-3 text-inherit opacity-90"
                  >
                    {renderInline(line.slice(2), lk)}
                  </blockquote>
                );
              }
              if (line.startsWith('- ') || line.startsWith('* ')) {
                return (
                  <div key={lk} className="flex items-start gap-2 pl-2">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-70" />
                    <span className="flex-1">{renderInline(line.slice(2), lk)}</span>
                  </div>
                );
              }
              return (
                <div key={lk} className={line.length === 0 ? 'h-2' : undefined}>
                  {renderInline(line, lk)}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
