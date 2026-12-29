import { useState } from 'react';
import {
  Check,
  CheckCheck,
  Copy,
  Heart,
  Reply,
  SmilePlus,
  Trash2,
} from 'lucide-react';
import { parseCustomEmojiId } from '../lib/emojiShortcodes.ts';
import type { ChatMessage, CustomEmoji, ServerRole } from '../lib/types.ts';
import { Avatar } from './Avatar.tsx';
import { AudioPlayer, VideoPlayer } from './MediaPlayer.tsx';
import { MessageText } from './MessageText.tsx';
import { PollCard } from './PollCard.tsx';
import type { ProfileCardData } from './ProfilePopover.tsx';
import { CustomEmojiImg } from './SafeMedia.tsx';

interface MessageItemProps {
  message: ChatMessage;
  compact: boolean;
  isMine: boolean;
  canDelete: boolean;
  canReact?: boolean;
  showReadReceipt: boolean;
  currentUserId: number;
  currentUsername?: string | null;
  authorColor?: string | null;
  roles?: ServerRole[];
  customEmojis: CustomEmoji[];
  isHighlighted: boolean;
  isFavGif: boolean;
  onReply: (msg: ChatMessage) => void;
  onDelete: (msgId: number) => void;
  onToggleReaction: (msgId: number, emoji: string) => void;
  onVotePoll: (pollId: number, optionId: number) => void;
  onOpenReactionPicker: (msgId: number) => void;
  onJumpToMessage: (msgId: number) => void;
  onOpenProfile: (profile: ProfileCardData) => void;
  onMentionClick?: (username: string) => void;
  onOpenImage: (url: string) => void;
  onToggleFavGif: (url: string, title: string) => void;
  onRetry?: (msg: ChatMessage) => void;
}

