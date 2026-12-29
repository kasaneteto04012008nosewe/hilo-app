import { useState } from 'react';
import { AVATAR_FRAMES } from '../lib/profileDecor.ts';
import type { UserStatus } from '../lib/types.ts';

interface AvatarProps {
  src?: string | null;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  status?: UserStatus;
  showPresence?: boolean;
  frameId?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-7 w-7 text-[11px]',
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-14 w-14 text-base',
  xl: 'h-24 w-24 text-2xl',
};

const DOT_SIZES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-2.5 w-2.5',
  sm: 'h-3 w-3',
  md: 'h-3 w-3',
  lg: 'h-3.5 w-3.5',
  xl: 'h-5 w-5',
};

const TONE_CLASSES = [
  'bg-[#E6F4F1] text-[#0F766E]',
  'bg-[#EBF0F7] text-[#334155]',
  'bg-[#F1EFF6] text-[#4338CA]',
  'bg-[#F5EFE6] text-[#9A3412]',
  'bg-[#EAF2EE] text-[#166534]',
];

function getInitials(name: string): string {
  const cleaned = name.trim().replace(/^@+/, '');
  if (!cleaned) return '?';
  const parts = cleaned.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function getToneClass(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return TONE_CLASSES[Math.abs(hash) % TONE_CLASSES.length]!;
}

export function Avatar({
  src,
  name,
  size = 'md',
  online = false,
  status,
  showPresence = false,
  frameId,
}: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src) && failedSrc !== src;
  const frame =
    frameId && frameId !== 'none'
      ? AVATAR_FRAMES.find((f) => f.id === frameId)
      : undefined;

  const effectiveStatus: UserStatus | 'offline' = status
    ? status === 'invisible'
      ? 'offline'
      : online || showPresence
        ? status
        : 'offline'
    : online
      ? 'online'
      : 'offline';

  return (
    <div className="relative inline-flex shrink-0 select-none">
      <div
        className={`vc-avatar-wrap relative rounded-full ${
          frame?.ringClass
            ? `p-[2px] ring-[2.5px] ${frame.ringClass} decor-ring-pulse`
            : ''
        }`}
      >
        {showImage ? (
          <img
            src={src!}
            alt={`Foto de ${name}`}
            referrerPolicy="no-referrer"
            onError={() => setFailedSrc(src!)}
            className={`vc-avatar ${SIZE_CLASSES[size]} rounded-full object-cover bg-[#EEF0F3]`}
          />
        ) : (
          <div
            aria-label={`Avatar de ${name}`}
            className={`vc-avatar ${SIZE_CLASSES[size]} ${getToneClass(name)} flex items-center justify-center rounded-full font-display font-semibold`}
          >
            {getInitials(name)}
          </div>
        )}
        {frame && size !== 'xs' && size !== 'sm' && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-1 -top-1 text-sm drop-shadow"
          >
            {frame.preview}
          </span>
        )}
      </div>

      {showPresence && (
        <>
          {effectiveStatus === 'online' && (
            <span
              aria-label="En línea"
              className={`${DOT_SIZES[size]} absolute bottom-0 right-0 rounded-full bg-[#22C55E] ring-2 ring-[var(--hilo-sidebar)]`}
            />
          )}
          {effectiveStatus === 'idle' && (
            <span
              aria-label="Ausente"
              className={`${DOT_SIZES[size]} absolute bottom-0 right-0 flex items-center justify-center rounded-full bg-[#F59E0B] ring-2 ring-[var(--hilo-sidebar)]`}
            >
              <span className="h-[52%] w-[52%] -translate-x-[16%] -translate-y-[16%] rounded-full bg-[var(--hilo-sidebar)]" />
            </span>
          )}
          {effectiveStatus === 'dnd' && (
            <span
              aria-label="No molestar"
              className={`${DOT_SIZES[size]} absolute bottom-0 right-0 flex items-center justify-center rounded-full bg-[#EF4444] ring-2 ring-[var(--hilo-sidebar)]`}
            >
              <span className="h-[22%] w-[62%] rounded-full bg-white" />
            </span>
          )}
          {effectiveStatus === 'offline' && status !== undefined && (
            <span
              aria-label="Desconectado"
              className={`${DOT_SIZES[size]} absolute bottom-0 right-0 flex items-center justify-center rounded-full bg-[#6B7280] ring-2 ring-[var(--hilo-sidebar)]`}
            >
              <span className="h-[46%] w-[46%] rounded-full bg-[var(--hilo-sidebar)]" />
            </span>
          )}
        </>
      )}
    </div>
  );
}
