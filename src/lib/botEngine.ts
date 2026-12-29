import { and, desc, eq, ilike } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { messages, serverBotScores, users } from '../db/schema.ts';
import {
  addBotPointsOrWarning,
  createPollRecord,
  ensureDefaultServerBots,
  getServerLeaderboard,
} from '../db/queriesExtra.ts';
import { createMessageIdempotent, deleteMessageById } from '../db/queries.ts';
import type { ChatMessage, WsServerEvent } from './types.ts';

type BroadcastFn = (userIds: number[], event: WsServerEvent) => void;

const TRIVIA_BANK = [
  { q: '¿Cuál es el planeta más grande del sistema solar?', a: 'Júpiter' },
  { q: '¿En qué año se lanzó el primer iPhone?', a: '2007' },
  { q: '¿Cuál es el océano más grande de la Tierra?', a: 'El Pacífico' },
  { q: '¿Qué lenguaje se usa principalmente para dar estilo a una web?', a: 'CSS' },
  { q: '¿Cuántos lados tiene un hexágono?', a: '6' },
  { q: '¿Cuál es el país con más islas del mundo?', a: 'Suecia' },
];

const EIGHT_BALL = [
  'Definitivamente sí.',
  'Todo apunta a que sí.',
  'Pregúntame más tarde.',
  'Mejor no te lo digo ahora.',
  'Mis fuentes dicen que no.',
  'Muy dudoso.',
  'Sin duda alguna.',
  'Depende de ti.',
];

const QUOTES = [
  'Lo hecho es mejor que lo perfecto.',
  'Cada gran comunidad empieza con dos amigos hablando.',
  'Un buen café y buena música resuelven medio día.',
  'La creatividad es inteligencia divirtiéndose.',
  'Hoy es buen momento para probar algo nuevo.',
];

const CHALLENGES = [
  'Manda el último meme que guardaste.',
  'Describe tu día usando solo 3 emojis.',
  'Recomienda una canción que te ponga de buen humor.',
  'Cuenta algo random que te haya pasado esta semana.',
  'Responde con un GIF a la persona de arriba.',
];

async function emitBotMessage(params: {
  channelId: number;
  senderId: number;
  botName: string;
  botColor: string;
  botAvatar: string;
  body: string;
  pollId?: number | null;
  memberIds: number[];
  broadcast: BroadcastFn;
}): Promise<ChatMessage> {
  const { message } = await createMessageIdempotent({
    channelId: params.channelId,
    senderId: params.senderId,
    body: params.body,
    pollId: params.pollId ?? null,
    botName: params.botName,
    botColor: params.botColor,
    botAvatar: params.botAvatar,
  });
  params.broadcast(params.memberIds, {
    type: 'message:created',
    conversationId: null,
    channelId: params.channelId,
    message,
  });
  return message;
}

