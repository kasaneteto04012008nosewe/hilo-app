import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  Check,
  ImagePlus,
  Link2,
  LogOut,
  Plus,
  Sparkles,
  Trash2,
  Type,
  User as UserIcon,
  X,
} from 'lucide-react';
import { apiFetch, uploadMediaFile } from '../lib/api.ts';
import {
  AVATAR_FRAMES,
  CARD_EFFECTS,
  PROFILE_BADGES,
  SOCIAL_PLATFORMS,
} from '../lib/profileDecor.ts';
import type { ProfileDecor, SocialLink, UserProfile } from '../lib/types.ts';
import { Avatar } from './Avatar.tsx';

interface ProfileSetupViewProps {
  user: UserProfile;
  isEditing?: boolean;
  onSaved: (user: UserProfile) => void;
  onCancel?: () => void;
  onLogout?: () => void;
}

const BANNER_COLORS = [
  '#0F766E',
  '#1D4ED8',
  '#4338CA',
  '#9333EA',
  '#BE185D',
  '#C2410C',
  '#15803D',
  '#1E293B',
];

const STICKER_PALETTE = [
  '⭐',
  '💖',
  '🐰',
  '🌸',
  '✨',
  '🎀',
  '🌙',
  '🔥',
  '⚡',
  '👑',
  '🎧',
  '🎮',
  '🦋',
  '🍀',
  '💎',
  '🐱',
];

const TYPING_EXAMPLES = [
  'está macheteando el teclado',
  'está cocinando un mensaje',
  'está invocando palabras',
  'está pensando qué decir',
  'está escribiendo con un dedo',
];

