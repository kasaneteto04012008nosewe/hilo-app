import {
  and,
  asc,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNull,
  lt,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { db } from './index.ts';
import {
  channels,
  conversationMembers,
  conversations,
  customEmojis,
  favoriteGifs,
  gifCatalog,
  messageReactions,
  messages,
  serverMembers,
  servers,
  sessions,
  users,
  verificationCodes,
} from './schema.ts';
import { computeCustomEmojiShortcodes } from '../lib/emojiShortcodes.ts';
import {
  LOCAL_GIF_CATALOG,
  normalizeGifSearchText,
  scoreGifTextMatch,
  searchBuiltInLocalCatalog,
} from '../lib/localGifCatalog.ts';
import {
  OTP_TTL_MS,
  SESSION_TTL_MS,
  generateInviteCode,
  generateSessionToken,
  hashOtpCode,
  hashSessionToken,
  normalizeEmail,
  normalizeUsername,
  verifyOtpCode,
} from '../lib/security.ts';
import type {
  AttachmentType,
  ChannelSummary,
  ChannelType,
  ChatMessage,
  ConversationSummary,
  CustomEmoji,
  FavoriteGif,
  MessageReplyPreview,
  MessageSender,
  ProfileDecor,
  PublicPeer,
  ReactionSummary,
  ServerDetail,
  ServerMember,
  ServerSummary,
  SocialLink,
  UserProfile,
  UserStatus,
} from '../lib/types.ts';
import {
  computeEffectiveServerPermissions,
  ensureDefaultServerBots,
  ensureServerEveryoneRole,
  getChannelOverridesMap,
  getMemberRoleIdsMap,
  getPollsMap,
  isUserBannedFromServer,
  listServerRoles,
} from './queriesExtra.ts';

type UserRow = typeof users.$inferSelect;
type MessageRow = typeof messages.$inferSelect;

function normalizeStatus(raw: string | null | undefined): UserStatus {
  if (raw === 'idle' || raw === 'dnd' || raw === 'invisible') return raw;
  return 'online';
}

export function serializeUser(
  row: Omit<UserRow, 'firebaseUid' | 'passwordHash'>,
  online?: boolean,
): UserProfile {
  return {
    id: row.id,
    email: row.email,
    authProvider:
      row.authProvider === 'google' ||
      row.authProvider === 'github' ||
      row.authProvider === 'discord'
        ? row.authProvider
        : 'email',
    emailVerified: row.emailVerified,
    username: row.username,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    bannerUrl: row.bannerUrl,
    bannerColor: row.bannerColor || '#0F766E',
    bio: row.bio,
    status: normalizeStatus(row.status),
    customStatus: row.customStatus ?? null,
    customTypingText: row.customTypingText ?? null,
    socialLinks: Array.isArray(row.socialLinks) ? row.socialLinks : [],
    profileDecor: row.profileDecor && typeof row.profileDecor === 'object' ? row.profileDecor : {},
    notificationSounds: row.notificationSounds !== false,
    profileCompleted: row.profileCompleted,
    online,
    lastSeenAt: row.lastSeenAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

function toPublicPeer(
  row: Pick<
    UserRow,
    | 'id'
    | 'username'
    | 'displayName'
    | 'avatarUrl'
    | 'bannerUrl'
    | 'bannerColor'
    | 'bio'
    | 'status'
    | 'customStatus'
    | 'customTypingText'
    | 'socialLinks'
    | 'profileDecor'
    | 'lastSeenAt'
  >,
  onlineUserIds: Set<number>,
): PublicPeer {
  const status = normalizeStatus(row.status);
  return {
    id: row.id,
    username: row.username || `user_${row.id}`,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    bannerUrl: row.bannerUrl,
    bannerColor: row.bannerColor || '#0F766E',
    bio: row.bio,
    status,
    customStatus: row.customStatus ?? null,
    customTypingText: row.customTypingText ?? null,
    socialLinks: Array.isArray(row.socialLinks) ? row.socialLinks : [],
    profileDecor: row.profileDecor && typeof row.profileDecor === 'object' ? row.profileDecor : {},
    online: status === 'invisible' ? false : onlineUserIds.has(row.id),
    lastSeenAt: row.lastSeenAt.toISOString(),
  };
}

function toMessageSender(
  row: Pick<
    UserRow,
    | 'id'
    | 'username'
    | 'displayName'
    | 'avatarUrl'
    | 'bannerUrl'
    | 'bannerColor'
    | 'bio'
    | 'status'
    | 'customStatus'
    | 'socialLinks'
    | 'profileDecor'
  >,
): MessageSender {
  return {
    id: row.id,
    username: row.username || `user_${row.id}`,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    bannerUrl: row.bannerUrl,
    bannerColor: row.bannerColor || '#0F766E',
    bio: row.bio,
    status: normalizeStatus(row.status),
    customStatus: row.customStatus ?? null,
    socialLinks: Array.isArray(row.socialLinks) ? row.socialLinks : [],
    profileDecor: row.profileDecor && typeof row.profileDecor === 'object' ? row.profileDecor : {},
  };
}

export function buildMessagePreview(
  body: string,
  attachmentType?: string | null,
  hasPoll?: boolean,
): string {
  const trimmed = body.trim();
  if (trimmed) {
    return trimmed.length > 120 ? `${trimmed.slice(0, 117)}...` : trimmed;
  }
  if (hasPoll) return 'Creó una encuesta';
  if (attachmentType === 'gif') return 'Envió un GIF';
  if (attachmentType === 'video') return 'Envió un video';
  if (attachmentType === 'audio') return 'Envió un audio';
  if (attachmentType === 'image') return 'Envió una imagen';
  return '';
}

// ---------------------------------------------------------------------------
// Auth & Users
// ---------------------------------------------------------------------------

export async function getUserById(id: number): Promise<UserRow | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database getUserById failed:', error);
    throw new Error('Error al consultar la base de datos.', { cause: error });
  }
}

export async function getUserByUsername(
  username: string,
): Promise<UserRow | null> {
  try {
    const normalized = normalizeUsername(username);
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.username, normalized))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database getUserByUsername failed:', error);
    throw new Error('Error al consultar la base de datos.', { cause: error });
  }
}

export async function getUsersByEmail(email: string): Promise<UserRow[]> {
  try {
    const normalized = normalizeEmail(email);
    return await db
      .select()
      .from(users)
      .where(eq(users.email, normalized))
      .orderBy(desc(users.createdAt));
  } catch (error) {
    console.error('Database getUsersByEmail failed:', error);
    throw new Error('Error al consultar la base de datos.', { cause: error });
  }
}

export async function countAccountsByEmail(email: string): Promise<number> {
  try {
    const normalized = normalizeEmail(email);
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.email, normalized));
    return rows[0]?.count ?? 0;
  } catch (error) {
    console.error('Database countAccountsByEmail failed:', error);
    throw new Error('Error al consultar la base de datos.', { cause: error });
  }
}

export async function upsertGoogleUser(params: {
  firebaseUid: string;
  email: string;
  displayName?: string | null;
  avatarUrl?: string | null;
}): Promise<UserRow> {
  try {
    const normalizedEmail = normalizeEmail(params.email);
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.firebaseUid, params.firebaseUid))
      .limit(1);

    if (existing[0]) {
      const updated = await db
        .update(users)
        .set({
          email: normalizedEmail,
          emailVerified: true,
          lastSeenAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing[0].id))
        .returning();
      return updated[0]!;
    }

    const inserted = await db
      .insert(users)
      .values({
        firebaseUid: params.firebaseUid,
        email: normalizedEmail,
        authProvider: 'google',
        emailVerified: true,
        displayName: params.displayName?.slice(0, 40) ?? null,
        avatarUrl:
          params.avatarUrl && params.avatarUrl.startsWith('https://')
            ? params.avatarUrl
            : null,
        profileCompleted: false,
      })
      .onConflictDoUpdate({
        target: users.firebaseUid,
        set: {
          email: normalizedEmail,
          emailVerified: true,
          lastSeenAt: new Date(),
          updatedAt: new Date(),
        },
      })
      .returning();

    return inserted[0]!;
  } catch (error) {
    console.error('Database upsertGoogleUser failed:', error);
    throw new Error('No se pudo sincronizar la cuenta de Google.', {
      cause: error,
    });
  }
}

