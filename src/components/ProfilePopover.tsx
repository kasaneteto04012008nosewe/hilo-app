import { useEffect } from 'react';
import { ExternalLink, Gamepad2, MessageSquare, X } from 'lucide-react';
import {
  PROFILE_BADGES,
  SOCIAL_PLATFORMS,
  USER_STATUS_OPTIONS,
} from '../lib/profileDecor.ts';
import type { ProfileDecor, SocialLink, UserStatus } from '../lib/types.ts';
import { Avatar } from './Avatar.tsx';

export interface ProfileCardData {
  id: number;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bannerUrl?: string | null;
  bannerColor?: string;
  bio?: string | null;
  online?: boolean;
  status?: UserStatus;
  customStatus?: string | null;
  socialLinks?: SocialLink[];
  profileDecor?: ProfileDecor;
  role?: 'owner' | 'admin' | 'member';
}

interface ProfilePopoverProps {
  profile: ProfileCardData;
  isMe?: boolean;
  onClose: () => void;
  onStartDm?: (userId: number) => void;
  onEditProfile?: () => void;
}

const EFFECT_PARTICLES: Record<string, string[]> = {
  sparkles: ['✨', '⭐', '💫', '✨', '🌟', '✨'],
  hearts: ['💖', '💗', '💕', '💘', '💗', '💞'],
  stars: ['⭐', '🌟', '✨', '⭐', '💫', '🌟'],
  bunnies: ['🐰', '🎀', '💗', '🐰', '✨', '🌸'],
  cyber: ['⚡', '💎', '🔷', '✨', '💠', '⚡'],
  sakura: ['🌸', '🌺', '🌸', '💮', '🌸', '✨'],
};

