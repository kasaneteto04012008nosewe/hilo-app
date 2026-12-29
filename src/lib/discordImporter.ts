import { db } from '../db/index.ts';
import {
  channels,
  messages,
  serverMembers,
  serverRoles,
  servers,
} from '../db/schema.ts';
import {
  ensureDefaultServerBots,
  ensureServerEveryoneRole,
} from '../db/queriesExtra.ts';
import { DEFAULT_EVERYONE_PERMISSIONS } from './permissions.ts';
import { generateInviteCode } from './security.ts';

interface DiscordRole {
  id: string;
  name: string;
  color: number;
  position: number;
  permissions: string;
  mentionable: boolean;
}

interface DiscordChannel {
  id: string;
  name: string;
  type: number; // 0 text, 2 voice, 4 category, 5 announcement, 13 stage, 15 forum
  topic?: string | null;
  parent_id?: string | null;
  position: number;
}

interface DiscordGuild {
  id: string;
  name: string;
  description?: string | null;
  icon?: string | null;
}

interface DiscordMessage {
  id: string;
  content: string;
  timestamp: string;
  author?: {
    username?: string;
    global_name?: string | null;
    bot?: boolean;
  };
}

function mapDiscordPermissions(bitString: string): Record<string, boolean> {
  let bits = 0n;
  try {
    bits = BigInt(bitString || '0');
  } catch {
    return { ...DEFAULT_EVERYONE_PERMISSIONS };
  }
  const has = (flag: bigint) => (bits & flag) === flag;
  const admin = has(1n << 3n);
  return {
    administrator: admin,
    manage_server: admin || has(1n << 5n),
    manage_roles: admin || has(1n << 28n),
    manage_channels: admin || has(1n << 4n),
    manage_messages: admin || has(1n << 13n),
    kick_members: admin || has(1n << 1n),
    ban_members: admin || has(1n << 2n),
    timeout_members: admin || has(1n << 40n),
    view_channel: admin || has(1n << 10n),
    send_messages: admin || has(1n << 11n),
    attach_files: admin || has(1n << 15n),
    add_reactions: admin || has(1n << 6n),
    create_polls: admin || has(1n << 11n),
    mention_everyone: admin || has(1n << 17n),
    connect_voice: admin || has(1n << 20n),
    speak_voice: admin || has(1n << 21n),
    stream_video: admin || has(1n << 9n),
  };
}

function intToHex(color: number): string {
  if (!color || color <= 0) return '';
  return `#${color.toString(16).padStart(6, '0').toUpperCase()}`;
}

async function discordGet<T>(token: string, endpoint: string): Promise<T> {
  const resp = await fetch(`https://discord.com/api/v10${endpoint}`, {
    headers: {
      Authorization: `Bot ${token}`,
      'Content-Type': 'application/json',
    },
  });
  if (resp.status === 401) {
    throw new Error('Token de bot inválido o revocado.');
  }
  if (resp.status === 403) {
    throw new Error('El bot no tiene permisos suficientes o no está en ese servidor.');
  }
  if (resp.status === 404) {
    throw new Error('No se encontró ese servidor (revisa el Guild ID y que el bot esté invitado).');
  }
  if (!resp.ok) {
    throw new Error(`Discord respondió con estado ${resp.status}.`);
  }
  return (await resp.json()) as T;
}