export async function upsertOAuthUser(params: {
  provider: 'github' | 'discord';
  providerUserId: string;
  email: string;
  displayName?: string | null;
  avatarUrl?: string | null;
}): Promise<UserRow> {
  const providerKey = `${params.provider}:${params.providerUserId}`;
  const providerLabel = params.provider === 'github' ? 'GitHub' : 'Discord';
  try {
    const normalizedEmail = normalizeEmail(params.email);
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.firebaseUid, providerKey))
      .limit(1);

    if (existing[0]) {
      const updated = await db
        .update(users)
        .set({
          email: normalizedEmail,
          emailVerified: true,
          lastSeenAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing[0].id))
        .returning();
      return updated[0]!;
    }

    const inserted = await db
      .insert(users)
      .values({
        firebaseUid: providerKey,
        email: normalizedEmail,
        authProvider: params.provider,
        emailVerified: true,
        displayName: params.displayName?.slice(0, 40) ?? null,
        avatarUrl:
          params.avatarUrl && params.avatarUrl.startsWith('https://')
            ? params.avatarUrl
            : null,
        profileCompleted: false,
      })
      .onConflictDoUpdate({
        target: users.firebaseUid,
        set: {
          email: normalizedEmail,
          emailVerified: true,
          lastSeenAt: new Date(),
          updatedAt: new Date(),
        },
      })
      .returning();

    return inserted[0]!;
  } catch (error) {
    console.error(`Database upsertOAuthUser (${params.provider}) failed:`, error);
    throw new Error(`No se pudo sincronizar la cuenta de ${providerLabel}.`, {
      cause: error,
    });
  }
}

export async function createEmailUser(params: {
  email: string;
  passwordHash: string;
}): Promise<UserRow> {
  try {
    const normalizedEmail = normalizeEmail(params.email);
    const inserted = await db
      .insert(users)
      .values({
        email: normalizedEmail,
        passwordHash: params.passwordHash,
        authProvider: 'email',
        emailVerified: false,
        profileCompleted: false,
      })
      .returning();
    return inserted[0]!;
  } catch (error) {
    console.error('Database createEmailUser failed:', error);
    throw new Error('No se pudo crear la cuenta.', { cause: error });
  }
}

export async function createVerificationCodeRecord(
  userId: number,
  email: string,
  plainCode: string,
): Promise<Date> {
  try {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS);
    const codeHash = hashOtpCode(plainCode);

    await db
      .update(verificationCodes)
      .set({ consumedAt: now })
      .where(
        and(
          eq(verificationCodes.userId, userId),
          isNull(verificationCodes.consumedAt),
        ),
      );

    await db.insert(verificationCodes).values({
      userId,
      email: normalizeEmail(email),
      codeHash,
      purpose: 'email_verify',
      attempts: 0,
      maxAttempts: 5,
      expiresAt,
    });

    return expiresAt;
  } catch (error) {
    console.error('Database createVerificationCodeRecord failed:', error);
    throw new Error('No se pudo generar el código de verificación.', {
      cause: error,
    });
  }
}

export async function getLatestVerificationCodeTime(
  userId: number,
): Promise<Date | null> {
  try {
    const rows = await db
      .select({ createdAt: verificationCodes.createdAt })
      .from(verificationCodes)
      .where(eq(verificationCodes.userId, userId))
      .orderBy(desc(verificationCodes.createdAt))
      .limit(1);
    return rows[0]?.createdAt ?? null;
  } catch (error) {
    console.error('Database getLatestVerificationCodeTime failed:', error);
    throw new Error('Error al verificar el historial de códigos.', {
      cause: error,
    });
  }
}

export async function verifyAndConsumeCode(
  userId: number,
  plainCode: string,
): Promise<
  | { ok: true; user: UserRow }
  | {
      ok: false;
      reason: 'missing' | 'expired' | 'too_many' | 'invalid';
      attemptsLeft?: number;
    }
> {
  try {
    const rows = await db
      .select()
      .from(verificationCodes)
      .where(
        and(
          eq(verificationCodes.userId, userId),
          isNull(verificationCodes.consumedAt),
        ),
      )
      .orderBy(desc(verificationCodes.createdAt))
      .limit(1);

    const record = rows[0];
    if (!record) return { ok: false, reason: 'missing' };

    const now = new Date();
    if (record.expiresAt <= now) {
      await db
        .update(verificationCodes)
        .set({ consumedAt: now })
        .where(eq(verificationCodes.id, record.id));
      return { ok: false, reason: 'expired' };
    }

    if (record.attempts >= record.maxAttempts) {
      return { ok: false, reason: 'too_many' };
    }

    const matches = verifyOtpCode(plainCode, record.codeHash);
    if (!matches) {
      const nextAttempts = record.attempts + 1;
      await db
        .update(verificationCodes)
        .set({
          attempts: nextAttempts,
          consumedAt: nextAttempts >= record.maxAttempts ? now : null,
        })
        .where(eq(verificationCodes.id, record.id));
      return {
        ok: false,
        reason: nextAttempts >= record.maxAttempts ? 'too_many' : 'invalid',
        attemptsLeft: Math.max(0, record.maxAttempts - nextAttempts),
      };
    }

    await db
      .update(verificationCodes)
      .set({ consumedAt: now })
      .where(eq(verificationCodes.id, record.id));

    const updatedUsers = await db
      .update(users)
      .set({ emailVerified: true, lastSeenAt: now, updatedAt: now })
      .where(eq(users.id, userId))
      .returning();

    if (!updatedUsers[0]) return { ok: false, reason: 'missing' };
    return { ok: true, user: updatedUsers[0] };
  } catch (error) {
    console.error('Database verifyAndConsumeCode failed:', error);
    throw new Error('No se pudo verificar el código.', { cause: error });
  }
}

export async function createSessionRecord(userId: number): Promise<string> {
  try {
    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    await db.insert(sessions).values({ userId, tokenHash, expiresAt });
    return rawToken;
  } catch (error) {
    console.error('Database createSessionRecord failed:', error);
    throw new Error('No se pudo iniciar sesión.', { cause: error });
  }
}

export async function getUserBySessionToken(
  rawToken: string,
): Promise<UserRow | null> {
  try {
    const tokenHash = hashSessionToken(rawToken);
    const now = new Date();
    const rows = await db
      .select({ user: users })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
      .limit(1);
    return rows[0]?.user ?? null;
  } catch (error) {
    console.error('Database getUserBySessionToken failed:', error);
    throw new Error('Error al validar la sesión.', { cause: error });
  }
}

export async function deleteSessionByToken(rawToken: string): Promise<void> {
  try {
    const tokenHash = hashSessionToken(rawToken);
    await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
  } catch (error) {
    console.error('Database deleteSessionByToken failed:', error);
    throw new Error('Error al cerrar sesión.', { cause: error });
  }
}

export async function isUsernameAvailable(
  username: string,
  excludeUserId?: number,
): Promise<boolean> {
  try {
    const normalized = normalizeUsername(username);
    const conditions = excludeUserId
      ? and(eq(users.username, normalized), ne(users.id, excludeUserId))
      : eq(users.username, normalized);

    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(conditions)
      .limit(1);
    return rows.length === 0;
  } catch (error) {
    console.error('Database isUsernameAvailable failed:', error);
    throw new Error('Error al comprobar el nombre de usuario.', {
      cause: error,
    });
  }
}

export async function updateUserProfile(
  userId: number,
  params: {
    username: string;
    displayName: string | null;
    avatarUrl?: string | null;
    bannerUrl?: string | null;
    bannerColor?: string;
    bio?: string | null;
    customStatus?: string | null;
    customTypingText?: string | null;
    socialLinks?: SocialLink[];
    profileDecor?: ProfileDecor;
  },
): Promise<UserRow> {
  try {
    const updatePayload: Partial<typeof users.$inferInsert> = {
      username: normalizeUsername(params.username),
      displayName: params.displayName?.trim() || null,
      profileCompleted: true,
      updatedAt: new Date(),
    };
    if (params.avatarUrl !== undefined) {
      updatePayload.avatarUrl = params.avatarUrl || null;
    }
    if (params.bannerUrl !== undefined) {
      updatePayload.bannerUrl = params.bannerUrl || null;
    }
    if (params.bannerColor !== undefined) {
      updatePayload.bannerColor = params.bannerColor;
    }
    if (params.bio !== undefined) {
      updatePayload.bio = params.bio?.trim() || null;
    }
    if (params.customStatus !== undefined) {
      updatePayload.customStatus = params.customStatus?.trim().slice(0, 80) || null;
    }
    if (params.customTypingText !== undefined) {
      updatePayload.customTypingText = params.customTypingText?.trim().slice(0, 60) || null;
    }
    if (params.socialLinks !== undefined) {
      updatePayload.socialLinks = params.socialLinks;
    }
    if (params.profileDecor !== undefined) {
      updatePayload.profileDecor = params.profileDecor;
    }

    const updated = await db
      .update(users)
      .set(updatePayload)
      .where(eq(users.id, userId))
      .returning();

    if (!updated[0]) throw new Error('Usuario no encontrado.');
    return updated[0];
  } catch (error) {
    console.error('Database updateUserProfile failed:', error);
    throw new Error('No se pudo actualizar el perfil.', { cause: error });
  }
}

