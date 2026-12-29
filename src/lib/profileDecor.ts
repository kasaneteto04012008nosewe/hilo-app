export interface DecorOption {
  id: string;
  label: string;
  preview: string;
  ringClass?: string;
}

export const AVATAR_FRAMES: DecorOption[] = [
  { id: 'none', label: 'Sin marco', preview: '○' },
  { id: 'sakura', label: 'Sakura', preview: '🌸', ringClass: 'ring-[#F9A8D4] shadow-[0_0_16px_rgba(244,114,182,0.75)]' },
  { id: 'hearts', label: 'Corazones', preview: '💖', ringClass: 'ring-[#FB7185] shadow-[0_0_18px_rgba(251,113,133,0.85)]' },
  { id: 'stars', label: 'Estrellas', preview: '⭐', ringClass: 'ring-[#FDE047] shadow-[0_0_18px_rgba(250,204,21,0.8)]' },
  { id: 'neon', label: 'Neón Cyber', preview: '⚡', ringClass: 'ring-[#22D3EE] shadow-[0_0_18px_rgba(34,211,238,0.85)]' },
  { id: 'galaxy', label: 'Galaxia', preview: '🌌', ringClass: 'ring-[#C084FC] shadow-[0_0_20px_rgba(168,85,247,0.9)]' },
  { id: 'bunnies', label: 'Conejitos', preview: '🐰', ringClass: 'ring-[#FBCFE8] shadow-[0_0_16px_rgba(249,168,212,0.8)]' },
  { id: 'fire', label: 'Fuego', preview: '🔥', ringClass: 'ring-[#FB923C] shadow-[0_0_18px_rgba(249,115,22,0.85)]' },
];

export const CARD_EFFECTS: Array<{ id: string; label: string; emoji: string }> = [
  { id: 'none', label: 'Ninguno', emoji: '—' },
  { id: 'sparkles', label: 'Destellos', emoji: '✨' },
  { id: 'hearts', label: 'Corazones flotantes', emoji: '💗' },
  { id: 'stars', label: 'Lluvia de estrellas', emoji: '⭐' },
  { id: 'bunnies', label: 'Conejitos kawaii', emoji: '🐰' },
  { id: 'cyber', label: 'Chispas neón', emoji: '💎' },
  { id: 'sakura', label: 'Pétalos sakura', emoji: '🌸' },
];

export const PROFILE_BADGES: Array<{ id: string; label: string; icon: string }> = [
  { id: 'gamer', label: 'Gamer', icon: '🎮' },
  { id: 'music', label: 'Música', icon: '🎧' },
  { id: 'art', label: 'Arte', icon: '🎨' },
  { id: 'dev', label: 'Dev', icon: '💻' },
  { id: 'mod', label: 'Mod', icon: '🛡️' },
  { id: 'coffee', label: 'Café', icon: '☕' },
  { id: 'star', label: 'VIP', icon: '🌟' },
  { id: 'cat', label: 'Michis', icon: '🐱' },
  { id: 'crown', label: 'Corona', icon: '👑' },
  { id: 'gift', label: 'Regalos', icon: '🎁' },
  { id: 'sword', label: 'RPG', icon: '⚔️' },
  { id: 'rocket', label: 'Hilo OG', icon: '🚀' },
];

export const SOCIAL_PLATFORMS: Array<{
  id: string;
  label: string;
  color: string;
  placeholder: string;
}> = [
  { id: 'github', label: 'GitHub', color: '#24292F', placeholder: 'https://github.com/tu_usuario' },
  { id: 'x', label: 'X / Twitter', color: '#000000', placeholder: 'https://x.com/tu_usuario' },
  { id: 'instagram', label: 'Instagram', color: '#E1306C', placeholder: 'https://instagram.com/tu_usuario' },
  { id: 'youtube', label: 'YouTube', color: '#FF0000', placeholder: 'https://youtube.com/@tu_canal' },
  { id: 'twitch', label: 'Twitch', color: '#9146FF', placeholder: 'https://twitch.tv/tu_canal' },
  { id: 'tiktok', label: 'TikTok', color: '#111111', placeholder: 'https://tiktok.com/@tu_usuario' },
  { id: 'steam', label: 'Steam', color: '#1B2838', placeholder: 'https://steamcommunity.com/id/tu_id' },
  { id: 'spotify', label: 'Spotify', color: '#1DB954', placeholder: 'https://open.spotify.com/user/...' },
  { id: 'discord', label: 'Discord', color: '#5865F2', placeholder: 'https://discord.com/users/...' },
  { id: 'web', label: 'Sitio web', color: '#0F766E', placeholder: 'https://tu-sitio.com' },
];

export const USER_STATUS_OPTIONS = [
  {
    id: 'online' as const,
    label: 'En línea',
    description: 'Activo y disponible para chatear',
    color: '#22C55E',
  },
  {
    id: 'idle' as const,
    label: 'Ausente',
    description: 'Se activa automáticamente tras 10 minutos sin actividad',
    color: '#F59E0B',
  },
  {
    id: 'dnd' as const,
    label: 'No molestar',
    description: 'Sin sonidos ni notificaciones emergentes',
    color: '#EF4444',
  },
  {
    id: 'invisible' as const,
    label: 'Invisible',
    description: 'Te ves desconectado, pero todo sigue funcionando',
    color: '#6B7280',
  },
];
