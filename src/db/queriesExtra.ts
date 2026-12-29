import { and, asc, desc, eq, ilike, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  channelPermissions,
  channels,
  messages,
  pollOptions,
  polls,
  pollVotes,
  serverBans,
  serverBots,
  serverBotScores,
  serverMemberRoles,
  serverMembers,
  serverRoles,
  users,
} from './schema.ts';
import { BUILTIN_BOTS } from '../lib/bots.ts';
import { DEFAULT_EVERYONE_PERMISSIONS } from '../lib/permissions.ts';
import { hashSessionToken } from '../lib/security.ts';
import type {
  ChannelPermissionOverride,
  PollOptionSummary,
  PollSummary,
  ServerBotSummary,
  ServerRole,
} from '../lib/types.ts';

// ---------------------------------------------------------------------------
// Server Roles & Channel Permissions
// ---------------------------------------------------------------------------

export async function ensureServerEveryoneRole(serverId: number): Promise<ServerRole> {
  const existing = await db
    .select()
    .from(serverRoles)
    .where(and(eq(serverRoles.serverId, serverId), eq(serverRoles.isDefault, true)))
    .limit(1);

  if (existing[0]) {
    const r = existing[0];
    return {
      id: r.id,
      serverId: r.serverId,
      name: r.name,
      color: r.color,
      position: r.position,
      isDefault: r.isDefault,
      mentionable: r.mentionable,
      permissions: r.permissions ?? {},
    };
  }

  const [created] = await db
    .insert(serverRoles)
    .values({
      serverId,
      name: '@everyone',
      color: '',
      position: 0,
      isDefault: true,
      mentionable: true,
      permissions: { ...DEFAULT_EVERYONE_PERMISSIONS },
    })
    .returning();

  return {
    id: created!.id,
    serverId: created!.serverId,
    name: created!.name,
    color: created!.color,
    position: created!.position,
    isDefault: created!.isDefault,
    mentionable: created!.mentionable,
    permissions: created!.permissions ?? {},
  };
}

export async function listServerRoles(serverId: number): Promise<ServerRole[]> {
  await ensureServerEveryoneRole(serverId);
  const rows = await db
    .select()
    .from(serverRoles)
    .where(eq(serverRoles.serverId, serverId))
    .orderBy(desc(serverRoles.position), asc(serverRoles.id));

  return rows.map((r) => ({
    id: r.id,
    serverId: r.serverId,
    name: r.name,
    color: r.color,
    position: r.position,
    isDefault: r.isDefault,
    mentionable: r.mentionable,
    permissions: r.permissions ?? {},
  }));
}

export async function createServerRole(params: {
  serverId: number;
  name: string;
  color?: string;
  mentionable?: boolean;
  permissions?: Record<string, boolean>;
}): Promise<ServerRole> {
  await ensureServerEveryoneRole(params.serverId);
  const maxPosRows = await db
    .select({ maxPos: sql<number>`coalesce(max(${serverRoles.position}), 0)::int` })
    .from(serverRoles)
    .where(eq(serverRoles.serverId, params.serverId));
  const nextPos = (maxPosRows[0]?.maxPos ?? 0) + 1;

  const [created] = await db
    .insert(serverRoles)
    .values({
      serverId: params.serverId,
      name: params.name.trim().slice(0, 40),
      color: params.color || '',
      position: nextPos,
      isDefault: false,
      mentionable: params.mentionable ?? true,
      permissions: params.permissions ?? {
        view_channel: true,
        send_messages: true,
        attach_files: true,
        add_reactions: true,
        create_polls: true,
        connect_voice: true,
        speak_voice: true,
        stream_video: true,
      },
    })
    .returning();

  return {
    id: created!.id,
    serverId: created!.serverId,
    name: created!.name,
    color: created!.color,
    position: created!.position,
    isDefault: created!.isDefault,
    mentionable: created!.mentionable,
    permissions: created!.permissions ?? {},
  };
}