export async function updateUserStatus(
  userId: number,
  params: {
    status?: UserStatus;
    customStatus?: string | null;
    notificationSounds?: boolean;
  },
): Promise<UserRow> {
  const patch: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
  if (params.status !== undefined) patch.status = params.status;
  if (params.customStatus !== undefined) {
    patch.customStatus = params.customStatus?.trim().slice(0, 80) || null;
  }
  if (params.notificationSounds !== undefined) {
    patch.notificationSounds = params.notificationSounds;
  }
  const [updated] = await db
    .update(users)
    .set(patch)
    .where(eq(users.id, userId))
    .returning();
  if (!updated) throw new Error('Usuario no encontrado.');
  return updated;
}

export async function touchUserLastSeen(userId: number): Promise<Date> {
  const now = new Date();
  try {
    await db
      .update(users)
      .set({ lastSeenAt: now })
      .where(eq(users.id, userId));
  } catch (error) {
    console.error('Database touchUserLastSeen failed:', error);
  }
  return now;
}

export async function searchRealUsers(
  rawQuery: string,
  currentUserId: number,
  onlineUserIds: Set<number>,
): Promise<PublicPeer[]> {
  try {
    const q = rawQuery.trim().replace(/^@+/, '').toLowerCase();
    const pattern = `%${q}%`;

    const rows = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        bannerUrl: users.bannerUrl,
        bannerColor: users.bannerColor,
        bio: users.bio,
        status: users.status,
        customStatus: users.customStatus,
        customTypingText: users.customTypingText,
        socialLinks: users.socialLinks,
        profileDecor: users.profileDecor,
        lastSeenAt: users.lastSeenAt,
      })
      .from(users)
      .where(
        and(
          ne(users.id, currentUserId),
          eq(users.profileCompleted, true),
          q.length > 0
            ? or(
                ilike(users.username, pattern),
                ilike(users.displayName, pattern),
                ilike(users.email, pattern),
              )
            : undefined,
        ),
      )
      .orderBy(desc(users.lastSeenAt))
      .limit(24);

    return rows
      .filter((r) => Boolean(r.username))
      .map((r) => toPublicPeer(r, onlineUserIds));
  } catch (error) {
    console.error('Database searchRealUsers failed:', error);
    throw new Error('Error al buscar usuarios.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Custom Emojis (global among friends with automatic creator disambiguation)
// ---------------------------------------------------------------------------

export async function listCustomEmojis(): Promise<CustomEmoji[]> {
  try {
    const rows = await db
      .select({
        id: customEmojis.id,
        creatorId: customEmojis.creatorId,
        creatorUsername: users.username,
        name: customEmojis.name,
        imageUrl: customEmojis.imageUrl,
        animated: customEmojis.animated,
        createdAt: customEmojis.createdAt,
      })
      .from(customEmojis)
      .innerJoin(users, eq(customEmojis.creatorId, users.id))
      .orderBy(asc(customEmojis.name), asc(customEmojis.id));

    return computeCustomEmojiShortcodes(
      rows.map((r) => ({
        ...r,
        creatorUsername: r.creatorUsername || `user_${r.creatorId}`,
      })),
    );
  } catch (error) {
    console.error('Database listCustomEmojis failed:', error);
    throw new Error('No se pudieron cargar los emojis.', { cause: error });
  }
}

export async function createCustomEmoji(params: {
  creatorId: number;
  name: string;
  imageUrl: string;
  animated: boolean;
}): Promise<CustomEmoji> {
  try {
    const inserted = await db
      .insert(customEmojis)
      .values({
        creatorId: params.creatorId,
        name: params.name,
        imageUrl: params.imageUrl,
        animated: params.animated,
      })
      .returning();

    const all = await listCustomEmojis();
    const match = all.find((e) => e.id === inserted[0]!.id);
    if (!match) throw new Error('Emoji creado no encontrado.');
    return match;
  } catch (error) {
    console.error('Database createCustomEmoji failed:', error);
    throw new Error(
      'Ya tienes un emoji con ese nombre o no se pudo guardar.',
      { cause: error },
    );
  }
}

export async function deleteCustomEmoji(
  emojiId: number,
  userId: number,
): Promise<boolean> {
  try {
    const deleted = await db
      .delete(customEmojis)
      .where(
        and(eq(customEmojis.id, emojiId), eq(customEmojis.creatorId, userId)),
      )
      .returning({ id: customEmojis.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database deleteCustomEmoji failed:', error);
    throw new Error('No se pudo borrar el emoji.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Favorite GIFs
// ---------------------------------------------------------------------------

export async function listFavoriteGifs(userId: number): Promise<FavoriteGif[]> {
  try {
    const rows = await db
      .select()
      .from(favoriteGifs)
      .where(eq(favoriteGifs.userId, userId))
      .orderBy(desc(favoriteGifs.createdAt));

    return rows.map((r) => ({
      id: r.id,
      url: r.url,
      previewUrl: r.previewUrl,
      title: r.title,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database listFavoriteGifs failed:', error);
    throw new Error('No se pudieron cargar tus GIFs favoritos.', {
      cause: error,
    });
  }
}

export async function toggleFavoriteGif(params: {
  userId: number;
  url: string;
  previewUrl?: string | null;
  title?: string;
}): Promise<{ saved: boolean; favorites: FavoriteGif[] }> {
  try {
    const existing = await db
      .select({ id: favoriteGifs.id })
      .from(favoriteGifs)
      .where(
        and(
          eq(favoriteGifs.userId, params.userId),
          eq(favoriteGifs.url, params.url),
        ),
      )
      .limit(1);

    if (existing[0]) {
      await db
        .delete(favoriteGifs)
        .where(eq(favoriteGifs.id, existing[0].id));
      return { saved: false, favorites: await listFavoriteGifs(params.userId) };
    }

    await db.insert(favoriteGifs).values({
      userId: params.userId,
      url: params.url,
      previewUrl: params.previewUrl ?? params.url,
      title: (params.title || 'GIF').slice(0, 80),
    });

    return { saved: true, favorites: await listFavoriteGifs(params.userId) };
  } catch (error) {
    console.error('Database toggleFavoriteGif failed:', error);
    throw new Error('No se pudo actualizar favoritos.', { cause: error });
  }
}

const GIF_STOP_TOKENS = new Set([
  'gif',
  'webp',
  'http',
  'https',
  'api',
  'uploads',
  'media',
  'static',
  'www',
  'com',
  'net',
  'org',
  'klipy',
  'giphy',
  'tenor',
  'cdn',
  'image',
  'images',
]);

function extractUrlKeywords(rawUrl: string): string {
  const withoutQuery = rawUrl.split('?')[0]?.split('#')[0] || '';
  const tail = withoutQuery.split('/').slice(-2).join(' ');
  return normalizeGifSearchText(tail)
    .split(' ')
    .filter(
      (tok) =>
        tok.length >= 2 &&
        !GIF_STOP_TOKENS.has(tok) &&
        !/^[0-9a-f]{12,}$/.test(tok),
    )
    .join(' ');
}

export async function indexGifCatalogItems(params: {
  provider: string;
  query: string;
  items: Array<{ url: string; previewUrl?: string; title?: string }>;
}): Promise<void> {
  if (params.items.length === 0) return;
  const queryTag = normalizeGifSearchText(params.query);
  try {
    for (const item of params.items.slice(0, 12)) {
      if (!item.url || !item.url.startsWith('https://')) continue;
      const title = (item.title || 'GIF').slice(0, 80);
      const urlKeys = extractUrlKeywords(item.url);
      const hasDescriptiveMetadata =
        (normalizeGifSearchText(title) && normalizeGifSearchText(title) !== 'gif') ||
        urlKeys.split(' ').filter(Boolean).length >= 2;
      const matchesQuery =
        !queryTag ||
        !hasDescriptiveMetadata ||
        scoreGifTextMatch(title, urlKeys, queryTag) > 0;

      const tagSet = new Set(
        [
          matchesQuery ? queryTag : '',
          normalizeGifSearchText(title),
          urlKeys,
        ]
          .join(' ')
          .split(' ')
          .filter(Boolean),
      );
      const tagsStr = Array.from(tagSet).join(' ').slice(0, 240);

      await db
        .insert(gifCatalog)
        .values({
          url: item.url,
          previewUrl: item.previewUrl || item.url,
          title,
          tags: tagsStr,
          provider: params.provider.toLowerCase(),
        })
        .onConflictDoUpdate({
          target: gifCatalog.url,
          set:
            queryTag && matchesQuery
              ? {
                  tags: sql`CASE WHEN position(${queryTag} in ${gifCatalog.tags}) > 0 THEN ${gifCatalog.tags} ELSE left(trim(${gifCatalog.tags} || ' ' || ${queryTag}), 240) END`,
                }
              : { title: sql`${gifCatalog.title}` },
        });
    }
  } catch (error) {
    // Non-fatal background indexing
    console.warn('indexGifCatalogItems skipped:', error);
  }
}

export async function searchLocalGifs(params: {
  userId: number;
  query: string;
  limit?: number;
  offset?: number;
}): Promise<
  Array<{
    id: string;
    url: string;
    previewUrl: string;
    title: string;
    source: 'favorite' | 'chat' | 'catalog';
  }>
> {
  const limit = Math.min(Math.max(params.limit ?? 48, 1), 80);
  const offset = Math.max(params.offset ?? 0, 0);
  const normQuery = normalizeGifSearchText(params.query);

  try {
    // 1. User's saved favorite GIFs
    const favRows = await db
      .select({
        id: favoriteGifs.id,
        url: favoriteGifs.url,
        previewUrl: favoriteGifs.previewUrl,
        title: favoriteGifs.title,
        createdAt: favoriteGifs.createdAt,
      })
      .from(favoriteGifs)
      .where(eq(favoriteGifs.userId, params.userId))
      .orderBy(desc(favoriteGifs.createdAt))
      .limit(200);

    // 2. Conversations & server channels this user belongs to
    const memberConvRows = await db
      .select({ id: conversationMembers.conversationId })
      .from(conversationMembers)
      .where(eq(conversationMembers.userId, params.userId));
    const dmConvRows = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(
        or(
          eq(conversations.userOneId, params.userId),
          eq(conversations.userTwoId, params.userId),
        ),
      );
    const convIds = Array.from(
      new Set([...memberConvRows.map((r) => r.id), ...dmConvRows.map((r) => r.id)]),
    );

    const serverMemberRows = await db
      .select({ serverId: serverMembers.serverId })
      .from(serverMembers)
      .where(eq(serverMembers.userId, params.userId));
    const serverIds = serverMemberRows.map((r) => r.serverId);

    let channelIds: number[] = [];
    if (serverIds.length > 0) {
      const chRows = await db
        .select({ id: channels.id })
        .from(channels)
        .where(inArray(channels.serverId, serverIds));
      channelIds = chRows.map((r) => r.id);
    }

    const scopeFilters = [];
    if (convIds.length > 0) {
      scopeFilters.push(inArray(messages.conversationId, convIds));
    }
    if (channelIds.length > 0) {
      scopeFilters.push(inArray(messages.channelId, channelIds));
    }
    scopeFilters.push(eq(messages.senderId, params.userId));

    const msgRows = await db
      .select({
        id: messages.id,
        url: messages.attachmentUrl,
        name: messages.attachmentName,
        body: messages.body,
        createdAt: messages.createdAt,
      })
      .from(messages)
      .where(and(eq(messages.attachmentType, 'gif'), or(...scopeFilters)))
      .orderBy(desc(messages.createdAt))
      .limit(200);

    // 3. Previously cached/harvested Klipy/external GIFs in DB
    const dbCatalogRows = await db
      .select({
        id: gifCatalog.id,
        url: gifCatalog.url,
        previewUrl: gifCatalog.previewUrl,
        title: gifCatalog.title,
        tags: gifCatalog.tags,
        createdAt: gifCatalog.createdAt,
      })
      .from(gifCatalog)
      .orderBy(desc(gifCatalog.createdAt))
      .limit(1500);

    const byUrl = new Map<
      string,
      {
        id: string;
        url: string;
        previewUrl: string;
        title: string;
        source: 'favorite' | 'chat' | 'catalog';
        score: number;
        orderTie: number;
      }
    >();

    for (const r of favRows) {
      const title = r.title || 'GIF';
      const urlKeys = extractUrlKeywords(r.url);
      const score = normQuery ? scoreGifTextMatch(title, urlKeys, normQuery) : 25;
      if (score <= 0) continue;
      byUrl.set(r.url, {
        id: `fav:${r.id}`,
        url: r.url,
        previewUrl: r.previewUrl || r.url,
        title,
        source: 'favorite',
        score: normQuery ? score + 20 : 25,
        orderTie: r.createdAt.getTime(),
      });
    }

    for (const r of msgRows) {
      if (!r.url) continue;
      const title = (r.name || r.body || 'GIF').slice(0, 80);
      const extraTags = `${r.body || ''} ${extractUrlKeywords(r.url)}`;
      const score = normQuery ? scoreGifTextMatch(title, extraTags, normQuery) : 15;
      if (score <= 0) continue;
      const existing = byUrl.get(r.url);
      if (existing && existing.score >= score) continue;
      byUrl.set(r.url, {
        id: `msg:${r.id}`,
        url: r.url,
        previewUrl: r.url,
        title,
        source: existing?.source === 'favorite' ? 'favorite' : 'chat',
        score: normQuery ? score + 10 : 15,
        orderTie: r.createdAt.getTime(),
      });
    }

    for (const r of dbCatalogRows) {
      const score = normQuery ? scoreGifTextMatch(r.title, r.tags, normQuery) : 8;
      if (score <= 0) continue;
      const existing = byUrl.get(r.url);
      if (existing && existing.score >= score) continue;
      byUrl.set(r.url, {
        id: `catdb:${r.id}`,
        url: r.url,
        previewUrl: r.previewUrl || r.url,
        title: r.title,
        source: existing?.source ?? 'catalog',
        score,
        orderTie: r.createdAt.getTime(),
      });
    }

    // 4. Built-in verified catalog (works offline / out-of-the-box for any topic!)
    const builtIn = normQuery
      ? LOCAL_GIF_CATALOG
      : searchBuiltInLocalCatalog('', offset + limit + 40, 0);
    for (let idx = 0; idx < builtIn.length; idx += 1) {
      const item = builtIn[idx]!;
      const score = normQuery
        ? scoreGifTextMatch(item.title, item.tags, normQuery)
        : Math.max(2, 2000 - idx);
      if (score <= 0) continue;
      const existing = byUrl.get(item.url);
      if (existing && existing.score >= score) continue;
      byUrl.set(item.url, {
        id: item.id,
        url: item.url,
        previewUrl: item.previewUrl,
        title: item.title,
        source: existing?.source ?? 'catalog',
        score,
        orderTie: 2000 - idx,
      });
    }

    return Array.from(byUrl.values())
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return b.orderTie - a.orderTie;
      })
      .slice(offset, offset + limit)
      .map(({ id, url, previewUrl, title, source }) => ({
        id,
        url,
        previewUrl,
        title,
        source,
      }));
  } catch (error) {
    console.error('Database searchLocalGifs failed:', error);
    // Still return built-in catalog so search never breaks completely
    return searchBuiltInLocalCatalog(params.query, limit, offset).map((item) => ({
      id: item.id,
      url: item.url,
      previewUrl: item.previewUrl,
      title: item.title,
      source: 'catalog' as const,
    }));
  }
}

// ---------------------------------------------------------------------------
// DMs & WhatsApp-style Group Chats
// ---------------------------------------------------------------------------

export async function getOrCreateDmConversation(
  userAId: number,
  userBId: number,
) {
  try {
    const userOneId = Math.min(userAId, userBId);
    const userTwoId = Math.max(userAId, userBId);

    const existing = await db
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.isGroup, false),
          eq(conversations.userOneId, userOneId),
          eq(conversations.userTwoId, userTwoId),
        ),
      )
      .limit(1);

    if (existing[0]) return existing[0];

    const inserted = await db
      .insert(conversations)
      .values({ userOneId, userTwoId, isGroup: false })
      .onConflictDoNothing({
        target: [conversations.userOneId, conversations.userTwoId],
      })
      .returning();

    if (inserted[0]) {
      await db
        .insert(conversationMembers)
        .values([
          { conversationId: inserted[0].id, userId: userOneId, role: 'member' },
          { conversationId: inserted[0].id, userId: userTwoId, role: 'member' },
        ])
        .onConflictDoNothing();
      return inserted[0];
    }

    const retry = await db
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.isGroup, false),
          eq(conversations.userOneId, userOneId),
          eq(conversations.userTwoId, userTwoId),
        ),
      )
      .limit(1);

    if (!retry[0]) throw new Error('No se pudo crear la conversación.');
    return retry[0];
  } catch (error) {
    console.error('Database getOrCreateDmConversation failed:', error);
    throw new Error('No se pudo abrir la conversación.', { cause: error });
  }
}

export async function createGroupConversation(params: {
  ownerId: number;
  name: string;
  iconUrl?: string | null;
  memberIds: number[];
}) {
  try {
    const uniqueMemberIds = Array.from(
      new Set([params.ownerId, ...params.memberIds]),
    );
    const [created] = await db
      .insert(conversations)
      .values({
        isGroup: true,
        name: params.name.trim().slice(0, 60),
        iconUrl: params.iconUrl || null,
        ownerId: params.ownerId,
      })
      .returning();

    if (!created) throw new Error('No se pudo crear el grupo.');

    await db.insert(conversationMembers).values(
      uniqueMemberIds.map((uid) => ({
        conversationId: created.id,
        userId: uid,
        role: uid === params.ownerId ? 'owner' : 'member',
      })),
    );

    return { conversation: created, memberIds: uniqueMemberIds };
  } catch (error) {
    console.error('Database createGroupConversation failed:', error);
    throw new Error('No se pudo crear el grupo.', { cause: error });
  }
}

export async function updateGroupConversation(params: {
  conversationId: number;
  name?: string;
  iconUrl?: string | null;
}) {
  const payload: Partial<typeof conversations.$inferInsert> = {};
  if (params.name !== undefined) payload.name = params.name.trim().slice(0, 60);
  if (params.iconUrl !== undefined) payload.iconUrl = params.iconUrl || null;
  const [updated] = await db
    .update(conversations)
    .set(payload)
    .where(eq(conversations.id, params.conversationId))
    .returning();
  return updated ?? null;
}

export async function addMembersToGroup(
  conversationId: number,
  userIds: number[],
): Promise<void> {
  if (userIds.length === 0) return;
  await db
    .insert(conversationMembers)
    .values(
      Array.from(new Set(userIds)).map((uid) => ({
        conversationId,
        userId: uid,
        role: 'member',
      })),
    )
    .onConflictDoNothing();
}

export async function removeMemberFromGroup(
  conversationId: number,
  userId: number,
): Promise<void> {
  await db
    .delete(conversationMembers)
    .where(
      and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, userId),
      ),
    );
}