export function ProfilePopover({
  profile,
  isMe = false,
  onClose,
  onStartDm,
  onEditProfile,
}: ProfilePopoverProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const decor = profile.profileDecor ?? {};
  const bannerColor = profile.bannerColor || '#0F766E';
  const label = profile.displayName || profile.username;
  const c1 = decor.cardColor1 || '#1E1B4B';
  const c2 = decor.cardColor2 || '#111214';
  const hasCustomCard = Boolean(decor.cardColor1 || decor.cardColor2);
  const particles =
    decor.cardEffect && decor.cardEffect !== 'none'
      ? EFFECT_PARTICLES[decor.cardEffect] ?? []
      : [];
  const stickers = (decor.stickers ?? []).slice(0, 6);
  const badges = (decor.badges ?? [])
    .map((id) => PROFILE_BADGES.find((b) => b.id === id))
    .filter(Boolean);
  const statusMeta = USER_STATUS_OPTIONS.find((s) => s.id === profile.status);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Perfil de ${label}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="relative w-full max-w-[380px] overflow-hidden rounded-3xl border border-white/15 shadow-2xl"
        style={{
          background: hasCustomCard
            ? `linear-gradient(160deg, ${c1} 0%, ${c2} 100%)`
            : 'var(--hilo-panel)',
          color: hasCustomCard ? '#F9FAFB' : 'var(--hilo-text)',
        }}
      >
        {/* Animated card effect particles */}
        {particles.length > 0 && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden z-20">
            {particles.map((em, idx) => (
              <span
                key={idx}
                className="decor-fall absolute text-lg select-none"
                style={{
                  left: `${10 + idx * 15}%`,
                  animationDelay: `${idx * 0.9}s`,
                  animationDuration: `${5 + (idx % 3) * 1.4}s`,
                }}
              >
                {em}
              </span>
            ))}
          </div>
        )}

        {/* Decorative floating stickers */}
        {stickers.map((st, idx) => {
          const positions = [
            'right-12 top-3',
            'left-3 top-2',
            'right-3 top-28',
            'left-2 bottom-28',
            'right-4 bottom-24',
            'right-20 top-20',
          ];
          return (
            <span
              key={idx}
              aria-hidden="true"
              className={`decor-float pointer-events-none absolute z-20 text-3xl drop-shadow-lg select-none ${positions[idx] ?? ''}`}
              style={{ animationDelay: `${idx * 0.45}s` }}
            >
              {st}
            </span>
          );
        })}

        {/* Banner */}
        <div
          className="relative h-28 w-full overflow-hidden"
          style={{ backgroundColor: bannerColor }}
        >
          {profile.bannerUrl && (
            <img
              src={profile.bannerUrl}
              alt={`Banner de ${label}`}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar perfil"
            className="absolute right-3 top-3 z-30 flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/75"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="relative z-10 px-5 pb-5">
          <div className="-mt-12 mb-3 flex items-end justify-between">
            <div className="rounded-full p-1" style={{ backgroundColor: hasCustomCard ? c1 : 'var(--hilo-panel)' }}>
              <Avatar
                src={profile.avatarUrl}
                name={label}
                size="xl"
                online={profile.online}
                status={profile.status}
                showPresence={profile.online !== undefined || profile.status !== undefined}
                frameId={decor.avatarFrame}
              />
            </div>

            {profile.customStatus && (
              <div className="mb-1 max-w-[180px] rounded-2xl border border-white/15 bg-black/40 px-3 py-1.5 text-xs text-white backdrop-blur-md">
                {profile.customStatus}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-white/10 bg-black/30 p-4 backdrop-blur-md">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-lg font-bold text-white">
                {label}
              </h3>
              {profile.role === 'owner' && (
                <span className="rounded bg-[#14B8A6]/25 px-1.5 py-0.5 text-[10px] font-bold text-[#5EEAD4]">
                  Propietario
                </span>
              )}
              {profile.role === 'admin' && (
                <span className="rounded bg-[#F59E0B]/25 px-1.5 py-0.5 text-[10px] font-bold text-[#FCD34D]">
                  Admin
                </span>
              )}
            </div>
            <p className="text-xs text-white/70">
              @{profile.username}
              {statusMeta
                ? ` · ${statusMeta.label}`
                : profile.online
                  ? ' · En línea'
                  : ''}
            </p>

            {/* Profile Badges */}
            {badges.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                {badges.map((b) => (
                  <span
                    key={b!.id}
                    title={b!.label}
                    className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-xs font-medium text-white"
                  >
                    <span>{b!.icon}</span>
                    <span>{b!.label}</span>
                  </span>
                ))}
              </div>
            )}

            {/* Bio */}
            {profile.bio && (
              <div className="mt-3 border-t border-white/10 pt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-white/60">
                  Sobre mí
                </p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-white/90">
                  {profile.bio}
                </p>
              </div>
            )}

            {/* Activity Card (e.g. Jugando ...) */}
            {decor.activityTitle && (
              <div className="mt-3 rounded-xl border border-white/10 bg-black/35 p-3">
                <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-white/60">
                  <Gamepad2 className="h-3.5 w-3.5 text-[#4ADE80]" />
                  <span>Actividad</span>
                </p>
                <p className="mt-1 text-sm font-bold text-white">
                  {decor.activityTitle}
                </p>
                {decor.activitySubtitle && (
                  <p className="text-xs text-white/75">{decor.activitySubtitle}</p>
                )}
                {decor.activityUrl && (
                  <a
                    href={decor.activityUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-white/15 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>{decor.activityLabel || 'Ver enlace'}</span>
                  </a>
                )}
              </div>
            )}

            {/* Social Links */}
            {profile.socialLinks && profile.socialLinks.length > 0 && (
              <div className="mt-3 border-t border-white/10 pt-3">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-white/60">
                  Redes conectadas
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {profile.socialLinks.map((link, i) => {
                    const meta = SOCIAL_PLATFORMS.find((p) => p.id === link.platform);
                    return (
                      <a
                        key={`${link.platform}-${i}`}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/20"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: meta?.color || '#14B8A6' }}
                        />
                        <span>{link.label || meta?.label || link.platform}</span>
                        <ExternalLink className="h-3 w-3 opacity-70" />
                      </a>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-4">
              {isMe && onEditProfile ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEditProfile();
                  }}
                  className="flex h-10 w-full items-center justify-center rounded-xl bg-[#14B8A6] text-sm font-semibold text-white hover:bg-[#0D9488]"
                >
                  Editar y decorar perfil
                </button>
              ) : (
                !isMe &&
                onStartDm && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onStartDm(profile.id);
                    }}
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#14B8A6] text-sm font-semibold text-white hover:bg-[#0D9488]"
                  >
                    <MessageSquare className="h-4 w-4" />
                    <span>Enviar mensaje</span>
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
