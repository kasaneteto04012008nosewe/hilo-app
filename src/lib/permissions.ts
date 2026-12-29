export const PERMISSION_KEYS = [
  'administrator',
  'manage_server',
  'manage_roles',
  'manage_channels',
  'manage_messages',
  'manage_bots',
  'kick_members',
  'ban_members',
  'timeout_members',
  'view_channel',
  'send_messages',
  'attach_files',
  'add_reactions',
  'create_polls',
  'mention_everyone',
  'connect_voice',
  'speak_voice',
  'stream_video',
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export interface PermissionMeta {
  key: PermissionKey;
  label: string;
  description: string;
  category: 'server' | 'messages' | 'voice';
  channelOverridable?: boolean;
}

export const PERMISSION_LIST: PermissionMeta[] = [
  {
    key: 'administrator',
    label: 'Administrador',
    description: 'Acceso total a todos los canales, roles y ajustes del servidor.',
    category: 'server',
  },
  {
    key: 'manage_server',
    label: 'Gestionar servidor',
    description: 'Editar nombre, icono, banner, descripción y ver ajustes.',
    category: 'server',
  },
  {
    key: 'manage_roles',
    label: 'Gestionar roles',
    description: 'Crear, editar, borrar y asignar roles inferiores.',
    category: 'server',
  },
  {
    key: 'manage_channels',
    label: 'Gestionar canales',
    description: 'Crear, editar, reordenar y eliminar canales y sus permisos.',
    category: 'server',
  },
  {
    key: 'manage_bots',
    label: 'Gestionar bots',
    description: 'Activar, configurar bots integrados y crear bots propios.',
    category: 'server',
  },
  {
    key: 'kick_members',
    label: 'Expulsar miembros',
    description: 'Sacar personas del servidor (podrán volver con invitación).',
    category: 'server',
  },
  {
    key: 'ban_members',
    label: 'Banear miembros',
    description: 'Bloquear permanentemente a un miembro del servidor.',
    category: 'server',
  },
  {
    key: 'timeout_members',
    label: 'Silenciar miembros',
    description: 'Impedir temporalmente que alguien escriba o hable.',
    category: 'server',
  },
  {
    key: 'view_channel',
    label: 'Ver canal',
    description: 'Permite ver y entrar a este canal.',
    category: 'messages',
    channelOverridable: true,
  },
  {
    key: 'send_messages',
    label: 'Enviar mensajes',
    description: 'Escribir mensajes de texto en los canales permitidos.',
    category: 'messages',
    channelOverridable: true,
  },
  {
    key: 'manage_messages',
    label: 'Gestionar mensajes',
    description: 'Borrar mensajes de cualquier usuario. Herramienta de moderador.',
    category: 'messages',
    channelOverridable: true,
  },
  {
    key: 'attach_files',
    label: 'Adjuntar archivos',
    description: 'Subir imágenes, GIFs, videos y notas de audio.',
    category: 'messages',
    channelOverridable: true,
  },
  {
    key: 'add_reactions',
    label: 'Añadir reacciones',
    description: 'Reaccionar con emojis estándar o personalizados.',
    category: 'messages',
    channelOverridable: true,
  },
  {
    key: 'create_polls',
    label: 'Crear encuestas',
    description: 'Publicar encuestas interactivas en el chat.',
    category: 'messages',
    channelOverridable: true,
  },
  {
    key: 'mention_everyone',
    label: 'Mencionar @everyone y roles',
    description: 'Notificar a todos los miembros o roles completos.',
    category: 'messages',
    channelOverridable: true,
  },
  {
    key: 'connect_voice',
    label: 'Conectar a voz',
    description: 'Entrar a canales de voz del servidor.',
    category: 'voice',
    channelOverridable: true,
  },
  {
    key: 'speak_voice',
    label: 'Hablar en voz',
    description: 'Usar el micrófono en llamadas de voz.',
    category: 'voice',
    channelOverridable: true,
  },
  {
    key: 'stream_video',
    label: 'Video y pantalla',
    description: 'Activar la cámara o transmitir la pantalla en voz.',
    category: 'voice',
    channelOverridable: true,
  },
];

export const DEFAULT_EVERYONE_PERMISSIONS: Record<string, boolean> = {
  view_channel: true,
  send_messages: true,
  attach_files: true,
  add_reactions: true,
  create_polls: true,
  mention_everyone: true,
  connect_voice: true,
  speak_voice: true,
  stream_video: true,
};

export const CHANNEL_OVERRIDE_PERMISSIONS = PERMISSION_LIST.filter(
  (p) => p.channelOverridable,
);

export const ROLE_COLOR_PRESETS = [
  '#A855F7',
  '#F97316',
  '#FBBF24',
  '#4ADE80',
  '#2DD4BF',
  '#3B82F6',
  '#EC4899',
  '#94A3B8',
];