export async function getConversationMemberIds(
  conversationId: number,
): Promise<number[]> {
  try {
    const convRows = await db
      .select({
        isGroup: conversations.isGroup,
        userOneId: conversations.userOneId,
        userTwoId: conversations.userTwoId,
      })
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);

    const conv = convRows[0];
    if (!conv) return [];

    if (!conv.isGroup && conv.userOneId && conv.userTwoId) {
      return [conv.userOneId, conv.userTwoId];
    }

    const memberRows = await db
      .select({ userId: conversationMembers.userId })
      .from(conversationMembers)
      .where(eq(conversationMembers.conversationId, conversationId));
    return memberRows.map((m) => m.userId);
  } catch (error) {
    console.error('Database getConversationMemberIds failed:', error);
    return [];
  }
}

export async function getConversationIfMember(
  conversationId: number,
  userId: number,
) {
  try {
    const convRows = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);
    const conv = convRows[0];
    if (!conv) return null;

    if (!conv.isGroup) {
      if (conv.userOneId === userId || conv.userTwoId === userId) {
        return conv;
      }
      return null;
    }

    const member = await db
      .select({ id: conversationMembers.id })
      .from(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, userId),
        ),
      )
      .limit(1);
    return member[0] ? conv : null;
  } catch (error) {
    console.error('Database getConversationIfMember failed:', error);
    throw new Error('Error al verificar la conversación.', { cause: error });
  }
}