const QUICK_REACTIONS = ['❤️', '😂', '👍', '🔥'];

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function MessageItem({
  message,
  compact,
  isMine,
  canDelete,
  canReact = true,
  showReadReceipt,
  currentUserId,
  currentUsername,
  authorColor,
  roles = [],
  customEmojis,
  isHighlighted,
  isFavGif,
  onReply,
  onDelete,
  onToggleReaction,
  onVotePoll,
  onOpenReactionPicker,
  onJumpToMessage,
  onOpenProfile,
  onMentionClick,
  onOpenImage,
  onToggleFavGif,
  onRetry,
}: MessageItemProps) {
  const [copied, setCopied] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const isBot = Boolean(message.botName);
  const senderName = isBot
    ? message.botName!
    : message.sender.displayName || message.sender.username;

  const openSenderProfile = () => {
    if (isBot) return;
    onOpenProfile({
      id: message.sender.id,
      username: message.sender.username,
      displayName: message.sender.displayName,
      avatarUrl: message.sender.avatarUrl,
      bannerUrl: message.sender.bannerUrl,
      bannerColor: message.sender.bannerColor,
      bio: message.sender.bio,
      status: message.sender.status,
      customStatus: message.sender.customStatus,
      socialLinks: message.sender.socialLinks,
      profileDecor: message.sender.profileDecor,
    });
  };

  async function handleCopy() {
    if (!message.body) return;
    try {
      await navigator.clipboard.writeText(message.body);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard may be restricted in iframe.
    }
  }

  const emojiById = new Map(customEmojis.map((e) => [e.id, e]));
  const hasReply = Boolean(message.replyTo);
  const mentionsMe = Boolean(
    currentUsername &&
      new RegExp(`(@${currentUsername}\\b|@everyone\\b|@todos\\b)`, 'i').test(
        message.body,
      ),
  );

  return (
    <div
      id={`msg-${message.id}`}
      className={`group relative rounded-lg px-3 sm:px-4 transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04] ${
        mentionsMe ? 'border-l-2 border-[#F59E0B] bg-[#F59E0B]/10' : ''
      } ${hasReply ? 'pt-2 pb-1.5 mt-2' : compact ? 'py-0.5' : 'pt-2.5 pb-1 mt-1'} ${
        message.pending ? 'opacity-65' : ''
      } ${isHighlighted ? 'msg-highlight' : ''}`}
    >
      {/* Inline Reply preview */}
      {message.replyTo && (
        <button
          type="button"
          onClick={() => {
            if (!message.replyTo?.deleted) onJumpToMessage(message.replyTo!.id);
          }}
          className="mb-1 ml-[20px] flex max-w-full items-center gap-1.5 text-left text-xs text-[var(--hilo-muted)] hover:text-[var(--hilo-text)]"
        >
          <span
            aria-hidden="true"
            className="mr-0.5 h-3 w-6 shrink-0 rounded-tl-md border-l-2 border-t-2 border-[#9CA3AF]/50 translate-y-1.5"
          />
          {!message.replyTo.deleted && (
            <Avatar
              src={message.replyTo.senderAvatarUrl}
              name={message.replyTo.senderName}
              size="xs"
            />
          )}
          <span className="shrink-0 font-semibold opacity-90">
            {message.replyTo.senderName}
          </span>
          <span className="truncate">
            {message.replyTo.deleted
              ? 'Mensaje eliminado'
              : message.replyTo.body ||
                (message.replyTo.attachmentType === 'gif'
                  ? 'GIF'
                  : message.replyTo.attachmentType === 'video'
                    ? 'Video'
                    : message.replyTo.attachmentType === 'audio'
                      ? 'Audio'
                      : 'Imagen')}
          </span>
        </button>
      )}

      <div className="flex items-start gap-3">
        {/* Avatar column */}
        {!compact || hasReply || isBot ? (
          isBot ? (
            <div
              className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl shadow"
              style={{ backgroundColor: message.botColor || '#14B8A6' }}
            >
              {message.botAvatar || '🤖'}
            </div>
          ) : (
            <button
              type="button"
              onClick={openSenderProfile}
              className="mt-0.5 shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14B8A6]"
            >
              <Avatar
                src={message.sender.avatarUrl}
                name={senderName}
                size="md"
                frameId={message.sender.profileDecor?.avatarFrame}
              />
            </button>
          )
        ) : (
          <span className="mt-1 w-11 shrink-0 text-right font-mono text-[10px] text-[var(--hilo-muted)] opacity-0 group-hover:opacity-100 tabular-nums select-none">
            {formatTime(message.createdAt)}
          </span>
        )}

        {/* Content */}
        <div className="min-w-0 flex-1">
          {(!compact || hasReply || isBot) && (
            <div className="mb-0.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openSenderProfile}
                disabled={isBot}
                style={
                  isBot
                    ? { color: message.botColor || '#2DD4BF' }
                    : authorColor
                      ? { color: authorColor }
                      : undefined
                }
                className={`font-display text-[15px] font-semibold ${
                  isBot || authorColor ? '' : 'text-[var(--hilo-text)]'
                } ${isBot ? 'cursor-default' : 'hover:underline'}`}
              >
                {senderName}
              </button>
              {isBot && (
                <span className="rounded bg-[#5865F2] px-1.5 py-[1px] font-mono text-[10px] font-bold tracking-wide text-white">
                  BOT
                </span>
              )}
              <span className="font-mono text-[11px] text-[var(--hilo-muted)] tabular-nums">
                {formatTime(message.createdAt)}
              </span>
              {showReadReceipt && isMine && !isBot && !message.failed && (
                message.readAt ? (
                  <CheckCheck
                    aria-label="Leído"
                    className="h-3.5 w-3.5 self-center text-[#14B8A6]"
                  />
                ) : (
                  <Check
                    aria-label="Enviado"
                    className="h-3.5 w-3.5 self-center text-[var(--hilo-muted)]"
                  />
                )
              )}
            </div>
          )}

          {message.body && (
            <div className="text-[15px] text-[var(--hilo-text)]/95">
              <MessageText
                text={message.body}
                customEmojis={customEmojis}
                roles={roles}
                currentUsername={currentUsername}
                onMentionClick={onMentionClick}
              />
            </div>
          )}

          {/* Poll card */}
          {message.poll && (
            <PollCard
              poll={message.poll}
              currentUserId={currentUserId}
              onVote={onVotePoll}
            />
          )}

          {/* Custom Video Player */}
          {message.attachmentUrl && message.attachmentType === 'video' && (
            <VideoPlayer src={message.attachmentUrl} name={message.attachmentName} />
          )}

          {/* Custom Audio Player */}
          {message.attachmentUrl && message.attachmentType === 'audio' && (
            <AudioPlayer src={message.attachmentUrl} name={message.attachmentName} />
          )}

          {/* Image / GIF */}
          {message.attachmentUrl &&
            (message.attachmentType === 'image' ||
              message.attachmentType === 'gif') && (
              <div className="group/media relative mt-2 inline-block max-w-[360px] overflow-hidden rounded-xl border border-white/10 bg-[#1E1F22]">
                {imgFailed ? (
                  <div className="flex h-28 w-56 flex-col items-center justify-center gap-1 px-4 text-center text-xs text-[#949BA4]">
                    <span>Imagen no disponible</span>
                    <span className="text-[10px] opacity-75">
                      Vuelve a subirla para guardarla permanentemente.
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenImage(message.attachmentUrl!)}
                    className="block"
                  >
                    <img
                      src={message.attachmentUrl}
                      alt={message.attachmentName || 'Imagen adjunta'}
                      referrerPolicy="no-referrer"
                      onError={() => setImgFailed(true)}
                      className="max-h-[320px] w-auto object-contain"
                    />
                  </button>
                )}
                {message.attachmentType === 'gif' && (
                  <>
                    <span className="pointer-events-none absolute left-2 top-2 rounded bg-black/65 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                      GIF
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onToggleFavGif(
                          message.attachmentUrl!,
                          message.attachmentName || 'GIF',
                        )
                      }
                      aria-label={
                        isFavGif ? 'Quitar GIF de favoritos' : 'Guardar GIF en favoritos'
                      }
                      className={`absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 transition-opacity ${
                        isFavGif
                          ? 'text-[#FB7185] opacity-100'
                          : 'text-white opacity-0 group-hover/media:opacity-100'
                      }`}
                    >
                      <Heart className={`h-3.5 w-3.5 ${isFavGif ? 'fill-current' : ''}`} />
                    </button>
                  </>
                )}
              </div>
            )}

          {message.failed && onRetry && (
            <button
              type="button"
              onClick={() => onRetry(message)}
              className="mt-1 block text-xs font-medium text-[#EF4444] hover:underline"
            >
              No se envió. Toca para reintentar.
            </button>
          )}

          {/* Reactions bar */}
          {message.reactions.length > 0 && message.id > 0 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {message.reactions.map((rx) => {
                const reacted = rx.userIds.includes(currentUserId);
                const customId = parseCustomEmojiId(rx.emoji);
                const custom = customId ? emojiById.get(customId) : undefined;

                return (
                  <button
                    key={rx.emoji}
                    type="button"
                    onClick={() => canReact && onToggleReaction(message.id, rx.emoji)}
                    title={custom ? custom.shortcode : rx.emoji}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2 text-xs font-semibold transition-colors ${
                      reacted
                        ? 'border-[#14B8A6] bg-[#14B8A6]/20 text-[#0F766E] dark:text-[#CCFBF1]'
                        : 'border-transparent bg-black/5 dark:bg-[#232428] text-[var(--hilo-muted)] hover:border-white/20'
                    }`}
                  >
                    {custom ? (
                      <CustomEmojiImg
                        src={custom.imageUrl}
                        shortcode={custom.shortcode}
                        className="h-4 w-4 object-contain"
                      />
                    ) : (
                      <span className="text-[15px] leading-none">{rx.emoji}</span>
                    )}
                    <span className="font-mono text-[12px] tabular-nums">
                      {rx.count}
                    </span>
                  </button>
                );
              })}
              {canReact && (
                <button
                  type="button"
                  onClick={() => onOpenReactionPicker(message.id)}
                  aria-label="Añadir reacción"
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-black/5 dark:bg-[#232428] text-[var(--hilo-muted)] hover:text-[var(--hilo-text)]"
                >
                  <SmilePlus className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Hover action toolbar */}
      {message.id > 0 && (
        <div className="pointer-events-none absolute -top-3.5 right-3 z-10 flex items-center gap-0.5 rounded-lg border border-white/10 bg-white dark:bg-[#313338] p-0.5 opacity-0 shadow-md transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100">
          {canReact &&
            QUICK_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => onToggleReaction(message.id, emoji)}
                title={`Reaccionar con ${emoji}`}
                className="flex h-7 w-7 items-center justify-center rounded text-[15px] hover:bg-black/5 dark:hover:bg-white/10"
              >
                {emoji}
              </button>
            ))}
          {canReact && (
            <>
              <span className="mx-0.5 h-4 w-px bg-black/10 dark:bg-white/15" />
              <button
                type="button"
                onClick={() => onOpenReactionPicker(message.id)}
                title="Añadir reacción"
                aria-label="Añadir reacción"
                className="flex h-7 w-7 items-center justify-center rounded text-[var(--hilo-muted)] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[var(--hilo-text)]"
              >
                <SmilePlus className="h-4 w-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => onReply(message)}
            title="Responder"
            aria-label="Responder"
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--hilo-muted)] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[var(--hilo-text)]"
          >
            <Reply className="h-4 w-4" />
          </button>
          {message.body && (
            <button
              type="button"
              onClick={() => void handleCopy()}
              title={copied ? '¡Copiado!' : 'Copiar texto'}
              aria-label="Copiar texto"
              className="flex h-7 w-7 items-center justify-center rounded text-[var(--hilo-muted)] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[var(--hilo-text)]"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#22C55E]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              onClick={() => onDelete(message.id)}
              title="Borrar mensaje"
              aria-label="Borrar mensaje"
              className="flex h-7 w-7 items-center justify-center rounded text-[var(--hilo-muted)] hover:bg-red-500/20 hover:text-red-400"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