export function ProfileSetupView({
  user,
  isEditing = false,
  onSaved,
  onCancel,
  onLogout,
}: ProfileSetupViewProps) {
  const [tab, setTab] = useState<'basic' | 'decor' | 'socials' | 'typing'>('basic');
  const [username, setUsername] = useState(user.username || '');
  const [displayName, setDisplayName] = useState(user.displayName || '');
  const [bio, setBio] = useState(user.bio || '');
  const [customStatus, setCustomStatus] = useState(user.customStatus || '');
  const [customTypingText, setCustomTypingText] = useState(user.customTypingText || '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl);
  const [bannerUrl, setBannerUrl] = useState<string | null>(user.bannerUrl);
  const [bannerColor, setBannerColor] = useState(user.bannerColor || '#0F766E');

  const [socialLinks, setSocialLinks] = useState<SocialLink[]>(user.socialLinks ?? []);
  const [newPlatform, setNewPlatform] = useState(SOCIAL_PLATFORMS[0]!.id);
  const [newLabel, setNewLabel] = useState('');
  const [newUrl, setNewUrl] = useState('');

  const [decor, setDecor] = useState<ProfileDecor>(user.profileDecor ?? {});

  const [checking, setChecking] = useState(false);
  const [availability, setAvailability] = useState<{
    available: boolean;
    normalized: string;
    reason?: string;
  } | null>(null);

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);

  const normalizedInput = username.trim().replace(/^@+/, '').toLowerCase();

  useEffect(() => {
    if (!normalizedInput) {
      setAvailability(null);
      setChecking(false);
      return;
    }
    if (user.username && normalizedInput === user.username.toLowerCase()) {
      setAvailability({ available: true, normalized: normalizedInput });
      setChecking(false);
      return;
    }
    let cancelled = false;
    setChecking(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiFetch<{
          available: boolean;
          normalized: string;
          reason?: string;
        }>(`/api/users/check-username?username=${encodeURIComponent(normalizedInput)}`);
        if (!cancelled) setAvailability(res);
      } catch {
        if (!cancelled) setAvailability(null);
      } finally {
        if (!cancelled) setChecking(false);
      }
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [normalizedInput, user.username]);

  async function handleUpload(
    e: ChangeEvent<HTMLInputElement>,
    setter: (url: string) => void,
    setBusy: (v: boolean) => void,
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const uploaded = await uploadMediaFile(file);
      if (uploaded.type === 'video' || uploaded.type === 'audio') {
        throw new Error('Usa JPG, PNG, WebP o GIF animado.');
      }
      setter(uploaded.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir el archivo.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  }

  function addSocialLink() {
    const trimmedUrl = newUrl.trim();
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      setError('El enlace debe empezar por https://');
      return;
    }
    if (socialLinks.length >= 10) {
      setError('Máximo 10 redes sociales.');
      return;
    }
    const meta = SOCIAL_PLATFORMS.find((p) => p.id === newPlatform);
    setError(null);
    setSocialLinks((prev) => [
      ...prev,
      {
        platform: newPlatform,
        label: newLabel.trim() || meta?.label || newPlatform,
        url: trimmedUrl,
      },
    ]);
    setNewLabel('');
    setNewUrl('');
  }

  function toggleSticker(s: string) {
    setDecor((prev) => {
      const list = prev.stickers ?? [];
      if (list.includes(s)) {
        return { ...prev, stickers: list.filter((item) => item !== s) };
      }
      if (list.length >= 6) return prev;
      return { ...prev, stickers: [...list, s] };
    });
  }

  function toggleBadge(id: string) {
    setDecor((prev) => {
      const list = prev.badges ?? [];
      if (list.includes(id)) {
        return { ...prev, badges: list.filter((item) => item !== id) };
      }
      if (list.length >= 8) return prev;
      return { ...prev, badges: [...list, id] };
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!normalizedInput) {
      setError('Elige un nombre de usuario.');
      return;
    }
    if (availability && !availability.available) {
      setError(availability.reason || 'Ese nombre de usuario no está disponible.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/users/profile', {
        method: 'PUT',
        body: JSON.stringify({
          username: normalizedInput,
          displayName: displayName.trim() || null,
          avatarUrl,
          bannerUrl,
          bannerColor,
          bio: bio.trim() || null,
          customStatus: customStatus.trim() || null,
          customTypingText: customTypingText.trim() || null,
          socialLinks,
          profileDecor: decor,
        }),
      });
      onSaved(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar tu perfil.');
    } finally {
      setSaving(false);
    }
  }

  const previewName = displayName.trim() || normalizedInput || user.email;

  const content = (
    <div className="chat-scroll max-h-[92vh] w-full max-w-[540px] overflow-y-auto rounded-2xl border border-white/10 bg-[#232428] text-[#F2F3F5] shadow-2xl">
      {/* Banner Preview */}
      <div
        className="relative h-32 w-full overflow-hidden"
        style={{ backgroundColor: bannerColor }}
      >
        {bannerUrl && (
          <img
            src={bannerUrl}
            alt="Vista previa del banner"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        )}
        <div className="absolute right-3 top-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => bannerInputRef.current?.click()}
            disabled={uploadingBanner}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-black/60 px-2.5 text-xs font-medium text-white backdrop-blur-sm hover:bg-black/80"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <span>
              {uploadingBanner ? 'Subiendo...' : bannerUrl ? 'Cambiar banner' : 'Banner / GIF'}
            </span>
          </button>
          {bannerUrl && (
            <button
              type="button"
              onClick={() => setBannerUrl(null)}
              aria-label="Quitar banner"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/60 text-white hover:bg-black/80"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          {isEditing && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              aria-label="Cerrar"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/60 text-white hover:bg-black/80"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <input
          ref={bannerInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={(e) => void handleUpload(e, setBannerUrl, setUploadingBanner)}
          className="hidden"
        />
      </div>

      <div className="px-6 pb-6">
        {/* Avatar */}
        <div className="-mt-12 mb-3 flex items-end justify-between gap-4">
          <div className="relative inline-flex rounded-full ring-4 ring-[#232428]">
            <Avatar
              src={avatarUrl}
              name={previewName}
              size="xl"
              frameId={decor.avatarFrame}
            />
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              disabled={uploadingAvatar}
              aria-label="Subir foto o GIF de perfil"
              className="absolute -bottom-0.5 -right-0.5 flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#232428] bg-[#14B8A6] text-white shadow hover:bg-[#0D9488] disabled:opacity-60"
            >
              <Camera className="h-4 w-4" />
            </button>
          </div>
          <div className="flex items-center gap-2 pb-1 text-xs">
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              disabled={uploadingAvatar}
              className="font-medium text-[#2DD4BF] hover:underline"
            >
              {uploadingAvatar ? 'Subiendo...' : 'Foto o GIF'}
            </button>
            {avatarUrl && (
              <>
                <span className="text-[#6D6F78]">·</span>
                <button
                  type="button"
                  onClick={() => setAvatarUrl(null)}
                  className="text-[#B5BAC1] hover:text-[#F87171]"
                >
                  Quitar
                </button>
              </>
            )}
          </div>
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={(e) => void handleUpload(e, setAvatarUrl, setUploadingAvatar)}
            className="hidden"
          />
        </div>

        <h2 className="font-display text-xl font-bold tracking-tight">
          {isEditing ? 'Editar y decorar perfil' : 'Configura tu perfil'}
        </h2>

        {/* Tabs */}
        {isEditing && (
          <div className="mt-3 grid grid-cols-4 gap-1 rounded-xl bg-[#1E1F22] p-1">
            {(
              [
                { id: 'basic', label: 'Básico', icon: UserIcon },
                { id: 'decor', label: 'Decoración', icon: Sparkles },
                { id: 'socials', label: 'Redes', icon: Link2 },
                { id: 'typing', label: 'Escribiendo', icon: Type },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  tab === id
                    ? 'bg-[#313338] text-white shadow'
                    : 'text-[#949BA4] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/15 px-3.5 py-2.5 text-xs text-red-300">
              {error}
            </div>
          )}

          {tab === 'basic' && (
            <>
              <div>
                <span className="mb-1.5 block text-xs font-medium text-[#B5BAC1]">
                  Color del banner
                </span>
                <div className="flex flex-wrap gap-2">
                  {BANNER_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setBannerColor(hex)}
                      aria-label={`Color ${hex}`}
                      className={`h-7 w-7 rounded-full transition-transform ${
                        bannerColor.toLowerCase() === hex.toLowerCase()
                          ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#232428]'
                          : 'hover:scale-105'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#B5BAC1]">
                    Nombre de usuario
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[#949BA4]">
                      @
                    </span>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value.replace(/^@+/, ''))}
                      placeholder="tu_usuario"
                      maxLength={24}
                      className="h-10 w-full rounded-xl bg-[#1E1F22] pl-7 pr-8 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#14B8A6]"
                    />
                    {normalizedInput && !checking && availability?.available && (
                      <Check className="absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#22C55E]" />
                    )}
                  </div>
                  <p
                    className={`mt-1 text-[11px] ${
                      checking
                        ? 'text-[#949BA4]'
                        : availability && !availability.available
                          ? 'text-red-400'
                          : availability?.available
                            ? 'text-[#4ADE80]'
                            : 'text-[#949BA4]'
                    }`}
                  >
                    {checking
                      ? 'Comprobando...'
                      : availability && !availability.available
                        ? availability.reason || 'En uso.'
                        : availability?.available
                          ? 'Disponible'
                          : '3–24 caracteres.'}
                  </p>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#B5BAC1]">
                    Nombre visible
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Cómo te verán"
                    maxLength={40}
                    className="h-10 w-full rounded-xl bg-[#1E1F22] px-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#14B8A6]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#B5BAC1]">
                  Estado personalizado
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={customStatus}
                  onChange={(e) => setCustomStatus(e.target.value)}
                  placeholder="Ej: No mandar DM por cosas del server 🎮"
                  className="h-10 w-full rounded-xl bg-[#1E1F22] px-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#14B8A6]"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-[#B5BAC1]">Biografía</label>
                  <span className="font-mono text-[11px] text-[#949BA4] tabular-nums">
                    {bio.length}/300
                  </span>
                </div>
                <textarea
                  rows={3}
                  maxLength={300}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Cuéntale algo sobre ti a tus amigos..."
                  className="w-full resize-none rounded-xl bg-[#1E1F22] px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#14B8A6]"
                />
              </div>
            </>
          )}

          {tab === 'decor' && (
            <div className="space-y-4">
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-[#B5BAC1]">
                  Marco de avatar animado
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {AVATAR_FRAMES.map((f) => {
                    const active = (decor.avatarFrame || 'none') === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setDecor((p) => ({ ...p, avatarFrame: f.id }))}
                        className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-[#14B8A6] bg-[#14B8A6]/15 text-white'
                            : 'border-white/10 bg-[#1E1F22] text-[#B5BAC1] hover:border-white/25'
                        }`}
                      >
                        <span className="text-lg">{f.preview}</span>
                        <span className="truncate">{f.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-semibold text-[#B5BAC1]">
                  Efecto animado en la tarjeta
                </span>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {CARD_EFFECTS.map((ef) => {
                    const active = (decor.cardEffect || 'none') === ef.id;
                    return (
                      <button
                        key={ef.id}
                        type="button"
                        onClick={() => setDecor((p) => ({ ...p, cardEffect: ef.id }))}
                        className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-xs font-medium ${
                          active
                            ? 'border-[#EC4899] bg-[#EC4899]/15 text-white'
                            : 'border-white/10 bg-[#1E1F22] text-[#B5BAC1]'
                        }`}
                      >
                        <span>{ef.emoji}</span>
                        <span className="truncate">{ef.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#B5BAC1]">
                    Color tarjeta (arriba)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={decor.cardColor1 || '#3B0764'}
                      onChange={(e) => setDecor((p) => ({ ...p, cardColor1: e.target.value }))}
                      className="h-9 w-12 cursor-pointer rounded border border-white/15 bg-transparent"
                    />
                    <span className="font-mono text-xs text-[#949BA4]">
                      {decor.cardColor1 || 'Defecto'}
                    </span>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#B5BAC1]">
                    Color tarjeta (abajo)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={decor.cardColor2 || '#111214'}
                      onChange={(e) => setDecor((p) => ({ ...p, cardColor2: e.target.value }))}
                      className="h-9 w-12 cursor-pointer rounded border border-white/15 bg-transparent"
                    />
                    <span className="font-mono text-xs text-[#949BA4]">
                      {decor.cardColor2 || 'Defecto'}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-semibold text-[#B5BAC1]">
                  Stickers flotantes (máx. 6)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {STICKER_PALETTE.map((st) => {
                    const active = (decor.stickers ?? []).includes(st);
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => toggleSticker(st)}
                        className={`flex h-9 w-9 items-center justify-center rounded-xl text-lg transition-all ${
                          active
                            ? 'bg-[#EC4899]/30 ring-2 ring-[#EC4899]'
                            : 'bg-[#1E1F22] hover:bg-[#313338]'
                        }`}
                      >
                        {st}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-semibold text-[#B5BAC1]">
                  Insignias (máx. 8)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {PROFILE_BADGES.map((b) => {
                    const active = (decor.badges ?? []).includes(b.id);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => toggleBadge(b.id)}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                          active
                            ? 'bg-[#14B8A6]/25 text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                            : 'bg-[#1E1F22] text-[#B5BAC1]'
                        }`}
                      >
                        <span>{b.icon}</span>
                        <span>{b.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#1E1F22] p-3 space-y-2.5">
                <p className="text-xs font-semibold text-white">
                  Tarjeta de actividad (ej. &quot;Jugando…&quot;)
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    maxLength={60}
                    value={decor.activityTitle || ''}
                    onChange={(e) => setDecor((p) => ({ ...p, activityTitle: e.target.value }))}
                    placeholder="Título (ej. The Sims 4)"
                    className="h-9 rounded-lg bg-[#2B2D31] px-3 text-xs text-white focus:outline-none"
                  />
                  <input
                    type="text"
                    maxLength={80}
                    value={decor.activitySubtitle || ''}
                    onChange={(e) => setDecor((p) => ({ ...p, activitySubtitle: e.target.value }))}
                    placeholder="Detalle (ej. Jugando hace 2h)"
                    className="h-9 rounded-lg bg-[#2B2D31] px-3 text-xs text-white focus:outline-none"
                  />
                  <input
                    type="text"
                    maxLength={300}
                    value={decor.activityUrl || ''}
                    onChange={(e) => setDecor((p) => ({ ...p, activityUrl: e.target.value }))}
                    placeholder="Enlace https://... (opcional)"
                    className="h-9 rounded-lg bg-[#2B2D31] px-3 text-xs text-white focus:outline-none"
                  />
                  <input
                    type="text"
                    maxLength={40}
                    value={decor.activityLabel || ''}
                    onChange={(e) => setDecor((p) => ({ ...p, activityLabel: e.target.value }))}
                    placeholder="Texto botón (ej. Ver en Steam)"
                    className="h-9 rounded-lg bg-[#2B2D31] px-3 text-xs text-white focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {tab === 'socials' && (
            <div className="space-y-3">
              <p className="text-xs text-[#949BA4]">
                Vincula tus redes sociales para que aparezcan en tu tarjeta de perfil.
              </p>

              {socialLinks.length > 0 && (
                <div className="space-y-1.5">
                  {socialLinks.map((link, idx) => (
                    <div
                      key={`${link.platform}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[#1E1F22] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-white">{link.label}</p>
                        <p className="truncate text-[#949BA4]">{link.url}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setSocialLinks((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-[#949BA4] hover:text-red-400"
                        aria-label="Eliminar red social"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-xl border border-white/10 bg-[#1E1F22] p-3 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={newPlatform}
                    onChange={(e) => setNewPlatform(e.target.value)}
                    className="h-9 rounded-lg bg-[#2B2D31] px-2.5 text-xs text-white focus:outline-none"
                  >
                    {SOCIAL_PLATFORMS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    maxLength={40}
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="Etiqueta (opcional)"
                    className="h-9 rounded-lg bg-[#2B2D31] px-2.5 text-xs text-white focus:outline-none"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={newUrl}
                    onChange={(e) => setNewUrl(e.target.value)}
                    placeholder={
                      SOCIAL_PLATFORMS.find((p) => p.id === newPlatform)?.placeholder ||
                      'https://...'
                    }
                    className="h-9 flex-1 rounded-lg bg-[#2B2D31] px-2.5 text-xs text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addSocialLink}
                    className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#14B8A6] px-3 text-xs font-semibold text-white hover:bg-[#0D9488]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Añadir</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'typing' && (
            <div className="space-y-3">
              <p className="text-xs text-[#949BA4]">
                Personaliza el texto que ven tus amigos cuando estás escribiendo.
              </p>
              <input
                type="text"
                maxLength={60}
                value={customTypingText}
                onChange={(e) => setCustomTypingText(e.target.value)}
                placeholder="Ej: está macheteando el teclado"
                className="h-10 w-full rounded-xl bg-[#1E1F22] px-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#14B8A6]"
              />
              <div className="rounded-xl border border-white/10 bg-[#1E1F22] px-3.5 py-2.5 text-xs text-[#B5BAC1]">
                Vista previa:{' '}
                <strong className="text-white">{previewName}</strong>{' '}
                {customTypingText.trim() || 'está escribiendo'}…
              </div>
              <div className="flex flex-wrap gap-1.5">
                {TYPING_EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => setCustomTypingText(ex)}
                    className="rounded-lg bg-[#1E1F22] px-2.5 py-1 text-[11px] text-[#B5BAC1] hover:bg-[#313338] hover:text-white"
                  >
                    {ex}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2 pt-2">
            <button
              type="submit"
              disabled={
                saving ||
                uploadingAvatar ||
                uploadingBanner ||
                checking ||
                !normalizedInput ||
                Boolean(availability && !availability.available)
              }
              className="flex h-11 w-full items-center justify-center rounded-xl bg-[#14B8A6] text-sm font-semibold text-white transition-colors hover:bg-[#0D9488] disabled:opacity-60"
            >
              {saving
                ? 'Guardando...'
                : isEditing
                  ? 'Guardar cambios'
                  : 'Guardar y entrar a los chats'}
            </button>
            {!isEditing && onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl text-xs font-medium text-[#B5BAC1] hover:bg-white/10"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Usar otra cuenta</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );

  if (isEditing) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-label="Editar perfil"
        onClick={(e) => {
          if (e.target === e.currentTarget && onCancel) onCancel();
        }}
      >
        {content}
      </div>
    );
  }

  return (
    <div className="hilo-main flex min-h-screen w-full items-center justify-center px-4 py-8">
      {content}
    </div>
  );
}