export async function listConversationsForUser(
  userId: number,
  onlineUserIds: Set<number>,
): Promise<ConversationSummary[]> {
  try {
    const groupMembershipRows = await db
      .select({ conversationId: conversationMembers.conversationId })
      .from(conversationMembers)
      .where(eq(conversationMembers.userId, userId));
    const memberConvIds = groupMembershipRows.map((r) => r.conversationId);

    const convRows = await db
      .select()
      .from(conversations)
      .where(
        memberConvIds.length > 0
          ? or(
              eq(conversations.userOneId, userId),
              eq(conversations.userTwoId, userId),
              inArray(conversations.id, memberConvIds),
            )
          : or(
              eq(conversations.userOneId, userId),
              eq(conversations.userTwoId, userId),
            ),
      )
      .orderBy(desc(conversations.lastMessageAt));

    if (convRows.length === 0) return [];

    const convIds = convRows.map((c) => c.id);

    const allMemberRows = await db
      .select({
        conversationId: conversationMembers.conversationId,
        userId: conversationMembers.userId,
      })
      .from(conversationMembers)
      .where(inArray(conversationMembers.conversationId, convIds));

    const memberMap = new Map<number, Set<number>>();
    for (const c of convRows) {
      const set = new Set<number>();
      if (c.userOneId) set.add(c.userOneId);
      if (c.userTwoId) set.add(c.userTwoId);
      memberMap.set(c.id, set);
    }
    for (const mr of allMemberRows) {
      const set = memberMap.get(mr.conversationId) ?? new Set<number>();
      set.add(mr.userId);
      memberMap.set(mr.conversationId, set);
    }

    const allUserIds = Array.from(
      new Set(Array.from(memberMap.values()).flatMap((s) => Array.from(s))),
    );

    const userRows =
      allUserIds.length > 0
        ? await db
            .select({
              id: users.id,
              username: users.username,
              displayName: users.displayName,
              avatarUrl: users.avatarUrl,
              bannerUrl: users.bannerUrl,
              bannerColor: users.bannerColor,
              bio: users.bio,
              status: users.status,
              customStatus: users.customStatus,
              customTypingText: users.customTypingText,
              socialLinks: users.socialLinks,
              profileDecor: users.profileDecor,
              lastSeenAt: users.lastSeenAt,
            })
            .from(users)
            .where(inArray(users.id, allUserIds))
        : [];
    const userMap = new Map(
      userRows.map((u) => [u.id, toPublicPeer(u, onlineUserIds)]),
    );

    const unreadRows = await db
      .select({
        conversationId: messages.conversationId,
        count: sql<number>`count(*)::int`,
      })
      .from(messages)
      .where(
        and(
          ne(messages.senderId, userId),
          isNull(messages.readAt),
          inArray(messages.conversationId, convIds),
        ),
      )
      .groupBy(messages.conversationId);

    const unreadMap = new Map(
      unreadRows
        .filter((r): r is { conversationId: number; count: number } =>
          Boolean(r.conversationId),
        )
        .map((r) => [r.conversationId, r.count]),
    );

    const result: ConversationSummary[] = [];
    for (const c of convRows) {
      const memberIds = Array.from(memberMap.get(c.id) ?? []);
      const members = memberIds
        .map((id) => userMap.get(id))
        .filter((p): p is PublicPeer => Boolean(p));

      if (c.isGroup) {
        result.push({
          id: c.id,
          isGroup: true,
          name: c.name || 'Grupo',
          iconUrl: c.iconUrl,
          ownerId: c.ownerId,
          peer: null,
          memberCount: members.length,
          members,
          lastMessagePreview: c.lastMessagePreview,
          lastMessageAt: c.lastMessageAt.toISOString(),
          lastMessageSenderId: c.lastMessageSenderId,
          unreadCount: unreadMap.get(c.id) ?? 0,
        });
      } else {
        const peerId = c.userOneId === userId ? c.userTwoId : c.userOneId;
        const peer = peerId ? userMap.get(peerId) ?? null : null;
        if (!peer) continue;
        result.push({
          id: c.id,
          isGroup: false,
          name: null,
          iconUrl: null,
          ownerId: null,
          peer,
          memberCount: members.length,
          members,
          lastMessagePreview: c.lastMessagePreview,
          lastMessageAt: c.lastMessageAt.toISOString(),
          lastMessageSenderId: c.lastMessageSenderId,
          unreadCount: unreadMap.get(c.id) ?? 0,
        });
      }
    }

    return result;
  } catch (error) {
    console.error('Database listConversationsForUser failed:', error);
    throw new Error('No se pudieron cargar las conversaciones.', {
      cause: error,
    });
  }
}

// ---------------------------------------------------------------------------
// Discord-style Servers & Channels
// ---------------------------------------------------------------------------