export async function handleServerMessageForBots(params: {
  serverId: number;
  channelId: number;
  message: ChatMessage;
  senderRole: 'owner' | 'admin' | 'member';
  senderPermissions: Record<string, boolean>;
  memberIds: number[];
  broadcast: BroadcastFn;
}): Promise<void> {
  if (params.message.botName) return; // Never react to bot messages (prevent loops)
  const body = params.message.body.trim();
  if (!body) return;

  const bots = await ensureDefaultServerBots(params.serverId);
  const enabledBots = bots.filter((b) => b.enabled);
  if (enabledBots.length === 0) return;

  const isMod =
    params.senderRole === 'owner' ||
    params.senderRole === 'admin' ||
    Boolean(params.senderPermissions['manage_messages']);

  const lower = body.toLowerCase();
  const hasBotPrefix = (prefix: string) =>
    body.startsWith(prefix) || (prefix === '!' && body.startsWith('/'));
  const stripBotPrefix = (prefix: string) => {
    if (body.startsWith(prefix)) return body.slice(prefix.length).trim();
    if (prefix === '!' && body.startsWith('/')) return body.slice(1).trim();
    return '';
  };

  // Global help command listing active bots
  if (lower === '!ayuda' || lower === '!help' || lower === '/ayuda' || lower === '/help') {
    const lines = enabledBots.map((b) => `• **${b.name}** (\`${b.prefix}\`) — ${b.description}`);
    await emitBotMessage({
      channelId: params.channelId,
      senderId: params.message.senderId,
      botName: enabledBots[0]!.name,
      botColor: enabledBots[0]!.avatarColor,
      botAvatar: '🤖',
      body: `### Bots activos en este servidor\n${lines.join('\n')}\n\nPrueba: \`!dado\`, \`!moneda\`, \`!ppt piedra\`, \`!trivia\`, \`!ranking\`, \`!frase\`, \`!reto\`, \`!hora\`, \`!reglas\`, \`!bienvenida\`.`,
      memberIds: params.memberIds,
      broadcast: params.broadcast,
    });
    return;
  }

  const centinela = enabledBots.find((b) => b.botKey === 'centinela');
  if (centinela) {
    const cfg = centinela.config ?? {};
    const blockedWords = Array.isArray(cfg['blockedWords'])
      ? cfg['blockedWords'].map((w) => String(w).trim().toLowerCase()).filter(Boolean)
      : [];
    const lowerTrim = body.toLowerCase();
    const hitWord = !isMod && blockedWords.find((w) => lowerTrim.includes(w));
    const letters = body.replace(/[^a-zA-ZÁÉÍÓÚáéíóúÑñ]/g, '');
    const capsRatio =
      letters.length >= 12
        ? (letters.replace(/[^A-ZÁÉÍÓÚÑ]/g, '').length / letters.length)
        : 0;
    const hitCaps = !isMod && Boolean(cfg['filterCaps']) && capsRatio > 0.78;

    if (hitWord || hitCaps) {
      await deleteMessageById(params.message.id);
      params.broadcast(params.memberIds, {
        type: 'message:deleted',
        messageId: params.message.id,
        conversationId: null,
        channelId: params.channelId,
      });
      const stats = await addBotPointsOrWarning({
        serverId: params.serverId,
        userId: params.message.senderId,
        warningsDelta: 1,
      });
      const logChannelId = centinela.channelId || params.channelId;
      await emitBotMessage({
        channelId: logChannelId,
        senderId: params.message.senderId,
        botName: centinela.name,
        botColor: centinela.avatarColor,
        botAvatar: '🛡️',
        body: `Mensaje de **@${params.message.sender.username}** filtrado (${hitWord ? 'palabra bloqueada' : 'exceso de mayúsculas'}). Advertencias: **${stats.warnings}**.`,
        memberIds: params.memberIds,
        broadcast: params.broadcast,
      });
      return;
    }

    if (hasBotPrefix(centinela.prefix)) {
      const cText = stripBotPrefix(centinela.prefix);
      const [cRaw] = cText.split(/\s+/);
      const cCmd = (cRaw || '').toLowerCase();

      if (cCmd === 'reglas') {
        const rules = String(cfg['rulesText'] || 'Respeta a todos y disfruta el servidor.');
        await emitBotMessage({
          channelId: params.channelId,
          senderId: params.message.senderId,
          botName: centinela.name,
          botColor: centinela.avatarColor,
          botAvatar: '🛡️',
          body: `### Reglas del servidor\n${rules}`,
          memberIds: params.memberIds,
          broadcast: params.broadcast,
        });
        return;
      }

      if (cCmd === 'warns') {
        const mentionMatch = body.match(/@([a-z0-9._]+)/i);
        let targetUserId = params.message.senderId;
        let targetLabel = `@${params.message.sender.username}`;
        if (mentionMatch?.[1]) {
          const found = await db
            .select({ id: users.id, username: users.username })
            .from(users)
            .where(ilike(users.username, mentionMatch[1]))
            .limit(1);
          if (found[0]) {
            targetUserId = found[0].id;
            targetLabel = `@${found[0].username}`;
          }
        }
        const scoreRows = await db
          .select({ warnings: serverBotScores.warnings })
          .from(serverBotScores)
          .where(
            and(
              eq(serverBotScores.serverId, params.serverId),
              eq(serverBotScores.userId, targetUserId),
            ),
          )
          .limit(1);
        const warnings = scoreRows[0]?.warnings ?? 0;
        await emitBotMessage({
          channelId: params.channelId,
          senderId: params.message.senderId,
          botName: centinela.name,
          botColor: centinela.avatarColor,
          botAvatar: '🛡️',
          body: `⚠️ **${targetLabel}** tiene **${warnings}** advertencia${warnings === 1 ? '' : 's'}.`,
          memberIds: params.memberIds,
          broadcast: params.broadcast,
        });
        return;
      }
    }

    if (lower.startsWith(`${centinela.prefix}warn`) && isMod) {
      const mentionMatch = body.match(/@([a-z0-9._]+)/i);
      const reason = body.replace(/^!warn\s*(@[a-z0-9._]+)?/i, '').trim() || 'Incumplimiento de normas';
      await emitBotMessage({
        channelId: params.channelId,
        senderId: params.message.senderId,
        botName: centinela.name,
        botColor: centinela.avatarColor,
        botAvatar: '🛡️',
        body: `⚠️ Advertencia registrada para **${mentionMatch ? mentionMatch[0] : 'el usuario'}** · Motivo: ${reason}`,
        memberIds: params.memberIds,
        broadcast: params.broadcast,
      });
      return;
    }

    if (lower.startsWith(`${centinela.prefix}limpiar`) && isMod) {
      const num = Number.parseInt(body.split(/\s+/)[1] || '5', 10);
      const count = Math.min(Math.max(Number.isNaN(num) ? 5 : num, 1), 25);
      const recent = await db
        .select({ id: messages.id })
        .from(messages)
        .where(eq(messages.channelId, params.channelId))
        .orderBy(desc(messages.id))
        .limit(count + 1);
      for (const r of recent) {
        await deleteMessageById(r.id);
        params.broadcast(params.memberIds, {
          type: 'message:deleted',
          messageId: r.id,
          conversationId: null,
          channelId: params.channelId,
        });
      }
      await emitBotMessage({
        channelId: params.channelId,
        senderId: params.message.senderId,
        botName: centinela.name,
        botColor: centinela.avatarColor,
        botAvatar: '🛡️',
        body: `🧹 Se limpiaron **${recent.length}** mensajes del canal.`,
        memberIds: params.memberIds,
        broadcast: params.broadcast,
      });
      return;
    }
  }

  // Anfitrión test command
  const anfitrion = enabledBots.find((b) => b.botKey === 'anfitrion');
  if (
    anfitrion &&
    hasBotPrefix(anfitrion.prefix) &&
    stripBotPrefix(anfitrion.prefix).toLowerCase() === 'bienvenida'
  ) {
    const template = String(
      anfitrion.config?.['welcomeMessage'] || '¡Bienvenido/a {usuario} a {servidor}!',
    );
    const rendered = template
      .replaceAll('{usuario}', `@${params.message.sender.username}`)
      .replaceAll('{servidor}', 'este servidor');
    await emitBotMessage({
      channelId: params.channelId,
      senderId: params.message.senderId,
      botName: anfitrion.name,
      botColor: anfitrion.avatarColor,
      botAvatar: '👋',
      body: rendered,
      memberIds: params.memberIds,
      broadcast: params.broadcast,
    });
    return;
  }

  // Chispas (Minigames)
  const chispas = enabledBots.find((b) => b.botKey === 'chispas');
  if (chispas && hasBotPrefix(chispas.prefix)) {
    const cmdText = stripBotPrefix(chispas.prefix);
    const [cmdRaw, ...rest] = cmdText.split(/\s+/);
    const cmd = (cmdRaw || '').toLowerCase();
    const arg = rest.join(' ');

    if (cmd === 'dado') {
      const sides = Math.min(Math.max(Number.parseInt(arg || '6', 10) || 6, 2), 1000);
      const roll = Math.floor(Math.random() * sides) + 1;
      await addBotPointsOrWarning({
        serverId: params.serverId,
        userId: params.message.senderId,
        pointsDelta: 2,
      });
      await emitBotMessage({
        channelId: params.channelId,
        senderId: params.message.senderId,
        botName: chispas.name,
        botColor: chispas.avatarColor,
        botAvatar: '🎲',
        body: `🎲 **@${params.message.sender.username}** lanzó un d${sides} y sacó **${roll}**!`,
        memberIds: params.memberIds,
        broadcast: params.broadcast,
      });
      return;
    }

    if (cmd === 'moneda') {
      const flip = Math.random() < 0.5 ? 'Cara' : 'Cruz';
      await emitBotMessage({
        channelId: params.channelId,
        senderId: params.message.senderId,
        botName: chispas.name,
        botColor: chispas.avatarColor,
        botAvatar: '🎲',
        body: `🪙 Salió **${flip}**!`,
        memberIds: params.memberIds,
        broadcast: params.broadcast,
      });
      return;
    }

    if (cmd === '8ball') {
      const pick = EIGHT_BALL[Math.floor(Math.random() * EIGHT_BALL.length)]!;
      await emitBotMessage({
        channelId: params.channelId,
        senderId: params.message.senderId,
        botName: chispas.name,
        botColor: chispas.avatarColor,
        botAvatar: '🎲',
        body: `🎱 ${arg ? `*"${arg}"*\n` : ''}Respuesta: **${pick}**`,
        memberIds: params.memberIds,
        broadcast: params.broadcast,
      });
      return;
    }

    if (cmd === 'ppt') {
      const choices = ['piedra', 'papel', 'tijera'] as const;
      const userPick = arg.toLowerCase();
      if (!choices.includes(userPick as (typeof choices)[number])) {
        await emitBotMessage({
          channelId: params.channelId,
          senderId: params.message.senderId,
          botName: chispas.name,
          botColor: chispas.avatarColor,
          botAvatar: '🎲',
          body: 'Usa `!ppt piedra`, `!ppt papel` o `!ppt tijera`.',
          memberIds: params.memberIds,
          broadcast: params.broadcast,
        });
        return;
      }
      const botPick = choices[Math.floor(Math.random() * 3)]!;
      let outcome = '¡Empate!';
      if (
        (userPick === 'piedra' && botPick === 'tijera') ||
        (userPick === 'papel' && botPick === 'piedra') ||
        (userPick === 'tijera' && botPick === 'papel')
      ) {
        await addBotPointsOrWarning({
          serverId: params.serverId,
          userId: params.message.senderId,
          pointsDelta: 10,
        });
        outcome = '**¡Ganaste!** (+10 pts)';
      } else if (userPick !== botPick) {
        outcome = 'Gané yo 😎';
      }
      await emitBotMessage({
        channelId: params.channelId,
        senderId: params.message.senderId,
        botName: chispas.name,
        botColor: chispas.avatarColor,
        botAvatar: '🎲',
        body: `Elegiste **${userPick}** vs **${botPick}** → ${outcome}`,
        memberIds: params.memberIds,
        broadcast: params.broadcast,
      });
      return;
    }

    if (cmd === 'trivia') {
      const item = TRIVIA_BANK[Math.floor(Math.random() * TRIVIA_BANK.length)]!;
      await emitBotMessage({
        channelId: params.channelId,
        senderId: params.message.senderId,
        botName: chispas.name,
        botColor: chispas.avatarColor,
        botAvatar: '🎲',
        body: `❓ **Trivia:** ${item.q}\nRespuesta: ||${item.a}||`,
        memberIds: params.memberIds,
        broadcast: params.broadcast,
      });
      return;
    }

    if (cmd === 'ranking') {
      const rows = await getServerLeaderboard(params.serverId);
      const text =
        rows.length === 0
          ? 'Aún no hay puntos. Prueba `!dado` o `!ppt piedra`.'
          : rows
              .map(
                (r, idx) =>
                  `${idx + 1}. **${r.displayName || r.username}** — \`${r.points} pts\``,
              )
              .join('\n');
      await emitBotMessage({
        channelId: params.channelId,
        senderId: params.message.senderId,
        botName: chispas.name,
        botColor: chispas.avatarColor,
        botAvatar: '🎲',
        body: `### 🏆 Ranking del servidor\n${text}`,
        memberIds: params.memberIds,
        broadcast: params.broadcast,
      });
      return;
    }
  }

  // Reloj (Utilities)
  const reloj = enabledBots.find((b) => b.botKey === 'reloj');
  if (reloj && hasBotPrefix(reloj.prefix)) {
    const cmdText = stripBotPrefix(reloj.prefix);
    const [cmdRaw, ...rest] = cmdText.split(/\s+/);
    const cmd = (cmdRaw || '').toLowerCase();
    const arg = rest.join(' ');

    if (cmd === 'hora') {
      const now = new Date().toLocaleString('es-ES', {
        dateStyle: 'full',
        timeStyle: 'short',
      });
      await emitBotMessage({
        channelId: params.channelId,
        senderId: params.message.senderId,
        botName: reloj.name,
        botColor: reloj.avatarColor,
        botAvatar: '⏱️',
        body: `🕒 ${now}`,
        memberIds: params.memberIds,
        broadcast: params.broadcast,
      });
      return;
    }

    if (cmd === 'elegir') {
      const options = arg
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (options.length < 2) {
        await emitBotMessage({
          channelId: params.channelId,
          senderId: params.message.senderId,
          botName: reloj.name,
          botColor: reloj.avatarColor,
          botAvatar: '⏱️',
          body: 'Usa `!elegir opción 1, opción 2, opción 3`.',
          memberIds: params.memberIds,
          broadcast: params.broadcast,
        });
        return;
      }
      const picked = options[Math.floor(Math.random() * options.length)]!;
      await emitBotMessage({
        channelId: params.channelId,
        senderId: params.message.senderId,
        botName: reloj.name,
        botColor: reloj.avatarColor,
        botAvatar: '⏱️',
        body: `🎯 Elijo: **${picked}**`,
        memberIds: params.memberIds,
        broadcast: params.broadcast,
      });
      return;
    }

    if (cmd === 'encuesta') {
      const parts = arg
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length < 3) {
        await emitBotMessage({
          channelId: params.channelId,
          senderId: params.message.senderId,
          botName: reloj.name,
          botColor: reloj.avatarColor,
          botAvatar: '⏱️',
          body: 'Usa `!encuesta Pregunta | Opción 1 | Opción 2`.',
          memberIds: params.memberIds,
          broadcast: params.broadcast,
        });
        return;
      }
      const poll = await createPollRecord({
        channelId: params.channelId,
        creatorId: params.message.senderId,
        question: parts[0]!,
        options: parts.slice(1, 11),
        allowMultiple: false,
        durationHours: 24,
      });
      await emitBotMessage({
        channelId: params.channelId,
        senderId: params.message.senderId,
        botName: reloj.name,
        botColor: reloj.avatarColor,
        botAvatar: '⏱️',
        body: '',
        pollId: poll.id,
        memberIds: params.memberIds,
        broadcast: params.broadcast,
      });
      return;
    }
  }

  // Crónica status
  const cronica = enabledBots.find((b) => b.botKey === 'cronica');
  if (
    cronica &&
    hasBotPrefix(cronica.prefix) &&
    stripBotPrefix(cronica.prefix).toLowerCase() === 'estado'
  ) {
    await emitBotMessage({
      channelId: params.channelId,
      senderId: params.message.senderId,
      botName: cronica.name,
      botColor: cronica.avatarColor,
      botAvatar: '📜',
      body: 'Registro del servidor activo y escuchando eventos.',
      memberIds: params.memberIds,
      broadcast: params.broadcast,
    });
    return;
  }

  // Ritmo (Social)
  const ritmo = enabledBots.find((b) => b.botKey === 'ritmo');
  if (ritmo && hasBotPrefix(ritmo.prefix)) {
    const cmdText = stripBotPrefix(ritmo.prefix);
    const [cmdRaw, ...rest] = cmdText.split(/\s+/);
    const cmd = (cmdRaw || '').toLowerCase();

    if (cmd === 'frase') {
      const q = QUOTES[Math.floor(Math.random() * QUOTES.length)]!;
      await emitBotMessage({
        channelId: params.channelId,
        senderId: params.message.senderId,
        botName: ritmo.name,
        botColor: ritmo.avatarColor,
        botAvatar: '✨',
        body: `> ${q}`,
        memberIds: params.memberIds,
        broadcast: params.broadcast,
      });
      return;
    }

    if (cmd === 'reto') {
      const ch = CHALLENGES[Math.floor(Math.random() * CHALLENGES.length)]!;
      await emitBotMessage({
        channelId: params.channelId,
        senderId: params.message.senderId,
        botName: ritmo.name,
        botColor: ritmo.avatarColor,
        botAvatar: '✨',
        body: `🔥 **Reto:** ${ch}`,
        memberIds: params.memberIds,
        broadcast: params.broadcast,
      });
      return;
    }

    if (cmd === 'ship') {
      const a = rest[0] || `@${params.message.sender.username}`;
      const b = rest[1] || 'alguien misterioso';
      const score = Math.floor(Math.random() * 101);
      const bars = '█'.repeat(Math.round(score / 10)) + '░'.repeat(10 - Math.round(score / 10));
      await emitBotMessage({
        channelId: params.channelId,
        senderId: params.message.senderId,
        botName: ritmo.name,
        botColor: ritmo.avatarColor,
        botAvatar: '✨',
        body: `💞 **${a}** + **${b}**\n\`${bars}\` **${score}%**`,
        memberIds: params.memberIds,
        broadcast: params.broadcast,
      });
    }
  }
}