export async function updateServerRole(params: {
  serverId: number;
  roleId: number;
  name?: string;
  color?: string;
  mentionable?: boolean;
  position?: number;
  permissions?: Record<string, boolean>;
}): Promise<ServerRole | null> {
  const existing = await db
    .select()
    .from(serverRoles)
    .where(
      and(eq(serverRoles.id, params.roleId), eq(serverRoles.serverId, params.serverId)),
    )
    .limit(1);
  if (!existing[0]) return null;

  const patch: Partial<typeof serverRoles.$inferInsert> = {};
  if (params.name !== undefined && !existing[0].isDefault) {
    patch.name = params.name.trim().slice(0, 40);
  }
  if (params.color !== undefined && !existing[0].isDefault) {
    patch.color = params.color;
  }
  if (params.mentionable !== undefined) {
    patch.mentionable = params.mentionable;
  }
  if (params.position !== undefined && !existing[0].isDefault) {
    patch.position = params.position;
  }
  if (params.permissions !== undefined) {
    patch.permissions = params.permissions;
  }

  const [updated] = await db
    .update(serverRoles)
    .set(patch)
    .where(eq(serverRoles.id, params.roleId))
    .returning();
  if (!updated) return null;

  return {
    id: updated.id,
    serverId: updated.serverId,
    name: updated.name,
    color: updated.color,
    position: updated.position,
    isDefault: updated.isDefault,
    mentionable: updated.mentionable,
    permissions: updated.permissions ?? {},
  };
}

export async function deleteServerRole(
  serverId: number,
  roleId: number,
): Promise<boolean> {
  const deleted = await db
    .delete(serverRoles)
    .where(
      and(
        eq(serverRoles.id, roleId),
        eq(serverRoles.serverId, serverId),
        eq(serverRoles.isDefault, false),
      ),
    )
    .returning({ id: serverRoles.id });
  return deleted.length > 0;
}

export async function setMemberRoles(params: {
  serverId: number;
  userId: number;
  roleIds: number[];
}): Promise<number[]> {
  const validRoles = await db
    .select({ id: serverRoles.id })
    .from(serverRoles)
    .where(
      and(eq(serverRoles.serverId, params.serverId), eq(serverRoles.isDefault, false)),
    );
  const validSet = new Set(validRoles.map((r) => r.id));
  const cleanIds = Array.from(new Set(params.roleIds.filter((id) => validSet.has(id))));

  await db
    .delete(serverMemberRoles)
    .where(
      and(
        eq(serverMemberRoles.serverId, params.serverId),
        eq(serverMemberRoles.userId, params.userId),
      ),
    );

  if (cleanIds.length > 0) {
    await db.insert(serverMemberRoles).values(
      cleanIds.map((roleId) => ({
        serverId: params.serverId,
        userId: params.userId,
        roleId,
      })),
    );
  }
  return cleanIds;
}

export async function getMemberRoleIdsMap(
  serverId: number,
): Promise<Map<number, number[]>> {
  const rows = await db
    .select()
    .from(serverMemberRoles)
    .where(eq(serverMemberRoles.serverId, serverId));
  const map = new Map<number, number[]>();
  for (const r of rows) {
    const list = map.get(r.userId) ?? [];
    list.push(r.roleId);
    map.set(r.userId, list);
  }
  return map;
}

export async function getChannelOverridesMap(
  channelIds: number[],
): Promise<Map<number, ChannelPermissionOverride[]>> {
  const map = new Map<number, ChannelPermissionOverride[]>();
  if (channelIds.length === 0) return map;

  const rows = await db
    .select({
      channelId: channelPermissions.channelId,
      roleId: channelPermissions.roleId,
      allow: channelPermissions.allow,
      deny: channelPermissions.deny,
      roleName: serverRoles.name,
      roleColor: serverRoles.color,
    })
    .from(channelPermissions)
    .innerJoin(serverRoles, eq(channelPermissions.roleId, serverRoles.id))
    .where(inArray(channelPermissions.channelId, channelIds));

  for (const r of rows) {
    const list = map.get(r.channelId) ?? [];
    list.push({
      roleId: r.roleId,
      roleName: r.roleName,
      roleColor: r.roleColor,
      allow: Array.isArray(r.allow) ? r.allow : [],
      deny: Array.isArray(r.deny) ? r.deny : [],
    });
    map.set(r.channelId, list);
  }
  return map;
}