export async function importDiscordServer(params: {
  ownerId: number;
  botToken: string;
  guildId: string;
  importMessages?: boolean;
}): Promise<{
  serverId: number;
  serverName: string;
  rolesImported: number;
  channelsImported: number;
  messagesImported: number;
  warnings: string[];
}> {
  const token = params.botToken.trim();
  const guildId = params.guildId.trim();
  if (!/^\d{15,22}$/.test(guildId)) {
    throw new Error('El ID del servidor (Guild ID) debe contener solo números (15–22 dígitos).');
  }

  const warnings: string[] = [];

  // 1. Fetch guild info, channels, and roles from Discord API v10
  const guild = await discordGet<DiscordGuild>(token, `/guilds/${guildId}`);
  const discordChannels = await discordGet<DiscordChannel[]>(token, `/guilds/${guildId}/channels`);
  let discordRoles: DiscordRole[] = [];
  try {
    discordRoles = await discordGet<DiscordRole[]>(token, `/guilds/${guildId}/roles`);
  } catch {
    warnings.push('No se pudieron leer los roles de Discord (se creó @everyone por defecto).');
  }

  // 2. Build icon URL if available
  const iconUrl = guild.icon
    ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.${guild.icon.startsWith('a_') ? 'gif' : 'png'}?size=256`
    : null;

  // 3. Create Hilo server
  const [srv] = await db
    .insert(servers)
    .values({
      name: guild.name.slice(0, 60),
      description: guild.description?.slice(0, 240) || 'Importado desde Discord.',
      iconUrl,
      ownerId: params.ownerId,
      inviteCode: generateInviteCode(),
    })
    .returning();

  await db.insert(serverMembers).values({
    serverId: srv!.id,
    userId: params.ownerId,
    role: 'owner',
  });

  await ensureServerEveryoneRole(srv!.id);
  await ensureDefaultServerBots(srv!.id);

  // 4. Import roles (skip @everyone & managed bots if needed)
  let rolesImported = 0;
  const rolesToInsert = discordRoles
    .filter((r) => r.name !== '@everyone')
    .sort((a, b) => a.position - b.position)
    .slice(0, 50);

  if (rolesToInsert.length > 0) {
    await db.insert(serverRoles).values(
      rolesToInsert.map((r, idx) => ({
        serverId: srv!.id,
        name: r.name.slice(0, 40),
        color: intToHex(r.color),
        position: idx + 1,
        isDefault: false,
        mentionable: Boolean(r.mentionable),
        permissions: mapDiscordPermissions(r.permissions),
      })),
    );
    rolesImported = rolesToInsert.length;
  }

  // 5. Import categories & channels
  const categoryMap = new Map<string, string>();
  for (const ch of discordChannels) {
    if (ch.type === 4) {
      categoryMap.set(ch.id, ch.name.slice(0, 32));
    }
  }

  const supportedChannels = discordChannels
    .filter((ch) => [0, 2, 5, 13, 15].includes(ch.type))
    .sort((a, b) => a.position - b.position)
    .slice(0, 60);

  const createdChannels: Array<{ discordId: string; hiloId: number; type: string }> = [];
  for (let i = 0; i < supportedChannels.length; i += 1) {
    const ch = supportedChannels[i]!;
    const mappedType =
      ch.type === 2 || ch.type === 13
        ? 'voice'
        : ch.type === 5
          ? 'announcement'
          : ch.name.toLowerCase().includes('regla') || ch.name.toLowerCase().includes('info')
            ? 'info'
            : 'text';
    const category =
      (ch.parent_id && categoryMap.get(ch.parent_id)) ||
      (mappedType === 'voice'
        ? 'Voz'
        : mappedType === 'info' || mappedType === 'announcement'
          ? 'Información'
          : 'Texto');

    const [inserted] = await db
      .insert(channels)
      .values({
        serverId: srv!.id,
        name: ch.name.slice(0, 40),
        topic: ch.topic?.slice(0, 200) || null,
        category,
        type: mappedType,
        position: i,
      })
      .returning({ id: channels.id });

    if (inserted) {
      createdChannels.push({
        discordId: ch.id,
        hiloId: inserted.id,
        type: mappedType,
      });
    }
  }

  if (createdChannels.length === 0) {
    await db.insert(channels).values({
      serverId: srv!.id,
      name: 'general',
      category: 'Texto',
      type: 'text',
      position: 0,
    });
  }

  // 6. Optional: import last 15 messages per text channel (if bot has Message Content Intent)
  let messagesImported = 0;
  if (params.importMessages) {
    const textTargets = createdChannels
      .filter((c) => c.type === 'text' || c.type === 'announcement' || c.type === 'info')
      .slice(0, 10);

    let intentWarningAdded = false;
    for (const target of textTargets) {
      try {
        const list = await discordGet<DiscordMessage[]>(
          token,
          `/channels/${target.discordId}/messages?limit=15`,
        );
        const ordered = [...list].reverse();
        for (const dm of ordered) {
          if (!dm.content || !dm.content.trim()) {
            if (!intentWarningAdded) {
              warnings.push(
                'Algunos mensajes estaban vacíos. Activa "Message Content Intent" en el portal de Discord para importar el texto completo.',
              );
              intentWarningAdded = true;
            }
            continue;
          }
          const authorName =
            dm.author?.global_name || dm.author?.username || 'Usuario Discord';
          await db.insert(messages).values({
            channelId: target.hiloId,
            senderId: params.ownerId,
            body: dm.content.slice(0, 2000),
            botName: `${authorName} (Discord)`,
            botColor: '#5865F2',
            botAvatar: 'D',
            createdAt: new Date(dm.timestamp),
          });
          messagesImported += 1;
        }
      } catch {
        if (!intentWarningAdded) {
          warnings.push('No se pudieron leer mensajes de algunos canales (falta permiso Read Message History).');
          intentWarningAdded = true;
        }
      }
    }
  }

  return {
    serverId: srv!.id,
    serverName: srv!.name,
    rolesImported,
    channelsImported: createdChannels.length,
    messagesImported,
    warnings,
  };
}