export async function emitServerWelcomeIfEnabled(params: {
  serverId: number;
  serverName: string;
  userId: number;
  username: string;
  fallbackChannelId: number | null;
  memberIds: number[];
  broadcast: BroadcastFn;
}): Promise<void> {
  try {
    const bots = await ensureDefaultServerBots(params.serverId);
    const anfitrion = bots.find((b) => b.botKey === 'anfitrion' && b.enabled);
    if (!anfitrion) return;
    const targetChannel = anfitrion.channelId || params.fallbackChannelId;
    if (!targetChannel) return;

    const template = String(
      anfitrion.config?.['welcomeMessage'] || '¡Bienvenido/a {usuario} a {servidor}!',
    );
    const body = template
      .replaceAll('{usuario}', `@${params.username}`)
      .replaceAll('{servidor}', params.serverName);

    await emitBotMessage({
      channelId: targetChannel,
      senderId: params.userId,
      botName: anfitrion.name,
      botColor: anfitrion.avatarColor,
      botAvatar: '👋',
      body,
      memberIds: params.memberIds,
      broadcast: params.broadcast,
    });
  } catch (err) {
    console.error('Welcome bot error:', err);
  }
}

export async function emitServerAuditLogIfEnabled(params: {
  serverId: number;
  actorId: number;
  body: string;
  memberIds: number[];
  broadcast: BroadcastFn;
}): Promise<void> {
  try {
    const bots = await ensureDefaultServerBots(params.serverId);
    const cronica = bots.find((b) => b.botKey === 'cronica' && b.enabled);
    if (!cronica || !cronica.channelId) return;
    await emitBotMessage({
      channelId: cronica.channelId,
      senderId: params.actorId,
      botName: cronica.name,
      botColor: cronica.avatarColor,
      botAvatar: '📜',
      body: params.body,
      memberIds: params.memberIds,
      broadcast: params.broadcast,
    });
  } catch (err) {
    console.error('Audit bot error:', err);
  }
}