export async function setChannelPermissionOverride(params: {
  channelId: number;
  roleId: number;
  allow: string[];
  deny: string[];
}): Promise<void> {
  const cleanAllow = Array.from(new Set(params.allow));
  const cleanDeny = Array.from(new Set(params.deny.filter((k) => !cleanAllow.includes(k))));

  if (cleanAllow.length === 0 && cleanDeny.length === 0) {
    await db
      .delete(channelPermissions)
      .where(
        and(
          eq(channelPermissions.channelId, params.channelId),
          eq(channelPermissions.roleId, params.roleId),
        ),
      );
    return;
  }

  await db
    .insert(channelPermissions)
    .values({
      channelId: params.channelId,
      roleId: params.roleId,
      allow: cleanAllow,
      deny: cleanDeny,
    })
    .onConflictDoUpdate({
      target: [channelPermissions.channelId, channelPermissions.roleId],
      set: { allow: cleanAllow, deny: cleanDeny },
    });
}

export async function computeEffectiveServerPermissions(
  serverId: number,
  userId: number,
): Promise<Record<string, boolean>> {
  const memberRows = await db
    .select({ role: serverMembers.role })
    .from(serverMembers)
    .where(and(eq(serverMembers.serverId, serverId), eq(serverMembers.userId, userId)))
    .limit(1);
  if (!memberRows[0]) return {};

  const memberRole = memberRows[0].role;
  const allPerms: Record<string, boolean> = { ...DEFAULT_EVERYONE_PERMISSIONS };

  if (memberRole === 'owner' || memberRole === 'admin') {
    return {
      ...allPerms,
      administrator: true,
      manage_server: true,
      manage_roles: true,
      manage_channels: true,
      manage_messages: true,
      manage_bots: true,
      kick_members: true,
      ban_members: true,
      timeout_members: true,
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
  }

  const roles = await listServerRoles(serverId);
  const everyone = roles.find((r) => r.isDefault);
  const assignedRows = await db
    .select({ roleId: serverMemberRoles.roleId })
    .from(serverMemberRoles)
    .where(
      and(eq(serverMemberRoles.serverId, serverId), eq(serverMemberRoles.userId, userId)),
    );
  const assignedSet = new Set(assignedRows.map((a) => a.roleId));

  const out: Record<string, boolean> = { ...(everyone?.permissions ?? DEFAULT_EVERYONE_PERMISSIONS) };
  for (const r of roles) {
    if (!assignedSet.has(r.id)) continue;
    for (const [k, v] of Object.entries(r.permissions ?? {})) {
      if (v) out[k] = true;
    }
  }
  if (out['administrator']) {
    for (const key of [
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
    ]) {
      out[key] = true;
    }
  }
  return out;
}

export async function computeEffectiveChannelPermissions(
  serverId: number,
  channelId: number,
  userId: number,
): Promise<Record<string, boolean>> {
  const base = await computeEffectiveServerPermissions(serverId, userId);
  if (base['administrator']) return base;

  const roles = await listServerRoles(serverId);
  const everyone = roles.find((r) => r.isDefault);
  const assignedRows = await db
    .select({ roleId: serverMemberRoles.roleId })
    .from(serverMemberRoles)
    .where(
      and(eq(serverMemberRoles.serverId, serverId), eq(serverMemberRoles.userId, userId)),
    );
  const assignedIds = new Set(assignedRows.map((a) => a.roleId));

  const overrides = await db
    .select()
    .from(channelPermissions)
    .where(eq(channelPermissions.channelId, channelId));

  // Apply @everyone override first
  const everyoneOv = everyone ? overrides.find((o) => o.roleId === everyone.id) : undefined;
  if (everyoneOv) {
    for (const k of everyoneOv.deny ?? []) base[k] = false;
    for (const k of everyoneOv.allow ?? []) base[k] = true;
  }

  // Apply assigned role overrides (deny first, then allow across user's roles)
  const roleOverrides = overrides.filter((o) => assignedIds.has(o.roleId));
  for (const ov of roleOverrides) {
    for (const k of ov.deny ?? []) base[k] = false;
  }
  for (const ov of roleOverrides) {
    for (const k of ov.allow ?? []) base[k] = true;
  }

  return base;
}

export async function reorderServerChannels(
  serverId: number,
  items: Array<{ id: number; position: number; category?: string }>,
): Promise<void> {
  for (const item of items) {
    const patch: Partial<typeof channels.$inferInsert> = {
      position: item.position,
    };
    if (item.category && item.category.trim()) {
      patch.category = item.category.trim().slice(0, 32);
    }
    await db
      .update(channels)
      .set(patch)
      .where(and(eq(channels.id, item.id), eq(channels.serverId, serverId)));
  }
}

export async function updateServerChannel(params: {
  serverId: number;
  channelId: number;
  name?: string;
  topic?: string | null;
  category?: string;
  type?: 'text' | 'info' | 'announcement' | 'voice';
}): Promise<boolean> {
  const patch: Partial<typeof channels.$inferInsert> = {};
  if (params.name !== undefined) patch.name = params.name.trim().slice(0, 40);
  if (params.topic !== undefined) patch.topic = params.topic?.trim().slice(0, 200) || null;
  if (params.category !== undefined) patch.category = params.category.trim().slice(0, 32) || 'Texto';
  if (params.type !== undefined) patch.type = params.type;
  const rows = await db
    .update(channels)
    .set(patch)
    .where(and(eq(channels.id, params.channelId), eq(channels.serverId, params.serverId)))
    .returning({ id: channels.id });
  return rows.length > 0;
}

export async function kickOrBanMember(params: {
  serverId: number;
  targetUserId: number;
  actorUserId: number;
  ban: boolean;
  reason?: string;
}): Promise<boolean> {
  const target = await db
    .select({ role: serverMembers.role })
    .from(serverMembers)
    .where(
      and(
        eq(serverMembers.serverId, params.serverId),
        eq(serverMembers.userId, params.targetUserId),
      ),
    )
    .limit(1);
  if (!target[0] || target[0].role === 'owner') return false;

  await db
    .delete(serverMemberRoles)
    .where(
      and(
        eq(serverMemberRoles.serverId, params.serverId),
        eq(serverMemberRoles.userId, params.targetUserId),
      ),
    );
  await db
    .delete(serverMembers)
    .where(
      and(
        eq(serverMembers.serverId, params.serverId),
        eq(serverMembers.userId, params.targetUserId),
      ),
    );

  if (params.ban) {
    await db
      .insert(serverBans)
      .values({
        serverId: params.serverId,
        userId: params.targetUserId,
        bannedBy: params.actorUserId,
        reason: params.reason?.slice(0, 200) || null,
      })
      .onConflictDoNothing();
  }
  return true;
}

export async function isUserBannedFromServer(
  serverId: number,
  userId: number,
): Promise<boolean> {
  const rows = await db
    .select({ id: serverBans.id })
    .from(serverBans)
    .where(and(eq(serverBans.serverId, serverId), eq(serverBans.userId, userId)))
    .limit(1);
  return rows.length > 0;
}

// ---------------------------------------------------------------------------
// Polls
// ---------------------------------------------------------------------------

export async function createPollRecord(params: {
  conversationId?: number | null;
  channelId?: number | null;
  creatorId: number;
  question: string;
  options: string[];
  allowMultiple: boolean;
  durationHours: number | null;
}): Promise<PollSummary> {
  const expiresAt =
    params.durationHours && params.durationHours > 0
      ? new Date(Date.now() + params.durationHours * 3600 * 1000)
      : null;

  const [poll] = await db
    .insert(polls)
    .values({
      conversationId: params.conversationId ?? null,
      channelId: params.channelId ?? null,
      creatorId: params.creatorId,
      question: params.question.trim().slice(0, 200),
      allowMultiple: params.allowMultiple,
      expiresAt,
    })
    .returning();

  const optionRows = await db
    .insert(pollOptions)
    .values(
      params.options.slice(0, 10).map((text, idx) => ({
        pollId: poll!.id,
        text: text.trim().slice(0, 100),
        position: idx,
      })),
    )
    .returning();

  return {
    id: poll!.id,
    question: poll!.question,
    allowMultiple: poll!.allowMultiple,
    expiresAt: poll!.expiresAt ? poll!.expiresAt.toISOString() : null,
    totalVotes: 0,
    closed: false,
    options: optionRows.map((o) => ({
      id: o.id,
      text: o.text,
      position: o.position,
      votes: 0,
      userIds: [],
    })),
  };
}

export async function getPollsMap(pollIds: number[]): Promise<Map<number, PollSummary>> {
  const map = new Map<number, PollSummary>();
  if (pollIds.length === 0) return map;

  const pRows = await db.select().from(polls).where(inArray(polls.id, pollIds));
  const oRows = await db
    .select()
    .from(pollOptions)
    .where(inArray(pollOptions.pollId, pollIds))
    .orderBy(asc(pollOptions.position), asc(pollOptions.id));
  const vRows = await db
    .select()
    .from(pollVotes)
    .where(inArray(pollVotes.pollId, pollIds));

  const votesByOption = new Map<number, number[]>();
  for (const v of vRows) {
    const list = votesByOption.get(v.optionId) ?? [];
    list.push(v.userId);
    votesByOption.set(v.optionId, list);
  }

  const optionsByPoll = new Map<number, PollOptionSummary[]>();
  for (const o of oRows) {
    const userIds = votesByOption.get(o.id) ?? [];
    const list = optionsByPoll.get(o.pollId) ?? [];
    list.push({
      id: o.id,
      text: o.text,
      position: o.position,
      votes: userIds.length,
      userIds,
    });
    optionsByPoll.set(o.pollId, list);
  }

  for (const p of pRows) {
    const opts = optionsByPoll.get(p.id) ?? [];
    const totalVotes = opts.reduce((acc, o) => acc + o.votes, 0);
    const closed = Boolean(p.expiresAt && p.expiresAt.getTime() <= Date.now());
    map.set(p.id, {
      id: p.id,
      question: p.question,
      allowMultiple: p.allowMultiple,
      expiresAt: p.expiresAt ? p.expiresAt.toISOString() : null,
      totalVotes,
      closed,
      options: opts,
    });
  }
  return map;
}

export async function togglePollVote(params: {
  pollId: number;
  optionId: number;
  userId: number;
}): Promise<{ poll: PollSummary; conversationId: number | null; channelId: number | null } | null> {
  const [poll] = await db.select().from(polls).where(eq(polls.id, params.pollId)).limit(1);
  if (!poll) return null;
  if (poll.expiresAt && poll.expiresAt.getTime() <= Date.now()) return null;

  const [opt] = await db
    .select()
    .from(pollOptions)
    .where(and(eq(pollOptions.id, params.optionId), eq(pollOptions.pollId, params.pollId)))
    .limit(1);
  if (!opt) return null;

  const existing = await db
    .select()
    .from(pollVotes)
    .where(
      and(
        eq(pollVotes.pollId, params.pollId),
        eq(pollVotes.optionId, params.optionId),
        eq(pollVotes.userId, params.userId),
      ),
    )
    .limit(1);

  if (existing[0]) {
    await db.delete(pollVotes).where(eq(pollVotes.id, existing[0].id));
  } else {
    if (!poll.allowMultiple) {
      await db
        .delete(pollVotes)
        .where(
          and(eq(pollVotes.pollId, params.pollId), eq(pollVotes.userId, params.userId)),
        );
    }
    await db.insert(pollVotes).values({
      pollId: params.pollId,
      optionId: params.optionId,
      userId: params.userId,
    });
  }

  const hydratedMap = await getPollsMap([params.pollId]);
  const updated = hydratedMap.get(params.pollId);
  if (!updated) return null;
  return {
    poll: updated,
    conversationId: poll.conversationId,
    channelId: poll.channelId,
  };
}

// ---------------------------------------------------------------------------
// Server Bots & Scores
// ---------------------------------------------------------------------------

export async function ensureDefaultServerBots(serverId: number): Promise<ServerBotSummary[]> {
  const existing = await db
    .select()
    .from(serverBots)
    .where(eq(serverBots.serverId, serverId))
    .orderBy(asc(serverBots.id));

  const existingKeys = new Set(existing.map((b) => b.botKey));
  const missing = BUILTIN_BOTS.filter((spec) => !existingKeys.has(spec.botKey));

  if (missing.length > 0) {
    await db.insert(serverBots).values(
      missing.map((spec) => ({
        serverId,
        botKey: spec.botKey,
        name: spec.name,
        description: spec.description,
        avatarColor: spec.avatarColor,
        enabled: false,
        prefix: '!',
        config: spec.defaultConfig,
      })),
    );
  }

  const all = await db
    .select()
    .from(serverBots)
    .where(eq(serverBots.serverId, serverId))
    .orderBy(asc(serverBots.id));

  return all.map((b) => ({
    id: b.id,
    serverId: b.serverId,
    botKey: b.botKey,
    name: b.name,
    description: b.description,
    avatarColor: b.avatarColor,
    enabled: b.enabled,
    channelId: b.channelId,
    prefix: b.prefix,
    config: b.config ?? {},
    hasToken: Boolean(b.tokenHash),
    createdAt: b.createdAt.toISOString(),
  }));
}

export async function updateServerBot(params: {
  serverId: number;
  botId: number;
  enabled?: boolean;
  name?: string;
  channelId?: number | null;
  prefix?: string;
  config?: Record<string, unknown>;
}): Promise<ServerBotSummary | null> {
  const patch: Partial<typeof serverBots.$inferInsert> = {};
  if (params.enabled !== undefined) patch.enabled = params.enabled;
  if (params.name !== undefined) patch.name = params.name.trim().slice(0, 40);
  if (params.channelId !== undefined) patch.channelId = params.channelId;
  if (params.prefix !== undefined) patch.prefix = params.prefix.trim().slice(0, 4) || '!';
  if (params.config !== undefined) patch.config = params.config;

  const [updated] = await db
    .update(serverBots)
    .set(patch)
    .where(and(eq(serverBots.id, params.botId), eq(serverBots.serverId, params.serverId)))
    .returning();
  if (!updated) return null;

  return {
    id: updated.id,
    serverId: updated.serverId,
    botKey: updated.botKey,
    name: updated.name,
    description: updated.description,
    avatarColor: updated.avatarColor,
    enabled: updated.enabled,
    channelId: updated.channelId,
    prefix: updated.prefix,
    config: updated.config ?? {},
    hasToken: Boolean(updated.tokenHash),
    createdAt: updated.createdAt.toISOString(),
  };
}

export async function createCustomServerBot(params: {
  serverId: number;
  name: string;
  description?: string;
  avatarColor?: string;
  channelId?: number | null;
  rawToken: string;
}): Promise<ServerBotSummary> {
  const [created] = await db
    .insert(serverBots)
    .values({
      serverId: params.serverId,
      botKey: 'custom',
      name: params.name.trim().slice(0, 40),
      description: params.description?.trim().slice(0, 200) || 'Bot personalizado',
      avatarColor: params.avatarColor || '#14B8A6',
      enabled: true,
      channelId: params.channelId ?? null,
      prefix: '!',
      config: {},
      tokenHash: hashSessionToken(params.rawToken),
    })
    .returning();

  return {
    id: created!.id,
    serverId: created!.serverId,
    botKey: created!.botKey,
    name: created!.name,
    description: created!.description,
    avatarColor: created!.avatarColor,
    enabled: created!.enabled,
    channelId: created!.channelId,
    prefix: created!.prefix,
    config: created!.config ?? {},
    hasToken: true,
    createdAt: created!.createdAt.toISOString(),
  };
}

export async function findBotByToken(rawToken: string) {
  const hash = hashSessionToken(rawToken);
  const rows = await db
    .select()
    .from(serverBots)
    .where(and(eq(serverBots.tokenHash, hash), eq(serverBots.enabled, true)))
    .limit(1);
  return rows[0] ?? null;
}

export async function addBotPointsOrWarning(params: {
  serverId: number;
  userId: number;
  pointsDelta?: number;
  warningsDelta?: number;
}): Promise<{ points: number; warnings: number }> {
  const existing = await db
    .select()
    .from(serverBotScores)
    .where(
      and(
        eq(serverBotScores.serverId, params.serverId),
        eq(serverBotScores.userId, params.userId),
      ),
    )
    .limit(1);

  if (!existing[0]) {
    const [inserted] = await db
      .insert(serverBotScores)
      .values({
        serverId: params.serverId,
        userId: params.userId,
        points: Math.max(0, params.pointsDelta ?? 0),
        warnings: Math.max(0, params.warningsDelta ?? 0),
      })
      .returning();
    return { points: inserted!.points, warnings: inserted!.warnings };
  }

  const nextPoints = Math.max(0, existing[0].points + (params.pointsDelta ?? 0));
  const nextWarnings = Math.max(0, existing[0].warnings + (params.warningsDelta ?? 0));
  await db
    .update(serverBotScores)
    .set({ points: nextPoints, warnings: nextWarnings, updatedAt: new Date() })
    .where(eq(serverBotScores.id, existing[0].id));
  return { points: nextPoints, warnings: nextWarnings };
}

export async function getServerLeaderboard(serverId: number) {
  return await db
    .select({
      userId: serverBotScores.userId,
      points: serverBotScores.points,
      warnings: serverBotScores.warnings,
      username: users.username,
      displayName: users.displayName,
    })
    .from(serverBotScores)
    .innerJoin(users, eq(serverBotScores.userId, users.id))
    .where(eq(serverBotScores.serverId, serverId))
    .orderBy(desc(serverBotScores.points))
    .limit(10);
}

// ---------------------------------------------------------------------------
// Message Search
// ---------------------------------------------------------------------------

export async function searchMessagesInScope(params: {
  conversationId?: number | null;
  channelId?: number | null;
  query: string;
  limit?: number;
}) {
  const q = params.query.trim();
  if (!q) return [];
  const pattern = `%${q}%`;

  const scopeCond = params.conversationId
    ? eq(messages.conversationId, params.conversationId)
    : params.channelId
      ? eq(messages.channelId, params.channelId)
      : undefined;
  if (!scopeCond) return [];

  const rows = await db
    .select({
      id: messages.id,
      body: messages.body,
      botName: messages.botName,
      createdAt: messages.createdAt,
      senderId: messages.senderId,
      username: users.username,
      displayName: users.displayName,
      avatarUrl: users.avatarUrl,
    })
    .from(messages)
    .innerJoin(users, eq(messages.senderId, users.id))
    .where(and(scopeCond, ilike(messages.body, pattern)))
    .orderBy(desc(messages.createdAt))
    .limit(Math.min(params.limit ?? 30, 50));

  return rows.map((r) => ({
    id: r.id,
    body: r.body,
    createdAt: r.createdAt.toISOString(),
    senderName: r.botName || r.displayName || r.username || 'Usuario',
    senderAvatarUrl: r.botName ? null : r.avatarUrl,
  }));
}