export async function createServerWithDefaults(params: {
  ownerId: number;
  name: string;
  description?: string | null;
  iconUrl?: string | null;
  bannerUrl?: string | null;
}): Promise<ServerDetail> {
  try {
    const inviteCode = generateInviteCode();
    const [srv] = await db
      .insert(servers)
      .values({
        name: params.name.trim().slice(0, 60),
        description: params.description?.trim().slice(0, 240) || null,
        iconUrl: params.iconUrl || null,
        bannerUrl: params.bannerUrl || null,
        ownerId: params.ownerId,
        inviteCode,
      })
      .returning();

    if (!srv) throw new Error('No se pudo crear el servidor.');

    await db.insert(serverMembers).values({
      serverId: srv.id,
      userId: params.ownerId,
      role: 'owner',
    });

    await db.insert(channels).values([
      {
        serverId: srv.id,
        name: 'bienvenida',
        topic: 'Información general y bienvenida al servidor.',
        category: 'Información',
        type: 'info',
        position: 0,
      },
      {
        serverId: srv.id,
        name: 'anuncios',
        topic: 'Anuncios importantes del servidor.',
        category: 'Información',
        type: 'announcement',
        position: 1,
      },
      {
        serverId: srv.id,
        name: 'general',
        topic: 'Habla de lo que quieras con tus amigos.',
        category: 'Texto',
        type: 'text',
        position: 0,
      },
      {
        serverId: srv.id,
        name: 'clips-y-fotos',
        topic: 'Comparte imágenes, GIFs y videos.',
        category: 'Texto',
        type: 'text',
        position: 1,
      },
      {
        serverId: srv.id,
        name: 'Sala general',
        topic: 'Canal de voz',
        category: 'Voz',
        type: 'voice',
        position: 0,
      },
    ]);

    await ensureServerEveryoneRole(srv.id);
    await ensureDefaultServerBots(srv.id);

    const detail = await getServerDetailForUser(srv.id, params.ownerId, new Set());
    if (!detail) throw new Error('No se pudo cargar el servidor creado.');
    return detail;
  } catch (error) {
    console.error('Database createServerWithDefaults failed:', error);
    throw new Error('No se pudo crear el servidor.', { cause: error });
  }
}

export async function listServersForUser(
  userId: number,
): Promise<ServerSummary[]> {
  try {
    const memberships = await db
      .select({
        server: servers,
        role: serverMembers.role,
      })
      .from(serverMembers)
      .innerJoin(servers, eq(serverMembers.serverId, servers.id))
      .where(eq(serverMembers.userId, userId))
      .orderBy(asc(servers.createdAt));

    if (memberships.length === 0) return [];

    const serverIds = memberships.map((m) => m.server.id);
    const counts = await db
      .select({
        serverId: serverMembers.serverId,
        count: sql<number>`count(*)::int`,
      })
      .from(serverMembers)
      .where(inArray(serverMembers.serverId, serverIds))
      .groupBy(serverMembers.serverId);

    const countMap = new Map(counts.map((c) => [c.serverId, c.count]));

    return memberships.map(({ server, role }) => ({
      id: server.id,
      name: server.name,
      description: server.description,
      iconUrl: server.iconUrl,
      bannerUrl: server.bannerUrl,
      ownerId: server.ownerId,
      inviteCode: server.inviteCode,
      myRole:
        role === 'owner' || role === 'admin' ? role : 'member',
      memberCount: countMap.get(server.id) ?? 1,
      createdAt: server.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database listServersForUser failed:', error);
    throw new Error('No se pudieron cargar los servidores.', { cause: error });
  }
}

export async function getServerDetailForUser(
  serverId: number,
  userId: number,
  onlineUserIds: Set<number>,
): Promise<ServerDetail | null> {
  try {
    const memberRow = await db
      .select({ role: serverMembers.role })
      .from(serverMembers)
      .where(
        and(
          eq(serverMembers.serverId, serverId),
          eq(serverMembers.userId, userId),
        ),
      )
      .limit(1);

    if (!memberRow[0]) return null;

    const srvRows = await db
      .select()
      .from(servers)
      .where(eq(servers.id, serverId))
      .limit(1);
    const srv = srvRows[0];
    if (!srv) return null;

    const chRows = await db
      .select()
      .from(channels)
      .where(eq(channels.serverId, serverId))
      .orderBy(asc(channels.position), asc(channels.id));

    const memRows = await db
      .select({
        id: serverMembers.id,
        userId: serverMembers.userId,
        role: serverMembers.role,
        joinedAt: serverMembers.joinedAt,
        user: {
          id: users.id,
          username: users.username,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
          bannerUrl: users.bannerUrl,
          bannerColor: users.bannerColor,
          bio: users.bio,
          status: users.status,
          customStatus: users.customStatus,
          customTypingText: users.customTypingText,
          socialLinks: users.socialLinks,
          profileDecor: users.profileDecor,
          lastSeenAt: users.lastSeenAt,
        },
      })
      .from(serverMembers)
      .innerJoin(users, eq(serverMembers.userId, users.id))
      .where(eq(serverMembers.serverId, serverId))
      .orderBy(asc(serverMembers.joinedAt));

    const [roles, memberRoleMap, overridesMap, bots, myPermissions] = await Promise.all([
      listServerRoles(serverId),
      getMemberRoleIdsMap(serverId),
      getChannelOverridesMap(chRows.map((c) => c.id)),
      ensureDefaultServerBots(serverId),
      computeEffectiveServerPermissions(serverId, userId),
    ]);

    const roleById = new Map(roles.map((r) => [r.id, r]));

    const serializedMembers: ServerMember[] = memRows.map((m) => {
      const rIds = memberRoleMap.get(m.userId) ?? [];
      const coloredRoles = rIds
        .map((id) => roleById.get(id))
        .filter((r): r is NonNullable<typeof r> => Boolean(r && r.color))
        .sort((a, b) => b.position - a.position);

      return {
        id: m.id,
        userId: m.userId,
        role: m.role === 'owner' || m.role === 'admin' ? m.role : 'member',
        roleIds: rIds,
        topRoleColor: coloredRoles[0]?.color ?? null,
        joinedAt: m.joinedAt.toISOString(),
        user: toPublicPeer(m.user, onlineUserIds),
      };
    });

    const serializedChannels: ChannelSummary[] = chRows.map((ch) => ({
      id: ch.id,
      serverId: ch.serverId,
      name: ch.name,
      topic: ch.topic,
      category: ch.category,
      type:
        ch.type === 'info' ||
        ch.type === 'announcement' ||
        ch.type === 'voice'
          ? ch.type
          : 'text',
      position: ch.position,
      overrides: overridesMap.get(ch.id) ?? [],
    }));

    const myRole =
      memberRow[0].role === 'owner' || memberRow[0].role === 'admin'
        ? memberRow[0].role
        : 'member';

    return {
      id: srv.id,
      name: srv.name,
      description: srv.description,
      iconUrl: srv.iconUrl,
      bannerUrl: srv.bannerUrl,
      ownerId: srv.ownerId,
      inviteCode: srv.inviteCode,
      myRole,
      memberCount: serializedMembers.length,
      createdAt: srv.createdAt.toISOString(),
      channels: serializedChannels,
      members: serializedMembers,
      roles,
      bots,
      myPermissions,
    };
  } catch (error) {
    console.error('Database getServerDetailForUser failed:', error);
    throw new Error('No se pudo cargar el servidor.', { cause: error });
  }
}

export async function getServerMemberIds(serverId: number): Promise<number[]> {
  try {
    const rows = await db
      .select({ userId: serverMembers.userId })
      .from(serverMembers)
      .where(eq(serverMembers.serverId, serverId));
    return rows.map((r) => r.userId);
  } catch (error) {
    console.error('Database getServerMemberIds failed:', error);
    return [];
  }
}

export async function getServerMemberRole(
  serverId: number,
  userId: number,
): Promise<'owner' | 'admin' | 'member' | null> {
  const rows = await db
    .select({ role: serverMembers.role })
    .from(serverMembers)
    .where(
      and(
        eq(serverMembers.serverId, serverId),
        eq(serverMembers.userId, userId),
      ),
    )
    .limit(1);
  if (!rows[0]) return null;
  const r = rows[0].role;
  return r === 'owner' || r === 'admin' ? r : 'member';
}

export async function joinServerByInviteCode(
  inviteCode: string,
  userId: number,
): Promise<{ serverId: number } | null> {
  const cleaned = inviteCode.trim();
  const rows = await db
    .select({ id: servers.id })
    .from(servers)
    .where(eq(servers.inviteCode, cleaned))
    .limit(1);

  if (!rows[0]) return null;

  const banned = await isUserBannedFromServer(rows[0].id, userId);
  if (banned) {
    throw new Error('Estás baneado de este servidor.');
  }

  await db
    .insert(serverMembers)
    .values({
      serverId: rows[0].id,
      userId,
      role: 'member',
    })
    .onConflictDoNothing();

  return { serverId: rows[0].id };
}

export async function updateServerInfo(
  serverId: number,
  params: {
    name?: string;
    description?: string | null;
    iconUrl?: string | null;
    bannerUrl?: string | null;
  },
) {
  const payload: Partial<typeof servers.$inferInsert> = {};
  if (params.name !== undefined) payload.name = params.name.trim().slice(0, 60);
  if (params.description !== undefined)
    payload.description = params.description?.trim().slice(0, 240) || null;
  if (params.iconUrl !== undefined) payload.iconUrl = params.iconUrl || null;
  if (params.bannerUrl !== undefined)
    payload.bannerUrl = params.bannerUrl || null;

  const [updated] = await db
    .update(servers)
    .set(payload)
    .where(eq(servers.id, serverId))
    .returning();
  return updated ?? null;
}

export async function createServerChannel(params: {
  serverId: number;
  name: string;
  topic?: string | null;
  category: string;
  type: ChannelType;
}): Promise<ChannelSummary> {
  const cleanName =
    params.type === 'voice'
      ? params.name.trim().slice(0, 40)
      : params.name
          .trim()
          .toLowerCase()
          .replace(/\s+/g, '-')
          .replace(/[^a-z0-9áéíóúñ_-]/g, '')
          .slice(0, 40) || 'canal';

  const existingCount = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(channels)
    .where(
      and(
        eq(channels.serverId, params.serverId),
        eq(channels.category, params.category),
      ),
    );

  const [created] = await db
    .insert(channels)
    .values({
      serverId: params.serverId,
      name: cleanName,
      topic: params.topic?.trim().slice(0, 200) || null,
      category: params.category.trim().slice(0, 32) || 'Texto',
      type: params.type,
      position: existingCount[0]?.count ?? 0,
    })
    .returning();

  return {
    id: created!.id,
    serverId: created!.serverId,
    name: created!.name,
    topic: created!.topic,
    category: created!.category,
    type: params.type,
    position: created!.position,
  };
}

export async function deleteServerChannel(
  serverId: number,
  channelId: number,
): Promise<boolean> {
  const deleted = await db
    .delete(channels)
    .where(and(eq(channels.id, channelId), eq(channels.serverId, serverId)))
    .returning({ id: channels.id });
  return deleted.length > 0;
}

export async function getChannelWithAccess(channelId: number, userId: number) {
  const rows = await db
    .select({
      channel: channels,
      role: serverMembers.role,
    })
    .from(channels)
    .innerJoin(
      serverMembers,
      and(
        eq(serverMembers.serverId, channels.serverId),
        eq(serverMembers.userId, userId),
      ),
    )
    .where(eq(channels.id, channelId))
    .limit(1);

  if (!rows[0]) return null;
  const r = rows[0].role;
  return {
    channel: rows[0].channel,
    role: (r === 'owner' || r === 'admin' ? r : 'member') as
      | 'owner'
      | 'admin'
      | 'member',
  };
}

// ---------------------------------------------------------------------------
// Messages, Replies, Attachments & Reactions
// ---------------------------------------------------------------------------

async function hydrateMessages(rows: MessageRow[]): Promise<ChatMessage[]> {
  if (rows.length === 0) return [];

  const msgIds = rows.map((r) => r.id);
  const replyIds = Array.from(
    new Set(
      rows.map((r) => r.replyToId).filter((id): id is number => Boolean(id)),
    ),
  );

  const replyRows =
    replyIds.length > 0
      ? await db.select().from(messages).where(inArray(messages.id, replyIds))
      : [];
  const replyMap = new Map(replyRows.map((r) => [r.id, r]));

  const senderIds = Array.from(
    new Set([
      ...rows.map((r) => r.senderId),
      ...replyRows.map((r) => r.senderId),
    ]),
  );

  const senderRows =
    senderIds.length > 0
      ? await db
          .select({
            id: users.id,
            username: users.username,
            displayName: users.displayName,
            avatarUrl: users.avatarUrl,
            bannerUrl: users.bannerUrl,
            bannerColor: users.bannerColor,
            bio: users.bio,
            status: users.status,
            customStatus: users.customStatus,
            socialLinks: users.socialLinks,
            profileDecor: users.profileDecor,
          })
          .from(users)
          .where(inArray(users.id, senderIds))
      : [];
  const senderMap = new Map(
    senderRows.map((s) => [s.id, toMessageSender(s)]),
  );

  const pollIds = Array.from(
    new Set(rows.map((r) => r.pollId).filter((id): id is number => Boolean(id))),
  );
  const pollsMap = await getPollsMap(pollIds);

  const reactionRows = await db
    .select()
    .from(messageReactions)
    .where(inArray(messageReactions.messageId, msgIds))
    .orderBy(asc(messageReactions.id));

  const reactionByMsg = new Map<number, Map<string, number[]>>();
  for (const rx of reactionRows) {
    let byEmoji = reactionByMsg.get(rx.messageId);
    if (!byEmoji) {
      byEmoji = new Map();
      reactionByMsg.set(rx.messageId, byEmoji);
    }
    const list = byEmoji.get(rx.emoji) ?? [];
    list.push(rx.userId);
    byEmoji.set(rx.emoji, list);
  }

  return rows.map((row) => {
    const sender: MessageSender = senderMap.get(row.senderId) ?? {
      id: row.senderId,
      username: `user_${row.senderId}`,
      displayName: null,
      avatarUrl: null,
      bannerUrl: null,
      bannerColor: '#0F766E',
      bio: null,
    };

    let replyTo: MessageReplyPreview | null = null;
    if (row.replyToId) {
      const parent = replyMap.get(row.replyToId);
      if (parent) {
        const parentSender = senderMap.get(parent.senderId);
        replyTo = {
          id: parent.id,
          senderId: parent.senderId,
          senderName:
            parent.botName ||
            parentSender?.displayName ||
            parentSender?.username ||
            'Usuario',
          senderAvatarUrl: parent.botName ? null : (parentSender?.avatarUrl ?? null),
          body: parent.body,
          attachmentType:
            parent.attachmentType === 'image' ||
            parent.attachmentType === 'gif' ||
            parent.attachmentType === 'video' ||
            parent.attachmentType === 'audio'
              ? parent.attachmentType
              : null,
        };
      } else {
        replyTo = {
          id: row.replyToId,
          senderId: 0,
          senderName: 'Mensaje',
          senderAvatarUrl: null,
          body: 'Mensaje eliminado',
          attachmentType: null,
          deleted: true,
        };
      }
    }

    const byEmoji = reactionByMsg.get(row.id);
    const reactions: ReactionSummary[] = byEmoji
      ? Array.from(byEmoji.entries()).map(([emoji, userIds]) => ({
          emoji,
          count: userIds.length,
          userIds,
        }))
      : [];

    const attType: AttachmentType | null =
      row.attachmentType === 'image' ||
      row.attachmentType === 'gif' ||
      row.attachmentType === 'video' ||
      row.attachmentType === 'audio'
        ? row.attachmentType
        : null;

    return {
      id: row.id,
      conversationId: row.conversationId,
      channelId: row.channelId,
      senderId: row.senderId,
      sender,
      body: row.body,
      replyToId: row.replyToId,
      replyTo,
      attachmentUrl: row.attachmentUrl,
      attachmentType: attType,
      attachmentName: row.attachmentName,
      pollId: row.pollId ?? null,
      poll: row.pollId ? (pollsMap.get(row.pollId) ?? null) : null,
      botName: row.botName ?? null,
      botColor: row.botColor ?? null,
      botAvatar: row.botAvatar ?? null,
      clientMessageId: row.clientMessageId,
      readAt: row.readAt ? row.readAt.toISOString() : null,
      reactions,
      createdAt: row.createdAt.toISOString(),
    };
  });
}

export async function getConversationMessages(
  conversationId: number,
  limitCount = 60,
  beforeId?: number,
): Promise<{ messages: ChatMessage[]; hasMore: boolean }> {
  try {
    const safeLimit = Math.min(Math.max(limitCount, 1), 100);
    const whereClause = beforeId
      ? and(
          eq(messages.conversationId, conversationId),
          lt(messages.id, beforeId),
        )
      : eq(messages.conversationId, conversationId);

    const rows = await db
      .select()
      .from(messages)
      .where(whereClause)
      .orderBy(desc(messages.id))
      .limit(safeLimit + 1);

    const hasMore = rows.length > safeLimit;
    const sliced = hasMore ? rows.slice(0, safeLimit) : rows;
    sliced.reverse();

    return {
      messages: await hydrateMessages(sliced),
      hasMore,
    };
  } catch (error) {
    console.error('Database getConversationMessages failed:', error);
    throw new Error('No se pudieron cargar los mensajes.', { cause: error });
  }
}

export async function getChannelMessages(
  channelId: number,
  limitCount = 60,
  beforeId?: number,
): Promise<{ messages: ChatMessage[]; hasMore: boolean }> {
  try {
    const safeLimit = Math.min(Math.max(limitCount, 1), 100);
    const whereClause = beforeId
      ? and(eq(messages.channelId, channelId), lt(messages.id, beforeId))
      : eq(messages.channelId, channelId);

    const rows = await db
      .select()
      .from(messages)
      .where(whereClause)
      .orderBy(desc(messages.id))
      .limit(safeLimit + 1);

    const hasMore = rows.length > safeLimit;
    const sliced = hasMore ? rows.slice(0, safeLimit) : rows;
    sliced.reverse();

    return {
      messages: await hydrateMessages(sliced),
      hasMore,
    };
  } catch (error) {
    console.error('Database getChannelMessages failed:', error);
    throw new Error('No se pudieron cargar los mensajes del canal.', {
      cause: error,
    });
  }
}

export async function createMessageIdempotent(params: {
  conversationId?: number | null;
  channelId?: number | null;
  senderId: number;
  body: string;
  replyToId?: number | null;
  attachmentUrl?: string | null;
  attachmentType?: AttachmentType | null;
  attachmentName?: string | null;
  pollId?: number | null;
  botName?: string | null;
  botColor?: string | null;
  botAvatar?: string | null;
  clientMessageId?: string | null;
}): Promise<{ message: ChatMessage; created: boolean }> {
  try {
    const trimmed = params.body.trim();

    if (params.clientMessageId) {
      const existing = await db
        .select()
        .from(messages)
        .where(
          and(
            eq(messages.senderId, params.senderId),
            eq(messages.clientMessageId, params.clientMessageId),
          ),
        )
        .limit(1);
      if (existing[0]) {
        const [hydrated] = await hydrateMessages([existing[0]]);
        return { message: hydrated!, created: false };
      }
    }

    const inserted = await db
      .insert(messages)
      .values({
        conversationId: params.conversationId ?? null,
        channelId: params.channelId ?? null,
        senderId: params.senderId,
        body: trimmed,
        replyToId: params.replyToId ?? null,
        attachmentUrl: params.attachmentUrl ?? null,
        attachmentType: params.attachmentType ?? null,
        attachmentName: params.attachmentName?.slice(0, 120) ?? null,
        pollId: params.pollId ?? null,
        botName: params.botName ?? null,
        botColor: params.botColor ?? null,
        botAvatar: params.botAvatar ?? null,
        clientMessageId: params.clientMessageId ?? null,
      })
      .onConflictDoNothing({
        target: [messages.senderId, messages.clientMessageId],
      })
      .returning();

    if (!inserted[0]) {
      if (params.clientMessageId) {
        const retry = await db
          .select()
          .from(messages)
          .where(
            and(
              eq(messages.senderId, params.senderId),
              eq(messages.clientMessageId, params.clientMessageId),
            ),
          )
          .limit(1);
        if (retry[0]) {
          const [hydrated] = await hydrateMessages([retry[0]]);
          return { message: hydrated!, created: false };
        }
      }
      throw new Error('No se pudo guardar el mensaje.');
    }

    if (params.conversationId) {
      const preview = buildMessagePreview(
        trimmed,
        params.attachmentType,
        Boolean(params.pollId),
      );
      await db
        .update(conversations)
        .set({
          lastMessageAt: inserted[0].createdAt,
          lastMessagePreview: preview,
          lastMessageSenderId: params.senderId,
        })
        .where(eq(conversations.id, params.conversationId));
    }

    const [hydrated] = await hydrateMessages([inserted[0]]);
    return { message: hydrated!, created: true };
  } catch (error) {
    console.error('Database createMessageIdempotent failed:', error);
    throw new Error('No se pudo enviar el mensaje.', { cause: error });
  }
}

export async function getMessageById(id: number): Promise<MessageRow | null> {
  const rows = await db
    .select()
    .from(messages)
    .where(eq(messages.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export async function deleteMessageById(id: number): Promise<boolean> {
  const deleted = await db
    .delete(messages)
    .where(eq(messages.id, id))
    .returning({ id: messages.id });
  return deleted.length > 0;
}

export async function toggleMessageReaction(params: {
  messageId: number;
  userId: number;
  emoji: string;
}): Promise<ReactionSummary[]> {
  try {
    const existing = await db
      .select({ id: messageReactions.id })
      .from(messageReactions)
      .where(
        and(
          eq(messageReactions.messageId, params.messageId),
          eq(messageReactions.userId, params.userId),
          eq(messageReactions.emoji, params.emoji),
        ),
      )
      .limit(1);

    if (existing[0]) {
      await db
        .delete(messageReactions)
        .where(eq(messageReactions.id, existing[0].id));
    } else {
      await db.insert(messageReactions).values({
        messageId: params.messageId,
        userId: params.userId,
        emoji: params.emoji,
      });
    }

    const rows = await db
      .select()
      .from(messageReactions)
      .where(eq(messageReactions.messageId, params.messageId))
      .orderBy(asc(messageReactions.id));

    const map = new Map<string, number[]>();
    for (const rx of rows) {
      const list = map.get(rx.emoji) ?? [];
      list.push(rx.userId);
      map.set(rx.emoji, list);
    }

    return Array.from(map.entries()).map(([emoji, userIds]) => ({
      emoji,
      count: userIds.length,
      userIds,
    }));
  } catch (error) {
    console.error('Database toggleMessageReaction failed:', error);
    throw new Error('No se pudo actualizar la reacción.', { cause: error });
  }
}

export async function markConversationMessagesRead(
  conversationId: number,
  readerUserId: number,
): Promise<Date | null> {
  try {
    const now = new Date();
    const updated = await db
      .update(messages)
      .set({ readAt: now })
      .where(
        and(
          eq(messages.conversationId, conversationId),
          ne(messages.senderId, readerUserId),
          isNull(messages.readAt),
        ),
      )
      .returning({ id: messages.id });

    return updated.length > 0 ? now : null;
  } catch (error) {
    console.error('Database markConversationMessagesRead failed:', error);
    throw new Error('No se pudieron marcar los mensajes como leídos.', {
      cause: error,
    });
  }
}

export async function getAllPeerUserIdsForPresence(
  userId: number,
): Promise<number[]> {
  try {
    const peers = new Set<number>();

    const convRows = await db
      .select({
        userOneId: conversations.userOneId,
        userTwoId: conversations.userTwoId,
      })
      .from(conversations)
      .where(
        or(
          eq(conversations.userOneId, userId),
          eq(conversations.userTwoId, userId),
        ),
      );
    for (const r of convRows) {
      if (r.userOneId && r.userOneId !== userId) peers.add(r.userOneId);
      if (r.userTwoId && r.userTwoId !== userId) peers.add(r.userTwoId);
    }

    const myGroups = await db
      .select({ conversationId: conversationMembers.conversationId })
      .from(conversationMembers)
      .where(eq(conversationMembers.userId, userId));
    if (myGroups.length > 0) {
      const grpPeers = await db
        .select({ userId: conversationMembers.userId })
        .from(conversationMembers)
        .where(
          inArray(
            conversationMembers.conversationId,
            myGroups.map((g) => g.conversationId),
          ),
        );
      for (const p of grpPeers) {
        if (p.userId !== userId) peers.add(p.userId);
      }
    }

    const myServers = await db
      .select({ serverId: serverMembers.serverId })
      .from(serverMembers)
      .where(eq(serverMembers.userId, userId));
    if (myServers.length > 0) {
      const srvPeers = await db
        .select({ userId: serverMembers.userId })
        .from(serverMembers)
        .where(
          inArray(
            serverMembers.serverId,
            myServers.map((s) => s.serverId),
          ),
        );
      for (const p of srvPeers) {
        if (p.userId !== userId) peers.add(p.userId);
      }
    }

    return Array.from(peers);
  } catch (error) {
    console.error('Database getAllPeerUserIdsForPresence failed:', error);
    return [];
  }
}
