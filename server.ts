import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { adminAuth } from './src/lib/firebase-admin.ts';
import {
  isEmailDeliveryConfigured,
  sendVerificationCodeEmail,
} from './src/lib/mailer.ts';
import {
  CUSTOM_EMOJI_NAME_REGEX,
  SESSION_COOKIE_NAME,
  checkRateLimit,
  clearSessionCookie,
  generateBotToken,
  generateOtpCode,
  getClientIp,
  getMaxAccountsPerEmail,
  hashPassword,
  isSafeHttpsUrl,
  isSafeMediaUrl,
  isTrustedMutationRequest,
  isValidHexColor,
  normalizeEmail,
  normalizeEmojiName,
  parseCookies,
  setSessionCookie,
  validateUsername,
  verifyPassword,
} from './src/lib/security.ts';
import type {
  GifItem,
  UserStatus,
  VoiceParticipant,
  WsClientEvent,
  WsServerEvent,
} from './src/lib/types.ts';
import {
  addMembersToGroup,
  countAccountsByEmail,
  createCustomEmoji,
  createEmailUser,
  createGroupConversation,
  createMessageIdempotent,
  createServerChannel,
  createServerWithDefaults,
  createSessionRecord,
  createVerificationCodeRecord,
  deleteCustomEmoji,
  deleteMessageById,
  deleteServerChannel,
  deleteSessionByToken,
  getAllPeerUserIdsForPresence,
  getChannelMessages,
  getChannelWithAccess,
  getConversationIfMember,
  getConversationMemberIds,
  getConversationMessages,
  getLatestVerificationCodeTime,
  getMessageById,
  getOrCreateDmConversation,
  getServerDetailForUser,
  getServerMemberIds,
  getServerMemberRole,
  getUserById,
  getUserBySessionToken,
  getUserByUsername,
  getUsersByEmail,
  indexGifCatalogItems,
  isUsernameAvailable,
  joinServerByInviteCode,
  listConversationsForUser,
  listCustomEmojis,
  listFavoriteGifs,
  listServersForUser,
  markConversationMessagesRead,
  removeMemberFromGroup,
  searchLocalGifs,
  searchRealUsers,
  serializeUser,
  toggleFavoriteGif,
  toggleMessageReaction,
  touchUserLastSeen,
  updateGroupConversation,
  updateServerInfo,
  updateUserProfile,
  updateUserStatus,
  upsertGoogleUser,
  upsertOAuthUser,
  verifyAndConsumeCode,
} from './src/db/queries.ts';
import {
  computeEffectiveChannelPermissions,
  computeEffectiveServerPermissions,
  createCustomServerBot,
  createPollRecord,
  createServerRole,
  deleteServerRole,
  findBotByToken,
  kickOrBanMember,
  reorderServerChannels,
  searchMessagesInScope,
  setChannelPermissionOverride,
  setMemberRoles,
  togglePollVote,
  updateServerBot,
  updateServerChannel,
  updateServerRole,
} from './src/db/queriesExtra.ts';
import {
  emitServerAuditLogIfEnabled,
  emitServerWelcomeIfEnabled,
  handleServerMessageForBots,
} from './src/lib/botEngine.ts';
import { importDiscordServer } from './src/lib/discordImporter.ts';
import { eq } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import { mediaFiles, type ProfileDecor, type SocialLink } from './src/db/schema.ts';
import {
  DISCORD_STATE_COOKIE,
  GH_SESSION_COOKIE,
  GH_STATE_COOKIE,
  consumeDiscordOAuthState,
  consumeGithubOAuthState,
  createDiscordOAuthState,
  createGithubOAuthState,
  deleteGithubSession,
  getDiscordRedirectUri,
  getGithubRedirectUri,
  getGithubSession,
  isAllowedOAuthOrigin,
  isDiscordOAuthConfigured,
  isGithubOAuthConfigured,
  publishProjectToGithub,
  renderOAuthCallbackHtml,
  saveGithubSession,
} from './src/lib/githubOAuth.ts';
import { fetchAndBundleVencordTheme } from './src/lib/vencordProxy.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProd = process.env['NODE_ENV'] === 'production';
const PORT = Number.parseInt(process.env['PORT'] || '3000', 10);
const UPLOADS_DIR = path.resolve(__dirname, 'uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const ALLOWED_UPLOAD_TYPES: Record<
  string,
  { ext: string; maxBytes: number; kind: 'image' | 'gif' | 'video' | 'audio' }
> = {
  'image/jpeg': { ext: 'jpg', maxBytes: 12 * 1024 * 1024, kind: 'image' },
  'image/jpg': { ext: 'jpg', maxBytes: 12 * 1024 * 1024, kind: 'image' },
  'image/png': { ext: 'png', maxBytes: 12 * 1024 * 1024, kind: 'image' },
  'image/webp': { ext: 'webp', maxBytes: 12 * 1024 * 1024, kind: 'image' },
  'image/gif': { ext: 'gif', maxBytes: 15 * 1024 * 1024, kind: 'gif' },
  'video/mp4': { ext: 'mp4', maxBytes: 30 * 1024 * 1024, kind: 'video' },
  'video/x-m4v': { ext: 'mp4', maxBytes: 30 * 1024 * 1024, kind: 'video' },
  'video/webm': { ext: 'webm', maxBytes: 30 * 1024 * 1024, kind: 'video' },
  'video/quicktime': { ext: 'mov', maxBytes: 30 * 1024 * 1024, kind: 'video' },
  'video/x-matroska': { ext: 'mkv', maxBytes: 30 * 1024 * 1024, kind: 'video' },
  'video/ogg': { ext: 'ogv', maxBytes: 30 * 1024 * 1024, kind: 'video' },
  'video/3gpp': { ext: '3gp', maxBytes: 30 * 1024 * 1024, kind: 'video' },
  'audio/mpeg': { ext: 'mp3', maxBytes: 25 * 1024 * 1024, kind: 'audio' },
  'audio/mp3': { ext: 'mp3', maxBytes: 25 * 1024 * 1024, kind: 'audio' },
  'audio/wav': { ext: 'wav', maxBytes: 25 * 1024 * 1024, kind: 'audio' },
  'audio/x-wav': { ext: 'wav', maxBytes: 25 * 1024 * 1024, kind: 'audio' },
  'audio/ogg': { ext: 'ogg', maxBytes: 25 * 1024 * 1024, kind: 'audio' },
  'audio/webm': { ext: 'weba', maxBytes: 25 * 1024 * 1024, kind: 'audio' },
  'audio/mp4': { ext: 'm4a', maxBytes: 25 * 1024 * 1024, kind: 'audio' },
  'audio/m4a': { ext: 'm4a', maxBytes: 25 * 1024 * 1024, kind: 'audio' },
  'audio/x-m4a': { ext: 'm4a', maxBytes: 25 * 1024 * 1024, kind: 'audio' },
  'audio/aac': { ext: 'aac', maxBytes: 25 * 1024 * 1024, kind: 'audio' },
  'audio/flac': { ext: 'flac', maxBytes: 25 * 1024 * 1024, kind: 'audio' },
};

const EXT_TO_UPLOAD_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.ogv': 'video/ogg',
  '.3gp': 'video/3gpp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.weba': 'audio/webm',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
};

const EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.ogv': 'video/ogg',
  '.3gp': 'video/3gpp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.weba': 'audio/webm',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
};

interface AuthenticatedUser {
  id: number;
  email: string;
  authProvider: 'email' | 'google';
  emailVerified: boolean;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  bannerUrl: string | null;
  bannerColor: string;
  bio: string | null;
  status: string;
  customStatus: string | null;
  customTypingText: string | null;
  socialLinks: SocialLink[];
  profileDecor: ProfileDecor;
  notificationSounds: boolean;
  profileCompleted: boolean;
  lastSeenAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

interface AuthRequest extends Request {
  currentUser?: AuthenticatedUser;
  authSource?: 'firebase' | 'cookie';
}

// ---------------------------------------------------------------------------
// Dual Real-Time Hub: WebSockets + Server-Sent Events (SSE)
// ---------------------------------------------------------------------------

const liveSockets = new Map<number, Set<WebSocket>>();
const liveSseClients = new Map<number, Set<Response>>();
const voiceRooms = new Map<string, Map<number, VoiceParticipant>>(); // roomKey ("channel:<id>"|"conv:<id>") -> userId -> participant

function isUserOnline(userId: number): boolean {
  const wsCount = liveSockets.get(userId)?.size ?? 0;
  const sseCount = liveSseClients.get(userId)?.size ?? 0;
  return wsCount + sseCount > 0;
}

function getOnlineUserIds(): Set<number> {
  const ids = new Set<number>();
  for (const [id, set] of liveSockets) {
    if (set.size > 0) ids.add(id);
  }
  for (const [id, set] of liveSseClients) {
    if (set.size > 0) ids.add(id);
  }
  return ids;
}

function sendWs(ws: WebSocket, event: WsServerEvent): void {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(event));
    } catch {
      // Ignore send error on closing socket.
    }
  }
}

function sendSse(res: Response, event: WsServerEvent): void {
  if (res.writableEnded || res.destroyed) return;
  try {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  } catch {
    // Ignore write error on closed stream.
  }
}

function broadcastToUser(userId: number, event: WsServerEvent): void {
  const wsSet = liveSockets.get(userId);
  if (wsSet) {
    for (const sock of wsSet) sendWs(sock, event);
  }
  const sseSet = liveSseClients.get(userId);
  if (sseSet) {
    for (const res of sseSet) sendSse(res, event);
  }
}

function broadcastToUsers(userIds: Iterable<number>, event: WsServerEvent): void {
  const seen = new Set<number>();
  for (const uid of userIds) {
    if (seen.has(uid)) continue;
    seen.add(uid);
    broadcastToUser(uid, event);
  }
}

function broadcastToAllConnected(event: WsServerEvent): void {
  broadcastToUsers(getOnlineUserIds(), event);
}

async function notifyPeersPresence(
  userId: number,
  online: boolean,
): Promise<void> {
  const lastSeenAt = (await touchUserLastSeen(userId)).toISOString();
  const peerIds = await getAllPeerUserIdsForPresence(userId);
  broadcastToUsers(peerIds, {
    type: 'presence:update',
    userId,
    online,
    lastSeenAt,
  });
}

function getVoiceParticipantsForServer(serverId: number): VoiceParticipant[] {
  const out: VoiceParticipant[] = [];
  for (const map of voiceRooms.values()) {
    for (const p of map.values()) {
      if (p.serverId === serverId) out.push(p);
    }
  }
  return out;
}

async function broadcastVoiceRoomState(
  roomKey: string,
  meta: {
    serverId: number | null;
    channelId: number | null;
    conversationId: number | null;
  },
): Promise<void> {
  const map = voiceRooms.get(roomKey);
  const participants = map ? Array.from(map.values()) : [];
  const targetIds = meta.serverId
    ? await getServerMemberIds(meta.serverId)
    : meta.conversationId
      ? await getConversationMemberIds(meta.conversationId)
      : [];
  broadcastToUsers(targetIds, {
    type: 'voice:state',
    roomKey,
    serverId: meta.serverId,
    channelId: meta.channelId,
    conversationId: meta.conversationId,
    participants,
  });
  if (participants.length === 0 && meta.conversationId) {
    broadcastToUsers(targetIds, { type: 'call:ended', roomKey });
  }
}

function removeUserFromAllVoiceRooms(userId: number): void {
  for (const [roomKey, map] of voiceRooms.entries()) {
    const existing = map.get(userId);
    if (existing) {
      map.delete(userId);
      if (map.size === 0) voiceRooms.delete(roomKey);
      void broadcastVoiceRoomState(roomKey, {
        serverId: existing.serverId,
        channelId: existing.channelId,
        conversationId: existing.conversationId,
      });
    }
  }
}

function handleVoiceRoomJoin(
  user: AuthenticatedUser,
  params: {
    roomKey: string;
    serverId: number | null;
    channelId: number | null;
    conversationId: number | null;
    camOn?: boolean;
  },
) {
  removeUserFromAllVoiceRooms(user.id);
  let map = voiceRooms.get(params.roomKey);
  if (!map) {
    map = new Map();
    voiceRooms.set(params.roomKey, map);
  }
  map.set(user.id, {
    userId: user.id,
    roomKey: params.roomKey,
    channelId: params.channelId,
    conversationId: params.conversationId,
    serverId: params.serverId,
    username: user.username || `user_${user.id}`,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    muted: false,
    deafened: false,
    camOn: Boolean(params.camOn),
    screenOn: false,
  });
  void broadcastVoiceRoomState(params.roomKey, params);
}

// ---------------------------------------------------------------------------
// GIF Search Provider Detection (KLIPY / GIPHY / Tenor)
// ---------------------------------------------------------------------------

function detectGifProvider(): 'klipy' | 'giphy' | 'tenor' | null {
  if (process.env['KLIPY_API_KEY']?.trim()) return 'klipy';
  if (process.env['GIPHY_API_KEY']?.trim()) return 'giphy';
  if (process.env['TENOR_API_KEY']?.trim()) return 'tenor';
  return null;
}

const gifSearchCache = new Map<
  string,
  {
    expiresAt: number;
    payload: {
      provider: string | null;
      configured: boolean;
      rateLimited?: boolean;
      results: GifItem[];
    };
  }
>();
const GIF_CACHE_TTL_MS = 15 * 60 * 1000;

async function searchExternalGifs(
  query: string,
  limit = 48,
  customerId?: string,
  page = 1,
): Promise<{
  provider: string | null;
  configured: boolean;
  rateLimited?: boolean;
  results: GifItem[];
}> {
  const safePage = Math.max(page, 1);
  const activeProvider = detectGifProvider();
  const normalizedKey = `${activeProvider || 'none'}:${query.trim().toLowerCase()}:${limit}:p${safePage}`;
  const cached = gifSearchCache.get(normalizedKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }

  const klipyKey = process.env['KLIPY_API_KEY']?.trim();
  const giphyKey = process.env['GIPHY_API_KEY']?.trim();
  const tenorKey = process.env['TENOR_API_KEY']?.trim();

  const saveAndReturn = (payload: {
    provider: string | null;
    configured: boolean;
    rateLimited?: boolean;
    results: GifItem[];
  }) => {
    if (payload.results.length > 0) {
      if (gifSearchCache.size > 400) {
        const oldestKey = gifSearchCache.keys().next().value;
        if (oldestKey) gifSearchCache.delete(oldestKey);
      }
      gifSearchCache.set(normalizedKey, {
        expiresAt: Date.now() + GIF_CACHE_TTL_MS,
        payload,
      });
      if (payload.provider) {
        void indexGifCatalogItems({
          provider: payload.provider,
          query,
          items: payload.results,
        });
      }
    }
    return payload;
  };

  let hitRateLimit = false;

  if (klipyKey) {
    try {
      const cust = encodeURIComponent(customerId || 'hilo_user');
      const perPage = Math.min(Math.max(limit, 8), 50);
      const endpoint = query
        ? `https://api.klipy.com/api/v1/${encodeURIComponent(klipyKey)}/gifs/search?q=${encodeURIComponent(query)}&page=${safePage}&per_page=${perPage}&customer_id=${cust}&locale=es_ES&content_filter=medium`
        : `https://api.klipy.com/api/v1/${encodeURIComponent(klipyKey)}/gifs/trending?page=${safePage}&per_page=${perPage}&customer_id=${cust}&locale=es_ES&content_filter=medium`;
      let resp = await fetch(endpoint);
      if (resp.status === 400) {
        // Retry without locale filter if region rejects locale formatting
        const fallbackEndpoint = query
          ? `https://api.klipy.com/api/v1/${encodeURIComponent(klipyKey)}/gifs/search?q=${encodeURIComponent(query)}&page=${safePage}&per_page=${perPage}&customer_id=${cust}&content_filter=medium`
          : `https://api.klipy.com/api/v1/${encodeURIComponent(klipyKey)}/gifs/trending?page=${safePage}&per_page=${perPage}&customer_id=${cust}&content_filter=medium`;
        resp = await fetch(fallbackEndpoint);
      }
      if (resp.status === 429 || resp.status === 402 || resp.status === 403) {
        hitRateLimit = true;
      } else if (resp.ok) {
        const json = (await resp.json()) as {
          data?: {
            data?: Array<{
              id?: string | number;
              title?: string;
              file?: {
                hd?: { gif?: { url?: string } };
                sm?: { gif?: { url?: string } };
                md?: { gif?: { url?: string } };
                xs?: { gif?: { url?: string } };
              };
            }>;
          };
        };
        const list = json.data?.data ?? [];
        const results: GifItem[] = list
          .map((item) => {
            const url =
              item.file?.md?.gif?.url ||
              item.file?.hd?.gif?.url ||
              item.file?.sm?.gif?.url ||
              item.file?.xs?.gif?.url ||
              '';
            const previewUrl =
              item.file?.sm?.gif?.url ||
              item.file?.xs?.gif?.url ||
              item.file?.md?.gif?.url ||
              url;
            return {
              id: String(item.id ?? url),
              url,
              previewUrl,
              title: item.title || 'GIF',
            };
          })
          .filter((g) => g.url.startsWith('https://'));
        if (results.length > 0) {
          return saveAndReturn({ provider: 'KLIPY', configured: true, results });
        }
      } else {
        console.warn(`KLIPY API responded HTTP ${resp.status} for query="${query}"`);
      }
    } catch (error) {
      console.error('KLIPY search failed:', error);
    }
  }

  if (giphyKey) {
    try {
      const endpoint = query
        ? `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(giphyKey)}&q=${encodeURIComponent(query)}&limit=${limit}&rating=pg-13`
        : `https://api.giphy.com/v1/gifs/trending?api_key=${encodeURIComponent(giphyKey)}&limit=${limit}&rating=pg-13`;
      const resp = await fetch(endpoint);
      if (resp.status === 429) {
        hitRateLimit = true;
      } else if (resp.ok) {
        const json = (await resp.json()) as {
          data?: Array<{
            id: string;
            title?: string;
            images?: {
              original?: { url?: string };
              fixed_width?: { url?: string };
              downsized_medium?: { url?: string };
            };
          }>;
        };
        const results: GifItem[] = (json.data ?? [])
          .map((item) => ({
            id: item.id,
            url:
              item.images?.downsized_medium?.url ||
              item.images?.original?.url ||
              '',
            previewUrl:
              item.images?.fixed_width?.url ||
              item.images?.downsized_medium?.url ||
              '',
            title: item.title || 'GIF',
          }))
          .filter((g) => g.url.startsWith('https://'));
        return saveAndReturn({ provider: 'GIPHY', configured: true, results });
      }
    } catch (error) {
      console.error('GIPHY search failed:', error);
    }
  }

  if (tenorKey) {
    try {
      const endpoint = query
        ? `https://tenor.googleapis.com/v2/search?key=${encodeURIComponent(tenorKey)}&q=${encodeURIComponent(query)}&limit=${limit}&media_filter=gif,tinygif`
        : `https://tenor.googleapis.com/v2/featured?key=${encodeURIComponent(tenorKey)}&limit=${limit}&media_filter=gif,tinygif`;
      const resp = await fetch(endpoint);
      if (resp.status === 429) {
        hitRateLimit = true;
      } else if (resp.ok) {
        const json = (await resp.json()) as {
          results?: Array<{
            id: string;
            content_description?: string;
            media_formats?: {
              gif?: { url?: string };
              tinygif?: { url?: string };
            };
          }>;
        };
        const results: GifItem[] = (json.results ?? [])
          .map((item) => ({
            id: item.id,
            url: item.media_formats?.gif?.url || '',
            previewUrl:
              item.media_formats?.tinygif?.url ||
              item.media_formats?.gif?.url ||
              '',
            title: item.content_description || 'GIF',
          }))
          .filter((g) => g.url.startsWith('https://'));
        return saveAndReturn({ provider: 'Tenor', configured: true, results });
      }
    } catch (error) {
      console.error('Tenor search failed:', error);
    }
  }

  return {
    provider: activeProvider ? activeProvider.toUpperCase() : null,
    configured: Boolean(activeProvider),
    rateLimited: hitRateLimit,
    results: [],
  };
}

const publicBackupCache = new Map<string, { expiresAt: number; results: GifItem[] }>();

async function searchPublicTenorBackup(query: string, limit = 36): Promise<GifItem[]> {
  const cleaned = query.trim().toLowerCase();
  if (!cleaned) return [];
  const cached = publicBackupCache.get(cleaned);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.results.slice(0, limit);
  }
  const slug = cleaned
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!slug) return [];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const resp = await fetch(`https://tenor.com/search/${encodeURIComponent(slug)}-gifs`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) return [];
    const html = await resp.text();
    const regex = /https:\/\/media\.tenor\.com\/([A-Za-z0-9_-]+AAAAM)\/([A-Za-z0-9_-]+)\.gif/g;
    const seen = new Set<string>();
    const results: GifItem[] = [];
    let match: RegExpExecArray | null;
    while ((match = regex.exec(html)) !== null) {
      const url = match[0];
      const slugPart = (match[2] || '').replace(/-/g, ' ').trim();
      if (!url || seen.has(url)) continue;
      seen.add(url);
      results.push({
        id: `tpub:${match[1]}`,
        url,
        previewUrl: url,
        title: slugPart || cleaned,
      });
      if (results.length >= limit) break;
    }
    if (results.length > 0) {
      if (publicBackupCache.size > 200) {
        const firstKey = publicBackupCache.keys().next().value;
        if (firstKey) publicBackupCache.delete(firstKey);
      }
      publicBackupCache.set(cleaned, {
        expiresAt: Date.now() + 30 * 60 * 1000,
        results,
      });
      void indexGifCatalogItems({
        provider: 'tenor-local-cache',
        query: cleaned,
        items: results,
      });
    }
    return results;
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Auth Middleware
// ---------------------------------------------------------------------------

async function resolveUserFromRequest(
  req: Request,
): Promise<{ user: AuthenticatedUser; source: 'firebase' | 'cookie' } | null> {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        const dbUser = await upsertGoogleUser({
          firebaseUid: decoded.uid,
          email: decoded.email ?? '',
          displayName: decoded.name ?? null,
          avatarUrl: decoded.picture ?? null,
        });
        return {
          user: { ...dbUser, authProvider: 'google' },
          source: 'firebase',
        };
      } catch (error) {
        console.error('Firebase token verification failed:', error);
        return null;
      }
    }
  }

  const cookies = parseCookies(req.headers.cookie);
  const sessionToken = cookies[SESSION_COOKIE_NAME];
  if (sessionToken) {
    const dbUser = await getUserBySessionToken(sessionToken);
    if (dbUser) {
      return {
        user: {
          ...dbUser,
          authProvider: dbUser.authProvider === 'google' ? 'google' : 'email',
        },
        source: 'cookie',
      };
    }
  }

  return null;
}

const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const resolved = await resolveUserFromRequest(req);
    if (!resolved) {
      res.status(401).json({ error: 'Necesitas iniciar sesión.' });
      return;
    }
    if (
      resolved.source === 'cookie' &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
      !isTrustedMutationRequest(req)
    ) {
      res.status(403).json({ error: 'Solicitud no autorizada.' });
      return;
    }
    req.currentUser = resolved.user;
    req.authSource = resolved.source;
    next();
  } catch (error) {
    console.error('Auth middleware error:', error);
    res.status(500).json({ error: 'Error al comprobar la sesión.' });
  }
};

const requireCompletedProfile = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!req.currentUser?.profileCompleted || !req.currentUser.username) {
    res
      .status(403)
      .json({ error: 'Completa tu nombre de usuario antes de continuar.' });
    return;
  }
  next();
};

// ---------------------------------------------------------------------------
// Zod Schemas
// ---------------------------------------------------------------------------

const registerSchema = z.object({
  email: z.string().email('Correo electrónico no válido.').max(200),
  password: z
    .string()
    .min(6, 'La contraseña debe tener al menos 6 caracteres.')
    .max(128),
});

const verifyCodeSchema = z.object({
  pendingUserId: z.number().int().positive(),
  code: z.string().regex(/^\d{4}$/, 'Ingresa los 4 dígitos del código.'),
});

const resendCodeSchema = z.object({
  pendingUserId: z.number().int().positive(),
  email: z.string().email().max(200),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Ingresa tu correo o usuario.').max(200),
  password: z.string().min(1, 'Ingresa tu contraseña.').max(128),
  accountId: z.number().int().positive().optional(),
});

const socialLinkSchema = z.object({
  platform: z.string().trim().min(1).max(32),
  label: z.string().trim().min(1).max(40),
  url: z.string().trim().min(8).max(300),
});

const profileDecorSchema = z
  .object({
    cardColor1: z.string().optional(),
    cardColor2: z.string().optional(),
    avatarFrame: z.string().max(32).optional(),
    cardEffect: z.string().max(32).optional(),
    stickers: z.array(z.string().max(16)).max(8).optional(),
    badges: z.array(z.string().max(32)).max(12).optional(),
    activityTitle: z.string().max(60).optional(),
    activitySubtitle: z.string().max(80).optional(),
    activityUrl: z.string().max(300).optional(),
    activityLabel: z.string().max(40).optional(),
  })
  .optional();

const profileSchema = z.object({
  username: z.string().trim().min(3).max(25),
  displayName: z.string().trim().max(40).optional().nullable(),
  avatarUrl: z.string().optional().nullable(),
  bannerUrl: z.string().optional().nullable(),
  bannerColor: z.string().optional(),
  bio: z.string().max(300).optional().nullable(),
  customStatus: z.string().max(80).optional().nullable(),
  customTypingText: z.string().max(60).optional().nullable(),
  socialLinks: z.array(socialLinkSchema).max(10).optional(),
  profileDecor: profileDecorSchema,
});

const statusSchema = z.object({
  status: z.enum(['online', 'idle', 'dnd', 'invisible']).optional(),
  customStatus: z.string().max(80).optional().nullable(),
  notificationSounds: z.boolean().optional(),
});

const sendMessageSchema = z.object({
  body: z.string().max(2000).optional().default(''),
  replyToId: z.number().int().positive().optional().nullable(),
  attachmentUrl: z.string().optional().nullable(),
  attachmentType: z.enum(['image', 'gif', 'video', 'audio']).optional().nullable(),
  attachmentName: z.string().max(120).optional().nullable(),
  clientMessageId: z.string().max(120).optional().nullable(),
});

const createPollSchema = z.object({
  question: z.string().trim().min(2, 'Escribe la pregunta.').max(200),
  options: z.array(z.string().trim().min(1).max(100)).min(2, 'Añade al menos 2 opciones.').max(10),
  allowMultiple: z.boolean().optional().default(false),
  durationHours: z.number().min(0).max(720).nullable().optional().default(24),
});

const createGroupSchema = z.object({
  name: z.string().trim().min(2, 'Ponle un nombre al grupo.').max(60),
  iconUrl: z.string().optional().nullable(),
  memberIds: z.array(z.number().int().positive()).min(1).max(40),
});

const createServerSchema = z.object({
  name: z.string().trim().min(2, 'Ponle un nombre al servidor.').max(60),
  description: z.string().max(240).optional().nullable(),
  iconUrl: z.string().optional().nullable(),
  bannerUrl: z.string().optional().nullable(),
});

const createChannelSchema = z.object({
  name: z.string().trim().min(1).max(40),
  topic: z.string().max(200).optional().nullable(),
  category: z.string().trim().min(1).max(32).default('Texto'),
  type: z.enum(['text', 'info', 'announcement', 'voice']).default('text'),
});

const emojiCreateSchema = z.object({
  name: z.string().trim().min(2).max(40),
  imageUrl: z.string().min(1),
  animated: z.boolean().optional().default(false),
});

const reactionToggleSchema = z.object({
  emoji: z.string().trim().min(1).max(64),
});

const favoriteGifSchema = z.object({
  url: z.string().min(1).max(600),
  previewUrl: z.string().max(600).optional().nullable(),
  title: z.string().max(80).optional(),
});

// ---------------------------------------------------------------------------
// Start Server
// ---------------------------------------------------------------------------

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  const NATIVE_APP_ORIGINS = new Set([
    'tauri://localhost',
    'https://tauri.localhost',
    'http://tauri.localhost',
    'capacitor://localhost',
  ]);
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin && NATIVE_APP_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Requested-With, X-File-Name',
      );
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  // Raw binary upload route MUST be mounted before express.json()
  app.post(
    '/api/uploads',
    requireAuth,
    express.raw({ type: '*/*', limit: '31mb' }),
    async (req: AuthRequest, res: Response) => {
      const ip = getClientIp(req);
      if (!checkRateLimit(`upload:${ip}`, 80, 1000 * 60 * 10)) {
        res.status(429).json({ error: 'Demasiadas subidas seguidas. Espera un poco.' });
        return;
      }

      const rawName =
        typeof req.headers['x-file-name'] === 'string'
          ? (() => {
              try {
                return decodeURIComponent(req.headers['x-file-name']).slice(0, 120);
              } catch {
                return String(req.headers['x-file-name']).slice(0, 120);
              }
            })()
          : '';
      const rawExt = path.extname(rawName).toLowerCase();

      let contentTypeHeader = String(req.headers['content-type'] || '')
        .split(';')[0]!
        .trim()
        .toLowerCase();
      if (!ALLOWED_UPLOAD_TYPES[contentTypeHeader] && EXT_TO_UPLOAD_MIME[rawExt]) {
        contentTypeHeader = EXT_TO_UPLOAD_MIME[rawExt]!;
      }

      const spec = ALLOWED_UPLOAD_TYPES[contentTypeHeader];
      if (!spec) {
        res.status(400).json({
          error:
            'Formato no permitido. Usa JPG, PNG, WebP, GIF, MP4, WebM, MOV, MKV, MP3, WAV, OGG o M4A.',
        });
        return;
      }

      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        res.status(400).json({ error: 'El archivo está vacío.' });
        return;
      }
      if (body.length > spec.maxBytes) {
        const mb = Math.round(spec.maxBytes / (1024 * 1024));
        res.status(413).json({ error: `El archivo supera el límite de ${mb} MB.` });
        return;
      }

      const filename = `${crypto.randomUUID()}.${spec.ext}`;
      const targetPath = path.resolve(UPLOADS_DIR, filename);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Nombre de archivo inválido.' });
        return;
      }

      try {
        // Persist in PostgreSQL so uploads survive container restarts/redeploys!
        await db.insert(mediaFiles).values({
          filename,
          mimeType: contentTypeHeader,
          sizeBytes: body.length,
          data: body,
          uploaderId: req.currentUser!.id,
        });
        // Warm local disk cache for fast Range streaming
        try {
          fs.writeFileSync(targetPath, body);
        } catch {
          // Ignore disk cache write errors since DB already has the file
        }
        res.status(201).json({
          url: `/api/uploads/${filename}`,
          type: spec.kind,
          animated: spec.kind === 'gif' || contentTypeHeader === 'image/webp',
          name: rawName || filename,
          size: body.length,
        });
      } catch (error) {
        console.error('Upload persist failed:', error);
        res.status(500).json({ error: 'No se pudo guardar el archivo.' });
      }
    },
  );

  // Serve uploaded files safely with HTTP Range (206 Partial Content) and PostgreSQL persistence fallback!
  app.get('/api/uploads/:filename', async (req, res) => {
    const raw = String(req.params['filename'] || '');
    if (!/^[a-zA-Z0-9._-]+$/.test(raw) || raw.includes('..')) {
      res.status(400).json({ error: 'Archivo inválido.' });
      return;
    }
    const targetPath = path.resolve(UPLOADS_DIR, raw);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(403).json({ error: 'Acceso denegado.' });
      return;
    }

    if (!fs.existsSync(targetPath)) {
      try {
        const rows = await db
          .select({
            mimeType: mediaFiles.mimeType,
            data: mediaFiles.data,
          })
          .from(mediaFiles)
          .where(eq(mediaFiles.filename, raw))
          .limit(1);
        const found = rows[0];
        if (!found) {
          res.status(404).json({ error: 'Archivo no encontrado.' });
          return;
        }
        const buf = Buffer.isBuffer(found.data) ? found.data : Buffer.from(found.data);
        try {
          fs.writeFileSync(targetPath, buf);
        } catch {
          // Fallback: serve buffer directly if disk cache fails
          const total = buf.length;
          res.setHeader('Content-Type', found.mimeType || EXT_TO_MIME[path.extname(raw).toLowerCase()] || 'application/octet-stream');
          res.setHeader('Accept-Ranges', 'bytes');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          const range = req.headers.range;
          if (range) {
            const match = /^bytes=(\d*)-(\d*)$/.exec(range);
            if (match) {
              const start = match[1] ? Number.parseInt(match[1], 10) : 0;
              const end = match[2] ? Math.min(Number.parseInt(match[2], 10), total - 1) : total - 1;
              if (!Number.isNaN(start) && !Number.isNaN(end) && start <= end && start < total) {
                res.status(206);
                res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
                res.setHeader('Content-Length', String(end - start + 1));
                res.end(buf.subarray(start, end + 1));
                return;
              }
            }
            res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
            return;
          }
          res.setHeader('Content-Length', String(total));
          res.end(buf);
          return;
        }
      } catch (err) {
        console.error('Upload DB lookup failed:', err);
        res.status(500).json({ error: 'Error al leer el archivo.' });
        return;
      }
    }

    const stat = fs.statSync(targetPath);
    const total = stat.size;
    const ext = path.extname(targetPath).toLowerCase();
    const mime = EXT_TO_MIME[ext] || 'application/octet-stream';

    res.setHeader('Content-Type', mime);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (match) {
        const start = match[1] ? Number.parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(Number.parseInt(match[2], 10), total - 1) : total - 1;
        if (!Number.isNaN(start) && !Number.isNaN(end) && start <= end && start < total) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', String(end - start + 1));
          fs.createReadStream(targetPath, { start, end }).pipe(res);
          return;
        }
      }
      res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
      return;
    }

    res.setHeader('Content-Length', String(total));
    fs.createReadStream(targetPath).pipe(res);
  });

  app.use(express.json({ limit: '1mb' }));

  // Public runtime capabilities (no secrets).
  app.get('/api/config', (_req, res) => {
    res.json({
      maxAccountsPerEmail: getMaxAccountsPerEmail(),
      emailDeliveryConfigured: isEmailDeliveryConfigured(),
      gifProvider: detectGifProvider(),
      discordBotTokenConfigured: Boolean(process.env['DISCORD_BOT_TOKEN']?.trim()),
      githubLoginConfigured: isGithubOAuthConfigured(),
      discordLoginConfigured: isDiscordOAuthConfigured(),
    });
  });

  // ---------------------------------------------------------------------------
  // GitHub OAuth 2.0 & One-Click Repository Publisher (Windows/macOS/Android/iOS)
  // ---------------------------------------------------------------------------

  const GH_COOKIE_BASE = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/',
  };
  const GH_STATE_COOKIE_BASE = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/auth/callback',
  };

  app.get('/api/github/status', (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const sid = cookies[GH_SESSION_COOKIE];
    const session = getGithubSession(sid);
    res.json({
      configured: isGithubOAuthConfigured(),
      connected: Boolean(session),
      login: session?.login ?? null,
      avatarUrl: session?.avatarUrl ?? null,
    });
  });

  app.get('/api/github/auth/url', (_req, res) => {
    const clientId = process.env['GITHUB_CLIENT_ID']?.trim();
    if (!clientId || !process.env['GITHUB_CLIENT_SECRET']?.trim()) {
      res.status(500).json({
        error: 'Configura GITHUB_CLIENT_ID y GITHUB_CLIENT_SECRET en Secretos.',
      });
      return;
    }
    const { state, nonce } = createGithubOAuthState('github_connect');
    res.cookie(GH_STATE_COOKIE, nonce, {
      ...GH_STATE_COOKIE_BASE,
      maxAge: 10 * 60 * 1000,
    });
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getGithubRedirectUri(),
      scope: 'repo workflow read:user',
      state,
    });
    res.json({ url: `https://github.com/login/oauth/authorize?${params.toString()}` });
  });

  app.get('/api/auth/oauth/github/url', (_req, res) => {
    const clientId = process.env['GITHUB_CLIENT_ID']?.trim();
    if (!clientId || !process.env['GITHUB_CLIENT_SECRET']?.trim()) {
      res.status(500).json({
        error:
          'Configura GITHUB_CLIENT_ID y GITHUB_CLIENT_SECRET en Secretos para entrar con GitHub.',
      });
      return;
    }
    const { state, nonce } = createGithubOAuthState('github_login');
    res.cookie(GH_STATE_COOKIE, nonce, {
      ...GH_STATE_COOKIE_BASE,
      maxAge: 10 * 60 * 1000,
    });
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getGithubRedirectUri(),
      scope: 'read:user user:email',
      state,
    });
    res.json({ url: `https://github.com/login/oauth/authorize?${params.toString()}` });
  });

  // Register BOTH with and without trailing slash (handles both repo publishing and Hilo login)
  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const cookies = parseCookies(req.headers.cookie);
    const stateNonce = cookies[GH_STATE_COOKIE];

    res.clearCookie(GH_STATE_COOKIE, GH_STATE_COOKIE_BASE);

    const consumed = consumeGithubOAuthState(state, stateNonce);
    if (error || !code || !consumed.ok) {
      res
        .status(400)
        .type('html')
        .send(
          renderOAuthCallbackHtml(
            false,
            error || 'Estado OAuth inválido o expirado.',
            'GitHub',
          ),
        );
      return;
    }

    try {
      const tokenResp = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          client_id: process.env['GITHUB_CLIENT_ID']?.trim() || '',
          client_secret: process.env['GITHUB_CLIENT_SECRET']?.trim() || '',
          code,
          redirect_uri: getGithubRedirectUri(),
        }),
      });
      const tokenData = (await tokenResp.json().catch(() => ({}))) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };
      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
      }

      const ghHeaders = {
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Hilo-App',
      };
      const userResp = await fetch('https://api.github.com/user', {
        headers: ghHeaders,
      });
      const userData = (await userResp.json().catch(() => ({}))) as {
        id?: number;
        login?: string;
        name?: string | null;
        email?: string | null;
        avatar_url?: string | null;
      };
      if (!userResp.ok || !userData.login) {
        throw new Error('No se pudo leer tu perfil de GitHub.');
      }

      if (consumed.purpose === 'github_login') {
        let email = userData.email?.trim() || '';
        if (!email) {
          const emailsResp = await fetch('https://api.github.com/user/emails', {
            headers: ghHeaders,
          });
          if (emailsResp.ok) {
            const emailsData = (await emailsResp.json().catch(() => [])) as Array<{
              email?: string;
              primary?: boolean;
              verified?: boolean;
            }>;
            const preferred =
              emailsData.find((item) => item.primary && item.verified && item.email) ??
              emailsData.find((item) => item.verified && item.email) ??
              emailsData.find((item) => item.email);
            if (preferred?.email) {
              email = preferred.email.trim();
            }
          }
        }
        if (!email) {
          email = `${userData.id ?? userData.login}+${userData.login}@users.noreply.github.com`;
        }

        const user = await upsertOAuthUser({
          provider: 'github',
          providerUserId: String(userData.id ?? userData.login),
          email,
          displayName: userData.name?.trim() || userData.login,
          avatarUrl: userData.avatar_url || null,
        });
        const rawToken = await createSessionRecord(user.id);
        setSessionCookie(req, res, rawToken);
        res.type('html').send(renderOAuthCallbackHtml(true, undefined, 'GitHub'));
        return;
      }

      const sessionToken = saveGithubSession({
        accessToken: tokenData.access_token,
        login: userData.login,
        avatarUrl: userData.avatar_url || null,
      });
      res.cookie(GH_SESSION_COOKIE, sessionToken, {
        ...GH_COOKIE_BASE,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      res.type('html').send(renderOAuthCallbackHtml(true, undefined, 'GitHub'));
    } catch (err) {
      console.error('GitHub OAuth callback error:', err);
      res
        .status(500)
        .type('html')
        .send(
          renderOAuthCallbackHtml(
            false,
            'No se pudo completar la conexión con GitHub.',
            'GitHub',
          ),
        );
    }
  });

  // ---------------------------------------------------------------------------
  // Discord OAuth 2.0 Sign-In / Account Creation
  // ---------------------------------------------------------------------------

  const DISCORD_STATE_COOKIE_BASE = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/auth/discord/callback',
  };

  app.get('/api/auth/oauth/discord/url', (_req, res) => {
    const clientId = process.env['DISCORD_CLIENT_ID']?.trim();
    if (!clientId || !process.env['DISCORD_CLIENT_SECRET']?.trim()) {
      res.status(500).json({
        error:
          'Configura DISCORD_CLIENT_ID y DISCORD_CLIENT_SECRET en Secretos para entrar con Discord.',
      });
      return;
    }
    const { state, nonce } = createDiscordOAuthState();
    res.cookie(DISCORD_STATE_COOKIE, nonce, {
      ...DISCORD_STATE_COOKIE_BASE,
      maxAge: 10 * 60 * 1000,
    });
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getDiscordRedirectUri(),
      response_type: 'code',
      scope: 'identify email',
      state,
    });
    res.json({ url: `https://discord.com/oauth2/authorize?${params.toString()}` });
  });

  app.get(['/auth/discord/callback', '/auth/discord/callback/'], async (req, res) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const cookies = parseCookies(req.headers.cookie);
    const stateNonce = cookies[DISCORD_STATE_COOKIE];

    res.clearCookie(DISCORD_STATE_COOKIE, DISCORD_STATE_COOKIE_BASE);

    if (error || !code || !consumeDiscordOAuthState(state, stateNonce)) {
      res
        .status(400)
        .type('html')
        .send(
          renderOAuthCallbackHtml(
            false,
            error || 'Estado OAuth de Discord inválido o expirado.',
            'Discord',
          ),
        );
      return;
    }

    try {
      const tokenResp = await fetch('https://discord.com/api/oauth2/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: new URLSearchParams({
          client_id: process.env['DISCORD_CLIENT_ID']?.trim() || '',
          client_secret: process.env['DISCORD_CLIENT_SECRET']?.trim() || '',
          grant_type: 'authorization_code',
          code,
          redirect_uri: getDiscordRedirectUri(),
        }),
      });
      const tokenData = (await tokenResp.json().catch(() => ({}))) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };
      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(
          tokenData.error_description || tokenData.error || 'Discord token exchange failed',
        );
      }

      const userResp = await fetch('https://discord.com/api/users/@me', {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          Accept: 'application/json',
        },
      });
      const userData = (await userResp.json().catch(() => ({}))) as {
        id?: string;
        username?: string;
        global_name?: string | null;
        email?: string | null;
        avatar?: string | null;
      };
      if (!userResp.ok || !userData.id) {
        throw new Error('No se pudo leer tu perfil de Discord.');
      }

      const avatarExt = userData.avatar?.startsWith('a_') ? 'gif' : 'png';
      const avatarUrl = userData.avatar
        ? `https://cdn.discordapp.com/avatars/${userData.id}/${userData.avatar}.${avatarExt}`
        : null;
      const email =
        userData.email?.trim() || `${userData.id}@users.noreply.discord.local`;

      const user = await upsertOAuthUser({
        provider: 'discord',
        providerUserId: userData.id,
        email,
        displayName: userData.global_name?.trim() || userData.username?.trim() || null,
        avatarUrl,
      });
      const rawToken = await createSessionRecord(user.id);
      setSessionCookie(req, res, rawToken);
      res.type('html').send(renderOAuthCallbackHtml(true, undefined, 'Discord'));
    } catch (err) {
      console.error('Discord OAuth callback error:', err);
      res
        .status(500)
        .type('html')
        .send(
          renderOAuthCallbackHtml(
            false,
            'No se pudo completar la conexión con Discord.',
            'Discord',
          ),
        );
    }
  });

  app.post('/api/github/logout', (req, res) => {
    if (!isAllowedOAuthOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Origen no permitido.' });
      return;
    }
    const cookies = parseCookies(req.headers.cookie);
    deleteGithubSession(cookies[GH_SESSION_COOKIE]);
    res.clearCookie(GH_SESSION_COOKIE, GH_COOKIE_BASE);
    res.json({ ok: true });
  });

  app.post('/api/github/publish', async (req, res) => {
    if (!isAllowedOAuthOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Origen no permitido.' });
      return;
    }
    const cookies = parseCookies(req.headers.cookie);
    const session = getGithubSession(cookies[GH_SESSION_COOKIE]);
    if (!session) {
      res.status(401).json({ error: 'Primero conecta tu cuenta de GitHub.' });
      return;
    }
    const repoName =
      typeof req.body?.repoName === 'string' ? req.body.repoName.trim() : 'hilo-app';
    const isPrivate = Boolean(req.body?.isPrivate);
    const rawServerUrl =
      typeof req.body?.publicServerUrl === 'string'
        ? req.body.publicServerUrl.trim().replace(/\/+$/, '')
        : '';
    const publicServerUrl =
      rawServerUrl && /^https?:\/\//i.test(rawServerUrl) ? rawServerUrl : undefined;
    try {
      const result = await publishProjectToGithub({
        accessToken: session.accessToken,
        login: session.login,
        repoName,
        isPrivate,
        publicServerUrl,
        rootDir: __dirname,
      });
      res.status(result.updated ? 200 : 201).json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo subir Hilo a GitHub.',
      });
    }
  });

  // Server-Sent Events real-time stream (guarantees live updates even if WSS is blocked by proxies!)
  app.get('/api/events', requireAuth, async (req: AuthRequest, res) => {
    const userId = req.currentUser!.id;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const wasOffline = !isUserOnline(userId);
    let set = liveSseClients.get(userId);
    if (!set) {
      set = new Set();
      liveSseClients.set(userId, set);
    }
    set.add(res);

    sendSse(res, { type: 'auth:ok', userId });
    if (wasOffline) {
      void notifyPeersPresence(userId, true);
    }

    const heartbeat = setInterval(() => {
      if (res.writableEnded || res.destroyed) return;
      res.write(': ping\n\n');
    }, 15_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      const userSet = liveSseClients.get(userId);
      if (userSet) {
        userSet.delete(res);
        if (userSet.size === 0) {
          liveSseClients.delete(userId);
        }
      }
      if (!isUserOnline(userId)) {
        removeUserFromAllVoiceRooms(userId);
        void notifyPeersPresence(userId, false);
      }
    });
  });

  // Current user.
  app.get('/api/auth/me', async (req, res) => {
    try {
      const resolved = await resolveUserFromRequest(req);
      if (!resolved) {
        res.status(200).json({ user: null });
        return;
      }
      res.json({
        user: serializeUser(resolved.user, isUserOnline(resolved.user.id)),
      });
    } catch (error) {
      console.error('/api/auth/me failed:', error);
      res.status(500).json({ error: 'No se pudo comprobar la sesión.' });
    }
  });

  app.post('/api/auth/google', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader?.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Falta el token de Google.' });
        return;
      }
      const token = authHeader.slice('Bearer '.length).trim();
      const decoded = await adminAuth.verifyIdToken(token);
      if (!decoded.email) {
        res.status(400).json({ error: 'La cuenta de Google no tiene un correo visible.' });
        return;
      }
      const user = await upsertGoogleUser({
        firebaseUid: decoded.uid,
        email: decoded.email,
        displayName: decoded.name ?? null,
        avatarUrl: decoded.picture ?? null,
      });
      res.json({ user: serializeUser(user, isUserOnline(user.id)) });
    } catch (error) {
      console.error('/api/auth/google failed:', error);
      res.status(401).json({ error: 'No se pudo verificar la cuenta de Google.' });
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`register:${ip}`, 15, 1000 * 60 * 10)) {
      res.status(429).json({ error: 'Demasiados intentos. Espera unos minutos.' });
      return;
    }

    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Datos inválidos.',
      });
      return;
    }

    try {
      const email = normalizeEmail(parsed.data.email);
      const maxPerEmail = getMaxAccountsPerEmail();
      const existingCount = await countAccountsByEmail(email);

      if (existingCount >= maxPerEmail) {
        const message =
          maxPerEmail === 1
            ? 'Ya existe una cuenta registrada con este correo. Inicia sesión.'
            : `Por pruebas se permiten hasta ${maxPerEmail} cuentas por correo y ya alcanzaste ese límite.`;
        res.status(409).json({ error: message });
        return;
      }

      const passwordHash = hashPassword(parsed.data.password);
      const createdUser = await createEmailUser({ email, passwordHash });
      const otpCode = generateOtpCode();
      await createVerificationCodeRecord(createdUser.id, email, otpCode);
      const mailResult = await sendVerificationCodeEmail(email, otpCode);

      res.status(201).json({
        pendingUserId: createdUser.id,
        email,
        expiresInSeconds: 600,
        delivered: mailResult.delivered,
        devPreviewCode: mailResult.devPreviewCode,
        accountsUsedForEmail: existingCount + 1,
        maxAccountsPerEmail: maxPerEmail,
      });
    } catch (error) {
      const isResendValidation =
        error instanceof Error && error.message.startsWith('Resend ');
      if (!isResendValidation) {
        console.error('/api/auth/register failed:', error);
      }
      res.status(isResendValidation ? 422 : 500).json({
        error: error instanceof Error ? error.message : 'No se pudo crear la cuenta.',
      });
    }
  });

  app.post('/api/auth/resend-code', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`resend:${ip}`, 15, 1000 * 60 * 10)) {
      res.status(429).json({ error: 'Demasiados reenvíos. Espera un momento.' });
      return;
    }
    const parsed = resendCodeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos inválidos para reenviar el código.' });
      return;
    }
    try {
      const user = await getUserById(parsed.data.pendingUserId);
      if (!user || user.email !== normalizeEmail(parsed.data.email)) {
        res.status(404).json({ error: 'No se encontró esta solicitud.' });
        return;
      }
      if (user.emailVerified) {
        res.status(400).json({ error: 'Este correo ya fue verificado.' });
        return;
      }
      const lastCreated = await getLatestVerificationCodeTime(user.id);
      if (lastCreated && Date.now() - lastCreated.getTime() < 20_000) {
        const waitSec = Math.ceil((20_000 - (Date.now() - lastCreated.getTime())) / 1000);
        res.status(429).json({ error: `Espera ${waitSec}s antes de pedir otro código.` });
        return;
      }
      const otpCode = generateOtpCode();
      await createVerificationCodeRecord(user.id, user.email, otpCode);
      const mailResult = await sendVerificationCodeEmail(user.email, otpCode);
      res.json({
        delivered: mailResult.delivered,
        devPreviewCode: mailResult.devPreviewCode,
        expiresInSeconds: 600,
      });
    } catch (error) {
      const resendError =
        error instanceof Error && error.message.startsWith('Resend ')
          ? error.message
          : null;
      if (!resendError) {
        console.error('/api/auth/resend-code failed:', error);
      }
      res.status(resendError ? 422 : 500).json({
        error: resendError ?? 'No se pudo reenviar el código.',
      });
    }
  });

  app.post('/api/auth/verify-code', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`verify:${ip}`, 25, 1000 * 60 * 10)) {
      res.status(429).json({ error: 'Demasiados intentos. Espera unos minutos.' });
      return;
    }
    const parsed = verifyCodeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Código inválido.' });
      return;
    }
    try {
      const outcome = await verifyAndConsumeCode(parsed.data.pendingUserId, parsed.data.code);
      if (!outcome.ok) {
        if (outcome.reason === 'expired') {
          res.status(400).json({ error: 'El código venció. Pide uno nuevo.' });
          return;
        }
        if (outcome.reason === 'too_many') {
          res.status(429).json({ error: 'Demasiados intentos fallidos. Pide un código nuevo.' });
          return;
        }
        if (outcome.reason === 'invalid') {
          const left = outcome.attemptsLeft ?? 0;
          res.status(400).json({
            error:
              left > 0
                ? `Código incorrecto. Te quedan ${left} ${left === 1 ? 'intento' : 'intentos'}.`
                : 'Código incorrecto.',
          });
          return;
        }
        res.status(400).json({ error: 'No hay un código activo. Pide uno nuevo.' });
        return;
      }
      const rawToken = await createSessionRecord(outcome.user.id);
      setSessionCookie(req, res, rawToken);
      res.json({ user: serializeUser(outcome.user, isUserOnline(outcome.user.id)) });
    } catch (error) {
      console.error('/api/auth/verify-code failed:', error);
      res.status(500).json({ error: 'No se pudo verificar el código.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`login:${ip}`, 25, 1000 * 60 * 10)) {
      res.status(429).json({ error: 'Demasiados intentos. Espera unos minutos.' });
      return;
    }
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Credenciales inválidas.' });
      return;
    }
    try {
      const { identifier, password, accountId } = parsed.data;
      const isEmail = identifier.includes('@') && !identifier.startsWith('@');
      let candidates: Awaited<ReturnType<typeof getUsersByEmail>> = [];
      if (isEmail) {
        candidates = (await getUsersByEmail(identifier)).filter(
          (u) => u.authProvider === 'email' && Boolean(u.passwordHash),
        );
      } else {
        const found = await getUserByUsername(identifier);
        if (found && found.authProvider === 'email' && found.passwordHash) {
          candidates = [found];
        }
      }
      if (candidates.length === 0) {
        res.status(401).json({
          error: isEmail
            ? 'No encontramos una cuenta con correo y contraseña para ese correo.'
            : 'No encontramos ese usuario.',
        });
        return;
      }
      if (accountId) candidates = candidates.filter((c) => c.id === accountId);
      const matched = candidates.filter(
        (c) => c.passwordHash && verifyPassword(password, c.passwordHash),
      );
      if (matched.length === 0) {
        res.status(401).json({ error: 'Correo, usuario o contraseña incorrectos.' });
        return;
      }
      if (matched.length > 1) {
        res.json({
          requiresAccountSelection: true,
          accounts: matched.map((u) => ({
            id: u.id,
            username: u.username,
            displayName: u.displayName,
            avatarUrl: u.avatarUrl,
            emailVerified: u.emailVerified,
            createdAt: u.createdAt.toISOString(),
          })),
        });
        return;
      }
      const user = matched[0]!;
      if (!user.emailVerified) {
        const otpCode = generateOtpCode();
        await createVerificationCodeRecord(user.id, user.email, otpCode);
        const mailResult = await sendVerificationCodeEmail(user.email, otpCode);
        res.json({
          requiresVerification: true,
          pendingUserId: user.id,
          email: user.email,
          delivered: mailResult.delivered,
          devPreviewCode: mailResult.devPreviewCode,
        });
        return;
      }
      const rawToken = await createSessionRecord(user.id);
      setSessionCookie(req, res, rawToken);
      res.json({ user: serializeUser(user, isUserOnline(user.id)) });
    } catch (error) {
      const resendError =
        error instanceof Error && error.message.startsWith('Resend ')
          ? error.message
          : null;
      if (!resendError) {
        console.error('/api/auth/login failed:', error);
      }
      res.status(resendError ? 422 : 500).json({
        error: resendError ?? 'No se pudo iniciar sesión.',
      });
    }
  });

  app.post('/api/auth/logout', async (req, res) => {
    try {
      const cookies = parseCookies(req.headers.cookie);
      const token = cookies[SESSION_COOKIE_NAME];
      if (token) await deleteSessionByToken(token);
      clearSessionCookie(req, res);
      res.json({ ok: true });
    } catch (error) {
      console.error('/api/auth/logout failed:', error);
      res.status(500).json({ error: 'Error al cerrar sesión.' });
    }
  });

  // Profile
  app.get('/api/users/check-username', requireAuth, async (req: AuthRequest, res) => {
    try {
      const raw = typeof req.query['username'] === 'string' ? req.query['username'] : '';
      const validation = validateUsername(raw);
      if (!validation.valid) {
        res.json({ available: false, normalized: validation.normalized, reason: validation.reason });
        return;
      }
      const available = await isUsernameAvailable(validation.normalized, req.currentUser!.id);
      res.json({
        available,
        normalized: validation.normalized,
        reason: available ? undefined : 'Ese nombre de usuario ya está en uso.',
      });
    } catch {
      res.status(500).json({ error: 'No se pudo comprobar el usuario.' });
    }
  });

  app.put('/api/users/profile', requireAuth, async (req: AuthRequest, res) => {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });
      return;
    }
    try {
      const validation = validateUsername(parsed.data.username);
      if (!validation.valid) {
        res.status(400).json({ error: validation.reason || 'Usuario no válido.' });
        return;
      }
      if (!isSafeMediaUrl(parsed.data.avatarUrl)) {
        res.status(400).json({ error: 'Foto de perfil no válida.' });
        return;
      }
      if (!isSafeMediaUrl(parsed.data.bannerUrl)) {
        res.status(400).json({ error: 'Banner no válido.' });
        return;
      }
      if (parsed.data.bannerColor && !isValidHexColor(parsed.data.bannerColor)) {
        res.status(400).json({ error: 'Color de banner inválido.' });
        return;
      }
      const available = await isUsernameAvailable(validation.normalized, req.currentUser!.id);
      if (!available) {
        res.status(409).json({ error: 'Ese nombre de usuario ya está en uso.' });
        return;
      }
      const safeLinks: SocialLink[] = (parsed.data.socialLinks ?? [])
        .filter((l) => isSafeHttpsUrl(l.url))
        .map((l) => ({
          platform: l.platform.slice(0, 32),
          label: l.label.slice(0, 40),
          url: l.url.trim().slice(0, 300),
        }));

      const rawDecor = parsed.data.profileDecor;
      const safeDecor: ProfileDecor | undefined = rawDecor
        ? {
            cardColor1: isValidHexColor(rawDecor.cardColor1) ? rawDecor.cardColor1 : undefined,
            cardColor2: isValidHexColor(rawDecor.cardColor2) ? rawDecor.cardColor2 : undefined,
            avatarFrame: rawDecor.avatarFrame?.slice(0, 32),
            cardEffect: rawDecor.cardEffect?.slice(0, 32),
            stickers: rawDecor.stickers?.slice(0, 8),
            badges: rawDecor.badges?.slice(0, 12),
            activityTitle: rawDecor.activityTitle?.trim().slice(0, 60) || undefined,
            activitySubtitle: rawDecor.activitySubtitle?.trim().slice(0, 80) || undefined,
            activityUrl: isSafeHttpsUrl(rawDecor.activityUrl) ? rawDecor.activityUrl?.trim() : undefined,
            activityLabel: rawDecor.activityLabel?.trim().slice(0, 40) || undefined,
          }
        : undefined;

      const updated = await updateUserProfile(req.currentUser!.id, {
        username: validation.normalized,
        displayName: parsed.data.displayName ?? null,
        avatarUrl: parsed.data.avatarUrl,
        bannerUrl: parsed.data.bannerUrl,
        bannerColor: parsed.data.bannerColor,
        bio: parsed.data.bio,
        customStatus: parsed.data.customStatus,
        customTypingText: parsed.data.customTypingText,
        socialLinks: parsed.data.socialLinks !== undefined ? safeLinks : undefined,
        profileDecor: safeDecor,
      });
      res.json({ user: serializeUser(updated, isUserOnline(updated.id)) });
    } catch (error) {
      console.error('/api/users/profile failed:', error);
      res.status(500).json({ error: 'No se pudo guardar el perfil.' });
    }
  });

  app.put('/api/users/status', requireAuth, async (req: AuthRequest, res) => {
    const parsed = statusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Estado inválido.' });
      return;
    }
    try {
      const updated = await updateUserStatus(req.currentUser!.id, {
        status: parsed.data.status,
        customStatus: parsed.data.customStatus,
        notificationSounds: parsed.data.notificationSounds,
      });
      const serialized = serializeUser(updated, isUserOnline(updated.id));
      const peerIds = await getAllPeerUserIdsForPresence(updated.id);
      broadcastToUsers(peerIds, {
        type: 'presence:update',
        userId: updated.id,
        online: serialized.status === 'invisible' ? false : isUserOnline(updated.id),
        status: serialized.status as UserStatus,
        customStatus: serialized.customStatus,
        lastSeenAt: serialized.lastSeenAt,
      });
      res.json({ user: serialized });
    } catch {
      res.status(500).json({ error: 'No se pudo actualizar tu estado.' });
    }
  });

  app.get('/api/users/search', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    try {
      const q = typeof req.query['q'] === 'string' ? req.query['q'] : '';
      const usersList = await searchRealUsers(q, req.currentUser!.id, getOnlineUserIds());
      res.json({ users: usersList });
    } catch {
      res.status(500).json({ error: 'No se pudo buscar amigos.' });
    }
  });

  // Custom Emojis (static + animated, collision-safe :creator_name:)
  app.get('/api/emojis', requireAuth, async (_req, res) => {
    try {
      const emojis = await listCustomEmojis();
      res.json({ emojis });
    } catch {
      res.status(500).json({ error: 'No se pudieron cargar los emojis.' });
    }
  });

  app.post('/api/emojis', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const parsed = emojiCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Nombre o imagen de emoji inválidos.' });
      return;
    }
    const cleanName = normalizeEmojiName(parsed.data.name);
    if (!CUSTOM_EMOJI_NAME_REGEX.test(cleanName)) {
      res.status(400).json({ error: 'El nombre debe tener 2–32 letras, números o guion bajo.' });
      return;
    }
    if (!isSafeMediaUrl(parsed.data.imageUrl)) {
      res.status(400).json({ error: 'Imagen de emoji no válida.' });
      return;
    }
    try {
      const created = await createCustomEmoji({
        creatorId: req.currentUser!.id,
        name: cleanName,
        imageUrl: parsed.data.imageUrl,
        animated: Boolean(parsed.data.animated),
      });
      broadcastToAllConnected({ type: 'emoji:created', emoji: created });
      res.status(201).json({ emoji: created });
    } catch (error) {
      res.status(409).json({
        error: error instanceof Error ? error.message : 'No se pudo crear el emoji.',
      });
    }
  });

  app.delete('/api/emojis/:id', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const id = Number.parseInt(String(req.params['id']), 10);
    if (Number.isNaN(id) || id <= 0) {
      res.status(400).json({ error: 'Emoji inválido.' });
      return;
    }
    try {
      const ok = await deleteCustomEmoji(id, req.currentUser!.id);
      if (!ok) {
        res.status(404).json({ error: 'No puedes borrar este emoji.' });
        return;
      }
      broadcastToAllConnected({ type: 'emoji:deleted', emojiId: id });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'No se pudo borrar el emoji.' });
    }
  });

  // GIF Search & Favorites
  app.get('/api/gifs', requireAuth, async (req: AuthRequest, res) => {
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim().slice(0, 80) : '';
    const modeRaw = typeof req.query['mode'] === 'string' ? req.query['mode'] : 'auto';
    const mode = modeRaw === 'local' || modeRaw === 'klipy' ? modeRaw : 'auto';
    const simulateLimit = req.query['simulateLimit'] === '1';
    const pageRaw = typeof req.query['page'] === 'string' ? Number.parseInt(req.query['page'], 10) : 1;
    const page = Number.isFinite(pageRaw) && pageRaw >= 1 && pageRaw <= 25 ? pageRaw : 1;
    const pageSize = 48;
    const offset = (page - 1) * pageSize;

    if (mode === 'local') {
      const raw = await searchLocalGifs({
        userId: req.currentUser!.id,
        query: q,
        limit: pageSize + 1,
        offset,
      });
      const hasMore = raw.length > pageSize;
      res.json({
        provider: 'Local',
        source: 'local',
        fallbackUsed: false,
        configured: true,
        hasMore,
        results: hasMore ? raw.slice(0, pageSize) : raw,
      });
      return;
    }

    const external = simulateLimit
      ? {
          provider: detectGifProvider()?.toUpperCase() || 'KLIPY',
          configured: true,
          rateLimited: true,
          results: [] as GifItem[],
        }
      : await searchExternalGifs(q, pageSize, `u_${req.currentUser!.id}`, page);

    if (external.results.length > 0) {
      let combinedResults = external.results;
      if (mode === 'auto' && page === 1 && external.results.length < 12) {
        const extraLocal = await searchLocalGifs({
          userId: req.currentUser!.id,
          query: q,
          limit: pageSize,
          offset: 0,
        });
        const seen = new Set(external.results.map((r) => r.url));
        const padded = extraLocal
          .filter((item) => !seen.has(item.url))
          .map(({ id, url, previewUrl, title }) => ({ id, url, previewUrl, title }));
        combinedResults = [...external.results, ...padded].slice(0, pageSize);
      }
      res.json({
        provider: external.provider,
        source: 'external',
        fallbackUsed: false,
        configured: true,
        hasMore: external.results.length >= 24,
        results: combinedResults,
      });
      return;
    }

    if (mode === 'klipy') {
      res.json({
        provider: external.provider,
        source: 'external',
        fallbackUsed: false,
        rateLimited: Boolean(external.rateLimited),
        configured: external.configured,
        hasMore: false,
        results: [],
      });
      return;
    }

    // Automatic transparent failover to local catalog (+ zero-key web expansion when needed)
    const rawLocal = await searchLocalGifs({
      userId: req.currentUser!.id,
      query: q,
      limit: pageSize + 1,
      offset,
    });
    let hasMore = rawLocal.length > pageSize;
    let localFallback: Array<{ id: string; url: string; previewUrl: string; title: string }> =
      hasMore ? rawLocal.slice(0, pageSize) : rawLocal;

    if (!simulateLimit && page === 1 && q && localFallback.length < 12) {
      const webExtra = await searchPublicTenorBackup(q, 36);
      if (webExtra.length > 0) {
        const seen = new Set(localFallback.map((x) => x.url));
        const fresh = webExtra.filter((x) => !seen.has(x.url));
        localFallback = [...localFallback, ...fresh].slice(0, pageSize);
      }
    }

    res.json({
      provider: 'Local',
      source: 'local',
      fallbackUsed: true,
      fallbackReason: simulateLimit
        ? 'simulated'
        : external.rateLimited
          ? 'rate_limit'
          : external.configured
            ? 'unavailable'
            : 'unconfigured',
      configured: true,
      hasMore,
      results: localFallback,
    });
  });

  app.get('/api/gifs/local', requireAuth, async (req: AuthRequest, res) => {
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim().slice(0, 80) : '';
    try {
      const results = await searchLocalGifs({
        userId: req.currentUser!.id,
        query: q,
        limit: 40,
      });
      res.json({ results });
    } catch {
      res.status(500).json({ error: 'No se pudo buscar en tus GIFs locales.' });
    }
  });

  app.get('/api/gifs/favorites', requireAuth, async (req: AuthRequest, res) => {
    try {
      const favorites = await listFavoriteGifs(req.currentUser!.id);
      res.json({ favorites });
    } catch {
      res.status(500).json({ error: 'No se pudieron cargar favoritos.' });
    }
  });

  app.post('/api/gifs/favorites', requireAuth, async (req: AuthRequest, res) => {
    const parsed = favoriteGifSchema.safeParse(req.body);
    if (!parsed.success || !isSafeMediaUrl(parsed.data.url)) {
      res.status(400).json({ error: 'GIF inválido.' });
      return;
    }
    try {
      const result = await toggleFavoriteGif({
        userId: req.currentUser!.id,
        url: parsed.data.url,
        previewUrl: isSafeMediaUrl(parsed.data.previewUrl) ? parsed.data.previewUrl : parsed.data.url,
        title: parsed.data.title,
      });
      res.json(result);
    } catch {
      res.status(500).json({ error: 'No se pudo guardar en favoritos.' });
    }
  });

  // Conversations (DMs & WhatsApp-style Group Chats)
  app.get('/api/conversations', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    try {
      const list = await listConversationsForUser(req.currentUser!.id, getOnlineUserIds());
      res.json({ conversations: list });
    } catch {
      res.status(500).json({ error: 'No se pudieron cargar los chats.' });
    }
  });

  app.post('/api/conversations', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const peerUserId = Number(req.body?.peerUserId);
    if (!Number.isInteger(peerUserId) || peerUserId <= 0 || peerUserId === req.currentUser!.id) {
      res.status(400).json({ error: 'Usuario inválido.' });
      return;
    }
    try {
      const peer = await getUserById(peerUserId);
      if (!peer || !peer.profileCompleted || !peer.username) {
        res.status(404).json({ error: 'Ese usuario no existe o no ha completado su perfil.' });
        return;
      }
      const conv = await getOrCreateDmConversation(req.currentUser!.id, peerUserId);
      const list = await listConversationsForUser(req.currentUser!.id, getOnlineUserIds());
      const summary = list.find((item) => item.id === conv.id);
      broadcastToUser(peerUserId, { type: 'conversation:updated', conversationId: conv.id });
      res.json({ conversation: summary });
    } catch {
      res.status(500).json({ error: 'No se pudo iniciar el chat.' });
    }
  });

  app.post('/api/groups', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const parsed = createGroupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos de grupo inválidos.' });
      return;
    }
    if (!isSafeMediaUrl(parsed.data.iconUrl)) {
      res.status(400).json({ error: 'Icono de grupo inválido.' });
      return;
    }
    try {
      const { conversation, memberIds } = await createGroupConversation({
        ownerId: req.currentUser!.id,
        name: parsed.data.name,
        iconUrl: parsed.data.iconUrl,
        memberIds: parsed.data.memberIds,
      });
      broadcastToUsers(memberIds, { type: 'conversation:updated', conversationId: conversation.id });
      const list = await listConversationsForUser(req.currentUser!.id, getOnlineUserIds());
      const summary = list.find((item) => item.id === conversation.id);
      res.status(201).json({ conversation: summary });
    } catch {
      res.status(500).json({ error: 'No se pudo crear el grupo.' });
    }
  });

  app.put('/api/groups/:id', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const convId = Number.parseInt(String(req.params['id']), 10);
    if (Number.isNaN(convId) || convId <= 0) {
      res.status(400).json({ error: 'Grupo inválido.' });
      return;
    }
    const member = await getConversationIfMember(convId, req.currentUser!.id);
    if (!member || !member.isGroup) {
      res.status(404).json({ error: 'Grupo no encontrado.' });
      return;
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : undefined;
    const iconUrl = req.body?.iconUrl !== undefined ? (req.body.iconUrl as string | null) : undefined;
    if (iconUrl !== undefined && !isSafeMediaUrl(iconUrl)) {
      res.status(400).json({ error: 'Icono inválido.' });
      return;
    }
    await updateGroupConversation({ conversationId: convId, name, iconUrl });
    const memberIds = await getConversationMemberIds(convId);
    broadcastToUsers(memberIds, { type: 'conversation:updated', conversationId: convId });
    const list = await listConversationsForUser(req.currentUser!.id, getOnlineUserIds());
    res.json({ conversation: list.find((item) => item.id === convId) });
  });

  app.post('/api/groups/:id/members', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const convId = Number.parseInt(String(req.params['id']), 10);
    const userIds = Array.isArray(req.body?.userIds)
      ? req.body.userIds.filter((n: unknown) => typeof n === 'number' && Number.isInteger(n) && n > 0)
      : [];
    if (Number.isNaN(convId) || convId <= 0 || userIds.length === 0) {
      res.status(400).json({ error: 'Selecciona al menos un usuario.' });
      return;
    }
    const member = await getConversationIfMember(convId, req.currentUser!.id);
    if (!member || !member.isGroup) {
      res.status(404).json({ error: 'Grupo no encontrado.' });
      return;
    }
    await addMembersToGroup(convId, userIds);
    const allMemberIds = await getConversationMemberIds(convId);
    broadcastToUsers(allMemberIds, { type: 'conversation:updated', conversationId: convId });
    const list = await listConversationsForUser(req.currentUser!.id, getOnlineUserIds());
    res.json({ conversation: list.find((item) => item.id === convId) });
  });

  app.delete('/api/groups/:id/members/me', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const convId = Number.parseInt(String(req.params['id']), 10);
    if (Number.isNaN(convId) || convId <= 0) {
      res.status(400).json({ error: 'Grupo inválido.' });
      return;
    }
    const member = await getConversationIfMember(convId, req.currentUser!.id);
    if (!member || !member.isGroup) {
      res.status(404).json({ error: 'Grupo no encontrado.' });
      return;
    }
    await removeMemberFromGroup(convId, req.currentUser!.id);
    const remaining = await getConversationMemberIds(convId);
    broadcastToUsers(remaining, { type: 'conversation:updated', conversationId: convId });
    res.json({ ok: true });
  });

  // Conversation Messages
  app.get('/api/conversations/:id/messages', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const convId = Number.parseInt(String(req.params['id']), 10);
    if (Number.isNaN(convId) || convId <= 0) {
      res.status(400).json({ error: 'Conversación inválida.' });
      return;
    }
    const beforeIdRaw = typeof req.query['beforeId'] === 'string' ? Number.parseInt(req.query['beforeId'], 10) : undefined;
    const beforeId = beforeIdRaw && !Number.isNaN(beforeIdRaw) && beforeIdRaw > 0 ? beforeIdRaw : undefined;
    try {
      const member = await getConversationIfMember(convId, req.currentUser!.id);
      if (!member) {
        res.status(404).json({ error: 'Conversación no encontrada.' });
        return;
      }
      res.json(await getConversationMessages(convId, 60, beforeId));
    } catch {
      res.status(500).json({ error: 'No se pudieron cargar los mensajes.' });
    }
  });

  app.post('/api/conversations/:id/messages', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const convId = Number.parseInt(String(req.params['id']), 10);
    if (Number.isNaN(convId) || convId <= 0) {
      res.status(400).json({ error: 'Conversación inválida.' });
      return;
    }
    const parsed = sendMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Mensaje inválido.' });
      return;
    }
    if (!parsed.data.body.trim() && !parsed.data.attachmentUrl) {
      res.status(400).json({ error: 'Escribe un mensaje o adjunta un archivo.' });
      return;
    }
    if (!isSafeMediaUrl(parsed.data.attachmentUrl)) {
      res.status(400).json({ error: 'Archivo adjunto no válido.' });
      return;
    }
    try {
      const member = await getConversationIfMember(convId, req.currentUser!.id);
      if (!member) {
        res.status(404).json({ error: 'Conversación no encontrada.' });
        return;
      }
      const { message, created } = await createMessageIdempotent({
        conversationId: convId,
        senderId: req.currentUser!.id,
        body: parsed.data.body,
        replyToId: parsed.data.replyToId ?? null,
        attachmentUrl: parsed.data.attachmentUrl ?? null,
        attachmentType: parsed.data.attachmentType ?? null,
        attachmentName: parsed.data.attachmentName ?? null,
        clientMessageId: parsed.data.clientMessageId ?? null,
      });
      if (created) {
        const memberIds = await getConversationMemberIds(convId);
        broadcastToUsers(memberIds, {
          type: 'message:created',
          conversationId: convId,
          channelId: null,
          message,
        });
      }
      res.status(created ? 201 : 200).json({ message });
    } catch {
      res.status(500).json({ error: 'No se pudo enviar el mensaje.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Vencord / BetterDiscord Theme Proxy (SSRF-safe HTTPS CSS loader)
  // ---------------------------------------------------------------------------
  app.get('/api/themes/fetch', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`themes:${ip}`, 40, 60_000)) {
      res.status(429).json({ error: 'Demasiadas solicitudes de temas. Espera un minuto.' });
      return;
    }
    const rawUrl = typeof req.query['url'] === 'string' ? req.query['url'].trim() : '';
    if (!rawUrl || rawUrl.length > 600) {
      res.status(400).json({ error: 'Proporciona una URL HTTPS válida.' });
      return;
    }
    try {
      const bundled = await fetchAndBundleVencordTheme(rawUrl);
      res.json(bundled);
    } catch (error) {
      res.status(400).json({
        error:
          error instanceof Error
            ? error.message
            : 'No se pudo descargar el tema CSS.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // Send Idea / Suggestion directly to creator @mellamowey's DMs
  // ---------------------------------------------------------------------------
  const sendIdeaSchema = z.object({
    category: z.enum(['feature', 'bug', 'design', 'other']).default('feature'),
    title: z.string().trim().min(3, 'El título debe tener al menos 3 caracteres.').max(100),
    body: z.string().trim().min(5, 'Describe un poco más tu idea.').max(1500),
  });

  const IDEA_CATEGORY_LABELS: Record<'feature' | 'bug' | 'design' | 'other', string> = {
    feature: 'Función',
    bug: 'Error',
    design: 'Diseño / Tema',
    other: 'Otro',
  };

  app.post('/api/feedback/idea', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const userId = req.currentUser!.id;
    if (!checkRateLimit(`idea:${userId}`, 10, 10 * 60_000)) {
      res.status(429).json({ error: 'Has enviado varias ideas seguidas. Espera unos minutos.' });
      return;
    }
    const parsed = sendIdeaSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Idea inválida.' });
      return;
    }
    try {
      const creator = await getUserByUsername('mellamowey');
      if (!creator) {
        res.status(404).json({ error: 'No se encontró la cuenta del creador (@mellamowey).' });
        return;
      }
      const conv = await getOrCreateDmConversation(userId, creator.id);
      const label = IDEA_CATEGORY_LABELS[parsed.data.category];
      const formattedBody = `💡 **Nueva idea para Hilo** · \`${label}\`\n**${parsed.data.title}**\n\n${parsed.data.body}`;
      const { message, created } = await createMessageIdempotent({
        conversationId: conv.id,
        senderId: userId,
        body: formattedBody,
      });
      if (created) {
        const memberIds = await getConversationMemberIds(conv.id);
        broadcastToUsers(memberIds, {
          type: 'message:created',
          conversationId: conv.id,
          channelId: null,
          message,
        });
        broadcastToUsers(memberIds, {
          type: 'conversation:updated',
          conversationId: conv.id,
        });
      }
      res.status(201).json({
        ok: true,
        conversationId: conv.id,
        message,
      });
    } catch (error) {
      console.error('/api/feedback/idea failed:', error);
      res.status(500).json({ error: 'No se pudo enviar la idea al creador.' });
    }
  });

  app.post('/api/conversations/:id/read', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const convId = Number.parseInt(String(req.params['id']), 10);
    if (Number.isNaN(convId) || convId <= 0) {
      res.status(400).json({ error: 'Conversación inválida.' });
      return;
    }
    try {
      const member = await getConversationIfMember(convId, req.currentUser!.id);
      if (!member) {
        res.status(404).json({ error: 'Conversación no encontrada.' });
        return;
      }
      const readAt = await markConversationMessagesRead(convId, req.currentUser!.id);
      if (readAt) {
        const memberIds = await getConversationMemberIds(convId);
        broadcastToUsers(
          memberIds.filter((id) => id !== req.currentUser!.id),
          {
            type: 'messages:read',
            conversationId: convId,
            readerId: req.currentUser!.id,
            readAt: readAt.toISOString(),
          },
        );
      }
      res.json({ ok: true, readAt: readAt ? readAt.toISOString() : null });
    } catch {
      res.status(500).json({ error: 'Error al marcar como leído.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Discord-style Servers & Channels
  // ---------------------------------------------------------------------------

  app.get('/api/servers', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    try {
      const list = await listServersForUser(req.currentUser!.id);
      res.json({ servers: list });
    } catch {
      res.status(500).json({ error: 'No se pudieron cargar los servidores.' });
    }
  });

  app.post('/api/servers', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const parsed = createServerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });
      return;
    }
    if (!isSafeMediaUrl(parsed.data.iconUrl) || !isSafeMediaUrl(parsed.data.bannerUrl)) {
      res.status(400).json({ error: 'Imagen no válida.' });
      return;
    }
    try {
      const server = await createServerWithDefaults({
        ownerId: req.currentUser!.id,
        name: parsed.data.name,
        description: parsed.data.description,
        iconUrl: parsed.data.iconUrl,
        bannerUrl: parsed.data.bannerUrl,
      });
      res.status(201).json({ server });
    } catch {
      res.status(500).json({ error: 'No se pudo crear el servidor.' });
    }
  });

  app.post('/api/servers/join', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const inviteCode = typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim() : '';
    if (!inviteCode) {
      res.status(400).json({ error: 'Ingresa un código de invitación.' });
      return;
    }
    try {
      const joined = await joinServerByInviteCode(inviteCode, req.currentUser!.id);
      if (!joined) {
        res.status(404).json({ error: 'Código de invitación inválido o vencido.' });
        return;
      }
      const memberIds = await getServerMemberIds(joined.serverId);
      broadcastToUsers(memberIds, { type: 'server:updated', serverId: joined.serverId });
      const detail = await getServerDetailForUser(joined.serverId, req.currentUser!.id, getOnlineUserIds());
      if (detail) {
        const fallbackChannel =
          detail.channels.find((c) => c.type === 'text')?.id ??
          detail.channels.find((c) => c.type !== 'voice')?.id ??
          null;
        void emitServerWelcomeIfEnabled({
          serverId: joined.serverId,
          serverName: detail.name,
          userId: req.currentUser!.id,
          username: req.currentUser!.username || `user_${req.currentUser!.id}`,
          fallbackChannelId: fallbackChannel,
          memberIds,
          broadcast: broadcastToUsers,
        });
      }
      res.json({
        server: detail,
        voiceParticipants: getVoiceParticipantsForServer(joined.serverId),
      });
    } catch {
      res.status(500).json({ error: 'No se pudo unir al servidor.' });
    }
  });

  app.get('/api/servers/:id', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const serverId = Number.parseInt(String(req.params['id']), 10);
    if (Number.isNaN(serverId) || serverId <= 0) {
      res.status(400).json({ error: 'Servidor inválido.' });
      return;
    }
    try {
      const detail = await getServerDetailForUser(serverId, req.currentUser!.id, getOnlineUserIds());
      if (!detail) {
        res.status(404).json({ error: 'Servidor no encontrado.' });
        return;
      }
      res.json({
        server: detail,
        voiceParticipants: getVoiceParticipantsForServer(serverId),
      });
    } catch {
      res.status(500).json({ error: 'No se pudo cargar el servidor.' });
    }
  });

  app.put('/api/servers/:id', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const serverId = Number.parseInt(String(req.params['id']), 10);
    if (Number.isNaN(serverId) || serverId <= 0) {
      res.status(400).json({ error: 'Servidor inválido.' });
      return;
    }
    const role = await getServerMemberRole(serverId, req.currentUser!.id);
    if (role !== 'owner' && role !== 'admin') {
      res.status(403).json({ error: 'Solo el propietario o admins pueden editar el servidor.' });
      return;
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : undefined;
    const description = req.body?.description !== undefined ? (req.body.description as string | null) : undefined;
    const iconUrl = req.body?.iconUrl !== undefined ? (req.body.iconUrl as string | null) : undefined;
    const bannerUrl = req.body?.bannerUrl !== undefined ? (req.body.bannerUrl as string | null) : undefined;
    if ((iconUrl !== undefined && !isSafeMediaUrl(iconUrl)) || (bannerUrl !== undefined && !isSafeMediaUrl(bannerUrl))) {
      res.status(400).json({ error: 'Imagen no válida.' });
      return;
    }
    await updateServerInfo(serverId, { name, description, iconUrl, bannerUrl });
    const memberIds = await getServerMemberIds(serverId);
    broadcastToUsers(memberIds, { type: 'server:updated', serverId });
    const detail = await getServerDetailForUser(serverId, req.currentUser!.id, getOnlineUserIds());
    res.json({ server: detail });
  });

  app.post('/api/servers/:id/channels', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const serverId = Number.parseInt(String(req.params['id']), 10);
    if (Number.isNaN(serverId) || serverId <= 0) {
      res.status(400).json({ error: 'Servidor inválido.' });
      return;
    }
    const perms = await computeEffectiveServerPermissions(serverId, req.currentUser!.id);
    if (!perms['manage_channels'] && !perms['administrator']) {
      res.status(403).json({ error: 'Necesitas el permiso Gestionar canales.' });
      return;
    }
    const parsed = createChannelSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos del canal inválidos.' });
      return;
    }
    const ch = await createServerChannel({ serverId, ...parsed.data });
    const memberIds = await getServerMemberIds(serverId);
    broadcastToUsers(memberIds, { type: 'server:updated', serverId });
    void emitServerAuditLogIfEnabled({
      serverId,
      actorId: req.currentUser!.id,
      body: `Canal creado: **#${ch.name}** por **@${req.currentUser!.username || req.currentUser!.id}**`,
      memberIds,
      broadcast: broadcastToUsers,
    });
    res.status(201).json({ channel: ch });
  });

  app.delete('/api/servers/:id/channels/:channelId', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const serverId = Number.parseInt(String(req.params['id']), 10);
    const channelId = Number.parseInt(String(req.params['channelId']), 10);
    if (Number.isNaN(serverId) || Number.isNaN(channelId)) {
      res.status(400).json({ error: 'Canal inválido.' });
      return;
    }
    const perms = await computeEffectiveServerPermissions(serverId, req.currentUser!.id);
    if (!perms['manage_channels'] && !perms['administrator']) {
      res.status(403).json({ error: 'Necesitas el permiso Gestionar canales.' });
      return;
    }
    await deleteServerChannel(serverId, channelId);
    const memberIds = await getServerMemberIds(serverId);
    broadcastToUsers(memberIds, { type: 'server:updated', serverId });
    void emitServerAuditLogIfEnabled({
      serverId,
      actorId: req.currentUser!.id,
      body: `Canal eliminado (ID ${channelId}) por **@${req.currentUser!.username || req.currentUser!.id}**`,
      memberIds,
      broadcast: broadcastToUsers,
    });
    res.json({ ok: true });
  });

  // Channel Messages
  app.get('/api/channels/:id/messages', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const channelId = Number.parseInt(String(req.params['id']), 10);
    if (Number.isNaN(channelId) || channelId <= 0) {
      res.status(400).json({ error: 'Canal inválido.' });
      return;
    }
    const beforeIdRaw = typeof req.query['beforeId'] === 'string' ? Number.parseInt(req.query['beforeId'], 10) : undefined;
    const beforeId = beforeIdRaw && !Number.isNaN(beforeIdRaw) && beforeIdRaw > 0 ? beforeIdRaw : undefined;
    const access = await getChannelWithAccess(channelId, req.currentUser!.id);
    if (!access) {
      res.status(404).json({ error: 'Canal no encontrado.' });
      return;
    }
    const viewPerms = await computeEffectiveChannelPermissions(
      access.channel.serverId,
      channelId,
      req.currentUser!.id,
    );
    if (!viewPerms['view_channel'] && !viewPerms['administrator']) {
      res.status(403).json({ error: 'No tienes permiso para ver este canal.' });
      return;
    }
    res.json(await getChannelMessages(channelId, 60, beforeId));
  });

  app.post('/api/channels/:id/messages', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const channelId = Number.parseInt(String(req.params['id']), 10);
    if (Number.isNaN(channelId) || channelId <= 0) {
      res.status(400).json({ error: 'Canal inválido.' });
      return;
    }
    const access = await getChannelWithAccess(channelId, req.currentUser!.id);
    if (!access) {
      res.status(404).json({ error: 'Canal no encontrado.' });
      return;
    }
    if (access.channel.type === 'voice') {
      res.status(400).json({ error: 'No se pueden enviar mensajes en un canal de voz.' });
      return;
    }
    const chanPerms = await computeEffectiveChannelPermissions(
      access.channel.serverId,
      channelId,
      req.currentUser!.id,
    );
    if (
      (access.channel.type === 'info' || access.channel.type === 'announcement') &&
      access.role !== 'owner' &&
      access.role !== 'admin' &&
      !chanPerms['administrator'] &&
      !chanPerms['manage_channels']
    ) {
      res.status(403).json({
        error: 'Solo el propietario o admins pueden publicar en este canal.',
      });
      return;
    }
    if (!chanPerms['send_messages'] && !chanPerms['administrator']) {
      res.status(403).json({ error: 'No tienes permiso para enviar mensajes en este canal.' });
      return;
    }
    const parsed = sendMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Mensaje inválido.' });
      return;
    }
    if (!parsed.data.body.trim() && !parsed.data.attachmentUrl) {
      res.status(400).json({ error: 'Escribe un mensaje o adjunta un archivo.' });
      return;
    }
    if (parsed.data.attachmentUrl && !chanPerms['attach_files'] && !chanPerms['administrator']) {
      res.status(403).json({ error: 'No tienes permiso para adjuntar archivos en este canal.' });
      return;
    }
    if (!isSafeMediaUrl(parsed.data.attachmentUrl)) {
      res.status(400).json({ error: 'Archivo adjunto no válido.' });
      return;
    }
    const { message, created } = await createMessageIdempotent({
      channelId,
      senderId: req.currentUser!.id,
      body: parsed.data.body,
      replyToId: parsed.data.replyToId ?? null,
      attachmentUrl: parsed.data.attachmentUrl ?? null,
      attachmentType: parsed.data.attachmentType ?? null,
      attachmentName: parsed.data.attachmentName ?? null,
      clientMessageId: parsed.data.clientMessageId ?? null,
    });
    if (created) {
      const memberIds = await getServerMemberIds(access.channel.serverId);
      broadcastToUsers(memberIds, {
        type: 'message:created',
        conversationId: null,
        channelId,
        message,
      });
      void handleServerMessageForBots({
        serverId: access.channel.serverId,
        channelId,
        message,
        senderRole: access.role === 'owner' ? 'owner' : access.role === 'admin' ? 'admin' : 'member',
        senderPermissions: chanPerms,
        memberIds,
        broadcast: broadcastToUsers,
      }).catch((err) => {
        console.error('Server bot execution failed:', err);
      });
    }
    res.status(created ? 201 : 200).json({ message });
  });

  // ---------------------------------------------------------------------------
  // Shared Message Actions: Delete (own only, or server admin) & Reactions
  // ---------------------------------------------------------------------------

  app.delete('/api/messages/:id', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const msgId = Number.parseInt(String(req.params['id']), 10);
    if (Number.isNaN(msgId) || msgId <= 0) {
      res.status(400).json({ error: 'Mensaje inválido.' });
      return;
    }
    const msg = await getMessageById(msgId);
    if (!msg) {
      res.status(404).json({ error: 'Mensaje no encontrado.' });
      return;
    }

    let allowed = msg.senderId === req.currentUser!.id;
    let notifyIds: number[] = [];
    let auditServerId: number | null = null;
    let auditChannelName: string | null = null;

    if (msg.conversationId) {
      const member = await getConversationIfMember(msg.conversationId, req.currentUser!.id);
      if (!member) {
        res.status(403).json({ error: 'Sin acceso.' });
        return;
      }
      notifyIds = await getConversationMemberIds(msg.conversationId);
    } else if (msg.channelId) {
      const access = await getChannelWithAccess(msg.channelId, req.currentUser!.id);
      if (!access) {
        res.status(403).json({ error: 'Sin acceso.' });
        return;
      }
      const perms = await computeEffectiveChannelPermissions(
        access.channel.serverId,
        msg.channelId,
        req.currentUser!.id,
      );
      if (
        access.role === 'owner' ||
        access.role === 'admin' ||
        perms['manage_messages'] ||
        perms['administrator']
      ) {
        allowed = true;
      }
      auditServerId = access.channel.serverId;
      auditChannelName = access.channel.name;
      notifyIds = await getServerMemberIds(access.channel.serverId);
    }

    if (!allowed) {
      res.status(403).json({ error: 'Solo puedes borrar tus propios mensajes.' });
      return;
    }

    await deleteMessageById(msgId);
    broadcastToUsers(notifyIds, {
      type: 'message:deleted',
      messageId: msgId,
      conversationId: msg.conversationId,
      channelId: msg.channelId,
    });
    if (auditServerId && msg.senderId !== req.currentUser!.id) {
      void emitServerAuditLogIfEnabled({
        serverId: auditServerId,
        actorId: req.currentUser!.id,
        body: `Mensaje eliminado en **#${auditChannelName || 'canal'}** por **@${req.currentUser!.username || req.currentUser!.id}**`,
        memberIds: notifyIds,
        broadcast: broadcastToUsers,
      });
    }
    res.json({ ok: true });
  });

  app.post('/api/messages/:id/reactions', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const msgId = Number.parseInt(String(req.params['id']), 10);
    if (Number.isNaN(msgId) || msgId <= 0) {
      res.status(400).json({ error: 'Mensaje inválido.' });
      return;
    }
    const parsed = reactionToggleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Reacción inválida.' });
      return;
    }
    const msg = await getMessageById(msgId);
    if (!msg) {
      res.status(404).json({ error: 'Mensaje no encontrado.' });
      return;
    }

    let notifyIds: number[] = [];
    if (msg.conversationId) {
      const member = await getConversationIfMember(msg.conversationId, req.currentUser!.id);
      if (!member) {
        res.status(403).json({ error: 'Sin acceso.' });
        return;
      }
      notifyIds = await getConversationMemberIds(msg.conversationId);
    } else if (msg.channelId) {
      const access = await getChannelWithAccess(msg.channelId, req.currentUser!.id);
      if (!access) {
        res.status(403).json({ error: 'Sin acceso.' });
        return;
      }
      const perms = await computeEffectiveChannelPermissions(
        access.channel.serverId,
        msg.channelId,
        req.currentUser!.id,
      );
      if (!perms['add_reactions'] && !perms['administrator']) {
        res.status(403).json({ error: 'No tienes permiso para reaccionar en este canal.' });
        return;
      }
      notifyIds = await getServerMemberIds(access.channel.serverId);
    }

    const reactions = await toggleMessageReaction({
      messageId: msgId,
      userId: req.currentUser!.id,
      emoji: parsed.data.emoji,
    });

    broadcastToUsers(notifyIds, {
      type: 'reaction:updated',
      messageId: msgId,
      conversationId: msg.conversationId,
      channelId: msg.channelId,
      reactions,
    });

    res.json({ reactions });
  });

  // ---------------------------------------------------------------------------
  // Message Search
  // ---------------------------------------------------------------------------

  app.get('/api/search/messages', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const q = typeof req.query['q'] === 'string' ? req.query['q'] : '';
    const conversationId = req.query['conversationId']
      ? Number.parseInt(String(req.query['conversationId']), 10)
      : null;
    const channelId = req.query['channelId']
      ? Number.parseInt(String(req.query['channelId']), 10)
      : null;

    if (conversationId && !Number.isNaN(conversationId)) {
      const m = await getConversationIfMember(conversationId, req.currentUser!.id);
      if (!m) {
        res.status(403).json({ error: 'Sin acceso.' });
        return;
      }
      const results = await searchMessagesInScope({ conversationId, query: q });
      res.json({ results });
      return;
    }

    if (channelId && !Number.isNaN(channelId)) {
      const access = await getChannelWithAccess(channelId, req.currentUser!.id);
      if (!access) {
        res.status(403).json({ error: 'Sin acceso.' });
        return;
      }
      const results = await searchMessagesInScope({ channelId, query: q });
      res.json({ results });
      return;
    }

    res.json({ results: [] });
  });

  // ---------------------------------------------------------------------------
  // Polls (DMs, Groups, and Server Channels)
  // ---------------------------------------------------------------------------

  app.post('/api/conversations/:id/polls', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const convId = Number.parseInt(String(req.params['id']), 10);
    if (Number.isNaN(convId) || convId <= 0) {
      res.status(400).json({ error: 'Conversación inválida.' });
      return;
    }
    const parsed = createPollSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Encuesta inválida.' });
      return;
    }
    const member = await getConversationIfMember(convId, req.currentUser!.id);
    if (!member) {
      res.status(404).json({ error: 'Conversación no encontrada.' });
      return;
    }
    const poll = await createPollRecord({
      conversationId: convId,
      creatorId: req.currentUser!.id,
      question: parsed.data.question,
      options: parsed.data.options,
      allowMultiple: parsed.data.allowMultiple,
      durationHours: parsed.data.durationHours ?? null,
    });
    const { message } = await createMessageIdempotent({
      conversationId: convId,
      senderId: req.currentUser!.id,
      body: '',
      pollId: poll.id,
    });
    const memberIds = await getConversationMemberIds(convId);
    broadcastToUsers(memberIds, {
      type: 'message:created',
      conversationId: convId,
      channelId: null,
      message,
    });
    res.status(201).json({ message });
  });

  app.post('/api/channels/:id/polls', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const channelId = Number.parseInt(String(req.params['id']), 10);
    if (Number.isNaN(channelId) || channelId <= 0) {
      res.status(400).json({ error: 'Canal inválido.' });
      return;
    }
    const access = await getChannelWithAccess(channelId, req.currentUser!.id);
    if (!access || access.channel.type === 'voice') {
      res.status(404).json({ error: 'Canal no encontrado.' });
      return;
    }
    const perms = await computeEffectiveChannelPermissions(
      access.channel.serverId,
      channelId,
      req.currentUser!.id,
    );
    if (!perms['create_polls'] && !perms['administrator']) {
      res.status(403).json({ error: 'No tienes permiso para crear encuestas aquí.' });
      return;
    }
    const parsed = createPollSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Encuesta inválida.' });
      return;
    }
    const poll = await createPollRecord({
      channelId,
      creatorId: req.currentUser!.id,
      question: parsed.data.question,
      options: parsed.data.options,
      allowMultiple: parsed.data.allowMultiple,
      durationHours: parsed.data.durationHours ?? null,
    });
    const { message } = await createMessageIdempotent({
      channelId,
      senderId: req.currentUser!.id,
      body: '',
      pollId: poll.id,
    });
    const memberIds = await getServerMemberIds(access.channel.serverId);
    broadcastToUsers(memberIds, {
      type: 'message:created',
      conversationId: null,
      channelId,
      message,
    });
    res.status(201).json({ message });
  });

  app.post('/api/polls/:id/vote', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const pollId = Number.parseInt(String(req.params['id']), 10);
    const optionId = Number(req.body?.optionId);
    if (Number.isNaN(pollId) || !Number.isInteger(optionId) || optionId <= 0) {
      res.status(400).json({ error: 'Voto inválido.' });
      return;
    }
    const result = await togglePollVote({
      pollId,
      optionId,
      userId: req.currentUser!.id,
    });
    if (!result) {
      res.status(404).json({ error: 'Encuesta cerrada o no encontrada.' });
      return;
    }
    let notifyIds: number[] = [];
    if (result.conversationId) {
      notifyIds = await getConversationMemberIds(result.conversationId);
    } else if (result.channelId) {
      const access = await getChannelWithAccess(result.channelId, req.currentUser!.id);
      if (access) notifyIds = await getServerMemberIds(access.channel.serverId);
    }
    broadcastToUsers(notifyIds, {
      type: 'poll:updated',
      poll: result.poll,
      conversationId: result.conversationId,
      channelId: result.channelId,
    });
    res.json({ poll: result.poll });
  });

  // ---------------------------------------------------------------------------
  // Server Roles, Channel Permissions, Reordering, Kick/Ban, Bots & Discord Import
  // ---------------------------------------------------------------------------

  app.post('/api/servers/:id/roles', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const serverId = Number.parseInt(String(req.params['id']), 10);
    const perms = await computeEffectiveServerPermissions(serverId, req.currentUser!.id);
    if (!perms['manage_roles'] && !perms['administrator']) {
      res.status(403).json({ error: 'Necesitas el permiso Gestionar roles.' });
      return;
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : 'Nuevo rol';
    const color = typeof req.body?.color === 'string' && isValidHexColor(req.body.color) ? req.body.color : '';
    const role = await createServerRole({ serverId, name: name || 'Nuevo rol', color });
    const memberIds = await getServerMemberIds(serverId);
    broadcastToUsers(memberIds, { type: 'server:updated', serverId });
    res.status(201).json({ role });
  });

  app.put('/api/servers/:id/roles/:roleId', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const serverId = Number.parseInt(String(req.params['id']), 10);
    const roleId = Number.parseInt(String(req.params['roleId']), 10);
    const perms = await computeEffectiveServerPermissions(serverId, req.currentUser!.id);
    if (!perms['manage_roles'] && !perms['administrator']) {
      res.status(403).json({ error: 'Necesitas el permiso Gestionar roles.' });
      return;
    }
    const color =
      req.body?.color === ''
        ? ''
        : typeof req.body?.color === 'string' && isValidHexColor(req.body.color)
          ? req.body.color
          : undefined;
    const updated = await updateServerRole({
      serverId,
      roleId,
      name: typeof req.body?.name === 'string' ? req.body.name : undefined,
      color,
      mentionable: typeof req.body?.mentionable === 'boolean' ? req.body.mentionable : undefined,
      position: typeof req.body?.position === 'number' ? req.body.position : undefined,
      permissions:
        req.body?.permissions && typeof req.body.permissions === 'object'
          ? (req.body.permissions as Record<string, boolean>)
          : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'Rol no encontrado.' });
      return;
    }
    const memberIds = await getServerMemberIds(serverId);
    broadcastToUsers(memberIds, { type: 'server:updated', serverId });
    res.json({ role: updated });
  });

  app.delete('/api/servers/:id/roles/:roleId', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const serverId = Number.parseInt(String(req.params['id']), 10);
    const roleId = Number.parseInt(String(req.params['roleId']), 10);
    const perms = await computeEffectiveServerPermissions(serverId, req.currentUser!.id);
    if (!perms['manage_roles'] && !perms['administrator']) {
      res.status(403).json({ error: 'Necesitas el permiso Gestionar roles.' });
      return;
    }
    const ok = await deleteServerRole(serverId, roleId);
    if (!ok) {
      res.status(400).json({ error: 'No se puede borrar @everyone o rol inexistente.' });
      return;
    }
    const memberIds = await getServerMemberIds(serverId);
    broadcastToUsers(memberIds, { type: 'server:updated', serverId });
    res.json({ ok: true });
  });

  app.put('/api/servers/:id/members/:userId/roles', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const serverId = Number.parseInt(String(req.params['id']), 10);
    const targetUserId = Number.parseInt(String(req.params['userId']), 10);
    const perms = await computeEffectiveServerPermissions(serverId, req.currentUser!.id);
    if (!perms['manage_roles'] && !perms['administrator']) {
      res.status(403).json({ error: 'Sin permiso para asignar roles.' });
      return;
    }
    const roleIds = Array.isArray(req.body?.roleIds)
      ? req.body.roleIds.filter((n: unknown) => typeof n === 'number' && Number.isInteger(n))
      : [];
    const saved = await setMemberRoles({ serverId, userId: targetUserId, roleIds });
    const memberIds = await getServerMemberIds(serverId);
    broadcastToUsers(memberIds, { type: 'server:updated', serverId });
    res.json({ roleIds: saved });
  });

  app.post('/api/servers/:id/members/:userId/kick', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const serverId = Number.parseInt(String(req.params['id']), 10);
    const targetUserId = Number.parseInt(String(req.params['userId']), 10);
    const perms = await computeEffectiveServerPermissions(serverId, req.currentUser!.id);
    if (!perms['kick_members'] && !perms['administrator']) {
      res.status(403).json({ error: 'Sin permiso para expulsar.' });
      return;
    }
    const ok = await kickOrBanMember({
      serverId,
      targetUserId,
      actorUserId: req.currentUser!.id,
      ban: false,
    });
    if (!ok) {
      res.status(400).json({ error: 'No se pudo expulsar al miembro.' });
      return;
    }
    const memberIds = await getServerMemberIds(serverId);
    broadcastToUsers([...memberIds, targetUserId], { type: 'server:updated', serverId });
    res.json({ ok: true });
  });

  app.post('/api/servers/:id/members/:userId/ban', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const serverId = Number.parseInt(String(req.params['id']), 10);
    const targetUserId = Number.parseInt(String(req.params['userId']), 10);
    const perms = await computeEffectiveServerPermissions(serverId, req.currentUser!.id);
    if (!perms['ban_members'] && !perms['administrator']) {
      res.status(403).json({ error: 'Sin permiso para banear.' });
      return;
    }
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const ok = await kickOrBanMember({
      serverId,
      targetUserId,
      actorUserId: req.currentUser!.id,
      ban: true,
      reason,
    });
    if (!ok) {
      res.status(400).json({ error: 'No se pudo banear al miembro.' });
      return;
    }
    const memberIds = await getServerMemberIds(serverId);
    broadcastToUsers([...memberIds, targetUserId], { type: 'server:updated', serverId });
    res.json({ ok: true });
  });

  app.put('/api/servers/:id/channels/reorder', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const serverId = Number.parseInt(String(req.params['id']), 10);
    const perms = await computeEffectiveServerPermissions(serverId, req.currentUser!.id);
    if (!perms['manage_channels'] && !perms['administrator']) {
      res.status(403).json({ error: 'Sin permiso para reordenar canales.' });
      return;
    }
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const safeItems = items
      .filter(
        (it: unknown): it is { id: number; position: number; category?: string } =>
          Boolean(
            it &&
              typeof it === 'object' &&
              typeof (it as { id?: unknown }).id === 'number' &&
              typeof (it as { position?: unknown }).position === 'number',
          ),
      )
      .slice(0, 100);
    await reorderServerChannels(serverId, safeItems);
    const memberIds = await getServerMemberIds(serverId);
    broadcastToUsers(memberIds, { type: 'server:updated', serverId });
    res.json({ ok: true });
  });

  app.put('/api/servers/:id/channels/:channelId', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const serverId = Number.parseInt(String(req.params['id']), 10);
    const channelId = Number.parseInt(String(req.params['channelId']), 10);
    const perms = await computeEffectiveServerPermissions(serverId, req.currentUser!.id);
    if (!perms['manage_channels'] && !perms['administrator']) {
      res.status(403).json({ error: 'Sin permiso para editar canales.' });
      return;
    }
    await updateServerChannel({
      serverId,
      channelId,
      name: typeof req.body?.name === 'string' ? req.body.name : undefined,
      topic: req.body?.topic !== undefined ? (req.body.topic as string | null) : undefined,
      category: typeof req.body?.category === 'string' ? req.body.category : undefined,
    });
    const memberIds = await getServerMemberIds(serverId);
    broadcastToUsers(memberIds, { type: 'server:updated', serverId });
    res.json({ ok: true });
  });

  app.put('/api/servers/:id/channels/:channelId/permissions', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const serverId = Number.parseInt(String(req.params['id']), 10);
    const channelId = Number.parseInt(String(req.params['channelId']), 10);
    const perms = await computeEffectiveServerPermissions(serverId, req.currentUser!.id);
    if (!perms['manage_channels'] && !perms['manage_roles'] && !perms['administrator']) {
      res.status(403).json({ error: 'Sin permiso para editar permisos de canal.' });
      return;
    }
    const roleId = Number(req.body?.roleId);
    const allow = Array.isArray(req.body?.allow)
      ? req.body.allow.filter((k: unknown): k is string => typeof k === 'string')
      : [];
    const deny = Array.isArray(req.body?.deny)
      ? req.body.deny.filter((k: unknown): k is string => typeof k === 'string')
      : [];
    if (!Number.isInteger(roleId) || roleId <= 0) {
      res.status(400).json({ error: 'Rol inválido.' });
      return;
    }
    await setChannelPermissionOverride({ channelId, roleId, allow, deny });
    const memberIds = await getServerMemberIds(serverId);
    broadcastToUsers(memberIds, { type: 'server:updated', serverId });
    res.json({ ok: true });
  });

  app.put('/api/servers/:id/bots/:botId', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const serverId = Number.parseInt(String(req.params['id']), 10);
    const botId = Number.parseInt(String(req.params['botId']), 10);
    const perms = await computeEffectiveServerPermissions(serverId, req.currentUser!.id);
    if (!perms['manage_bots'] && !perms['administrator']) {
      res.status(403).json({ error: 'Sin permiso para configurar bots.' });
      return;
    }
    const updated = await updateServerBot({
      serverId,
      botId,
      enabled: typeof req.body?.enabled === 'boolean' ? req.body.enabled : undefined,
      name: typeof req.body?.name === 'string' ? req.body.name : undefined,
      channelId:
        req.body?.channelId === null
          ? null
          : typeof req.body?.channelId === 'number'
            ? req.body.channelId
            : undefined,
      prefix: typeof req.body?.prefix === 'string' ? req.body.prefix : undefined,
      config:
        req.body?.config && typeof req.body.config === 'object'
          ? (req.body.config as Record<string, unknown>)
          : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'Bot no encontrado.' });
      return;
    }
    const memberIds = await getServerMemberIds(serverId);
    broadcastToUsers(memberIds, { type: 'server:updated', serverId });
    res.json({ bot: updated });
  });

  app.post('/api/servers/:id/bots/custom', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const serverId = Number.parseInt(String(req.params['id']), 10);
    const perms = await computeEffectiveServerPermissions(serverId, req.currentUser!.id);
    if (!perms['manage_bots'] && !perms['administrator']) {
      res.status(403).json({ error: 'Sin permiso para crear bots.' });
      return;
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (name.length < 2) {
      res.status(400).json({ error: 'Ponle un nombre al bot.' });
      return;
    }
    const rawToken = generateBotToken();
    const bot = await createCustomServerBot({
      serverId,
      name,
      description: typeof req.body?.description === 'string' ? req.body.description : undefined,
      avatarColor: isValidHexColor(req.body?.avatarColor) ? req.body.avatarColor : '#14B8A6',
      channelId: typeof req.body?.channelId === 'number' ? req.body.channelId : null,
      rawToken,
    });
    const memberIds = await getServerMemberIds(serverId);
    broadcastToUsers(memberIds, { type: 'server:updated', serverId });
    res.status(201).json({ bot, token: rawToken });
  });

  // External custom bot endpoint (authenticates via Bot Token Bearer header)
  app.post('/api/bot/send', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Falta el token del bot.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    const bot = await findBotByToken(token);
    if (!bot) {
      res.status(401).json({ error: 'Token de bot inválido o bot desactivado.' });
      return;
    }
    const channelId = Number(req.body?.channelId || bot.channelId);
    const body = typeof req.body?.body === 'string' ? req.body.body.trim().slice(0, 2000) : '';
    if (!channelId || !body) {
      res.status(400).json({ error: 'Debes indicar channelId y body.' });
      return;
    }
    const memberIds = await getServerMemberIds(bot.serverId);
    const ownerId = memberIds[0];
    if (!ownerId) {
      res.status(404).json({ error: 'Servidor sin miembros.' });
      return;
    }
    const { message } = await createMessageIdempotent({
      channelId,
      senderId: ownerId,
      body,
      botName: bot.name,
      botColor: bot.avatarColor,
      botAvatar: '🤖',
    });
    broadcastToUsers(memberIds, {
      type: 'message:created',
      conversationId: null,
      channelId,
      message,
    });
    res.status(201).json({ message });
  });

  // Test an enabled server bot right from Settings -> Bots
  app.post('/api/servers/:id/bots/:botId/test', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const serverId = Number.parseInt(String(req.params['id']), 10);
    const botId = Number.parseInt(String(req.params['botId']), 10);
    const perms = await computeEffectiveServerPermissions(serverId, req.currentUser!.id);
    if (!perms['manage_bots'] && !perms['administrator']) {
      res.status(403).json({ error: 'Sin permiso para probar bots.' });
      return;
    }
    const detail = await getServerDetailForUser(serverId, req.currentUser!.id, getOnlineUserIds());
    if (!detail) {
      res.status(404).json({ error: 'Servidor no encontrado.' });
      return;
    }
    const bot = detail.bots.find((b) => b.id === botId);
    if (!bot) {
      res.status(404).json({ error: 'Bot no encontrado.' });
      return;
    }
    const targetChannel =
      bot.channelId ??
      detail.channels.find((c) => c.type === 'text')?.id ??
      detail.channels.find((c) => c.type !== 'voice')?.id;
    if (!targetChannel) {
      res.status(400).json({ error: 'Crea primero un canal de texto en el servidor.' });
      return;
    }
    const memberIds = await getServerMemberIds(serverId);
    const { message } = await createMessageIdempotent({
      channelId: targetChannel,
      senderId: req.currentUser!.id,
      body: `**${bot.name}** está conectado y listo. Prueba \`!ayuda\` en este canal.`,
      botName: bot.name,
      botColor: bot.avatarColor,
      botAvatar: '🤖',
    });
    broadcastToUsers(memberIds, {
      type: 'message:created',
      conversationId: null,
      channelId: targetChannel,
      message,
    });
    res.status(201).json({ ok: true, channelId: targetChannel });
  });

  // Discord Server Importer (uses DISCORD_BOT_TOKEN secret if set, otherwise optional in-memory token from request)
  app.post('/api/servers/import-discord', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const reqToken = typeof req.body?.botToken === 'string' ? req.body.botToken.trim() : '';
    const botToken = reqToken || process.env['DISCORD_BOT_TOKEN']?.trim() || '';
    const guildId = typeof req.body?.guildId === 'string' ? req.body.guildId.trim() : '';
    const importMessages = Boolean(req.body?.importMessages);

    if (!guildId) {
      res.status(400).json({ error: 'Ingresa el ID del servidor (Guild ID).' });
      return;
    }
    if (!botToken) {
      res.status(400).json({
        error: 'Configura DISCORD_BOT_TOKEN en Secretos o pega temporalmente el Bot Token.',
      });
      return;
    }
    try {
      const report = await importDiscordServer({
        ownerId: req.currentUser!.id,
        botToken,
        guildId,
        importMessages,
      });
      const detail = await getServerDetailForUser(
        report.serverId,
        req.currentUser!.id,
        getOnlineUserIds(),
      );
      res.status(201).json({ server: detail, report });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'No se pudo importar el servidor de Discord.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // Unified Voice / Video / Screen Share Signaling (Servers + DMs + Groups!)
  // ---------------------------------------------------------------------------

  app.post('/api/voice/join', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const channelId =
      typeof req.body?.channelId === 'number' ? req.body.channelId : null;
    const conversationId =
      typeof req.body?.conversationId === 'number' ? req.body.conversationId : null;
    const withVideo = Boolean(req.body?.withVideo);
    const shouldRing = Boolean(req.body?.ring);

    if (channelId) {
      const access = await getChannelWithAccess(channelId, req.currentUser!.id);
      if (!access || access.channel.type !== 'voice') {
        res.status(404).json({ error: 'Canal de voz no encontrado.' });
        return;
      }
      const roomKey = `channel:${channelId}`;
      handleVoiceRoomJoin(req.currentUser!, {
        roomKey,
        serverId: access.channel.serverId,
        channelId,
        conversationId: null,
        camOn: withVideo,
      });
      const participants = Array.from(voiceRooms.get(roomKey)?.values() ?? []);
      res.json({ ok: true, roomKey, participants });
      return;
    }

    if (conversationId) {
      const member = await getConversationIfMember(conversationId, req.currentUser!.id);
      if (!member) {
        res.status(404).json({ error: 'Chat no encontrado.' });
        return;
      }
      const roomKey = `conv:${conversationId}`;
      const existingCount = voiceRooms.get(roomKey)?.size ?? 0;
      handleVoiceRoomJoin(req.currentUser!, {
        roomKey,
        serverId: null,
        channelId: null,
        conversationId,
        camOn: withVideo,
      });
      const participants = Array.from(voiceRooms.get(roomKey)?.values() ?? []);

      if (shouldRing || existingCount === 0) {
        const ids = await getConversationMemberIds(conversationId);
        broadcastToUsers(
          ids.filter((id) => id !== req.currentUser!.id),
          {
            type: 'call:ring',
            call: {
              roomKey,
              conversationId,
              fromUser: {
                id: req.currentUser!.id,
                username: req.currentUser!.username || `user_${req.currentUser!.id}`,
                displayName: req.currentUser!.displayName,
                avatarUrl: req.currentUser!.avatarUrl,
              },
              isGroup: member.isGroup,
              chatName: member.name || req.currentUser!.displayName || req.currentUser!.username || 'Llamada',
              withVideo,
            },
          },
        );
      }

      res.json({ ok: true, roomKey, participants });
      return;
    }

    res.status(400).json({ error: 'Indica canal de voz o conversación.' });
  });

  app.post('/api/voice/leave', requireAuth, requireCompletedProfile, (req: AuthRequest, res) => {
    removeUserFromAllVoiceRooms(req.currentUser!.id);
    res.json({ ok: true });
  });

  app.post('/api/voice/state', requireAuth, requireCompletedProfile, (req: AuthRequest, res) => {
    const roomKey = typeof req.body?.roomKey === 'string' ? req.body.roomKey : '';
    const map = voiceRooms.get(roomKey);
    const p = map?.get(req.currentUser!.id);
    if (p) {
      if (typeof req.body?.muted === 'boolean') p.muted = req.body.muted;
      if (typeof req.body?.deafened === 'boolean') {
        p.deafened = req.body.deafened;
        if (p.deafened) p.muted = true;
      }
      if (typeof req.body?.camOn === 'boolean') p.camOn = req.body.camOn;
      if (typeof req.body?.screenOn === 'boolean') p.screenOn = req.body.screenOn;
      void broadcastVoiceRoomState(roomKey, {
        serverId: p.serverId,
        channelId: p.channelId,
        conversationId: p.conversationId,
      });
    }
    res.json({ ok: true });
  });

  app.post('/api/voice/signal', requireAuth, requireCompletedProfile, (req: AuthRequest, res) => {
    const roomKey = typeof req.body?.roomKey === 'string' ? req.body.roomKey : '';
    const targetUserId = Number(req.body?.targetUserId);
    const signal = req.body?.signal;
    if (!roomKey || !Number.isInteger(targetUserId) || !signal || typeof signal !== 'object') {
      res.status(400).json({ error: 'Señal inválida.' });
      return;
    }
    const map = voiceRooms.get(roomKey);
    if (!map?.has(req.currentUser!.id) || !map?.has(targetUserId)) {
      res.status(404).json({ error: 'Participante no conectado.' });
      return;
    }
    broadcastToUser(targetUserId, {
      type: 'voice:signal',
      roomKey,
      fromUserId: req.currentUser!.id,
      signal: signal as Record<string, unknown>,
    });
    res.json({ ok: true });
  });

  // Typing over HTTP (includes custom typing text!)
  app.post('/api/typing', requireAuth, requireCompletedProfile, async (req: AuthRequest, res) => {
    const conversationId =
      typeof req.body?.conversationId === 'number' ? req.body.conversationId : null;
    const channelId =
      typeof req.body?.channelId === 'number' ? req.body.channelId : null;
    const active = Boolean(req.body?.active);
    const typingText = req.currentUser!.customTypingText || null;

    if (conversationId) {
      const member = await getConversationIfMember(conversationId, req.currentUser!.id);
      if (member) {
        const ids = await getConversationMemberIds(conversationId);
        broadcastToUsers(
          ids.filter((id) => id !== req.currentUser!.id),
          active
            ? {
                type: 'typing:start',
                conversationId,
                channelId: null,
                userId: req.currentUser!.id,
                username: req.currentUser!.displayName || req.currentUser!.username || 'Alguien',
                typingText,
              }
            : { type: 'typing:stop', conversationId, channelId: null, userId: req.currentUser!.id },
        );
      }
    } else if (channelId) {
      const access = await getChannelWithAccess(channelId, req.currentUser!.id);
      if (access) {
        const ids = await getServerMemberIds(access.channel.serverId);
        broadcastToUsers(
          ids.filter((id) => id !== req.currentUser!.id),
          active
            ? {
                type: 'typing:start',
                conversationId: null,
                channelId,
                userId: req.currentUser!.id,
                username: req.currentUser!.displayName || req.currentUser!.username || 'Alguien',
                typingText,
              }
            : { type: 'typing:stop', conversationId: null, channelId, userId: req.currentUser!.id },
        );
      }
    }
    res.json({ ok: true });
  });

  // Vite middleware or production static files
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Ruta no encontrada.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const urlPath = request.url?.split('?')[0];
    if (urlPath !== '/ws') return;
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws, request) => {
    let authedUserId: number | null = null;
    let authedUser: AuthenticatedUser | null = null;

    const registerSocket = (user: AuthenticatedUser) => {
      if (authedUserId === user.id) return;
      authedUserId = user.id;
      authedUser = user;
      const wasOffline = !isUserOnline(user.id);
      let set = liveSockets.get(user.id);
      if (!set) {
        set = new Set();
        liveSockets.set(user.id, set);
      }
      set.add(ws);
      sendWs(ws, { type: 'auth:ok', userId: user.id });
      if (wasOffline) {
        void notifyPeersPresence(user.id, true);
      }
    };

    // IMPORTANT: Attach message & close listeners SYNCHRONOUSLY before any await!
    ws.on('message', async (rawData) => {
      try {
        const text = rawData.toString('utf8');
        if (text.length > 32_768) return;
        const msg = JSON.parse(text) as WsClientEvent;

        if (msg.type === 'auth' && typeof msg.token === 'string') {
          try {
            const decoded = await adminAuth.verifyIdToken(msg.token);
            const dbUser = await upsertGoogleUser({
              firebaseUid: decoded.uid,
              email: decoded.email ?? '',
              displayName: decoded.name ?? null,
              avatarUrl: decoded.picture ?? null,
            });
            registerSocket({ ...dbUser, authProvider: 'google' });
          } catch {
            sendWs(ws, { type: 'auth:error', error: 'Token inválido.' });
          }
          return;
        }

        if (!authedUserId || !authedUser) return;

        if (msg.type === 'typing:start' || msg.type === 'typing:stop') {
          const isStart = msg.type === 'typing:start';
          if (msg.conversationId) {
            const member = await getConversationIfMember(msg.conversationId, authedUserId);
            if (!member) return;
            const ids = await getConversationMemberIds(msg.conversationId);
            broadcastToUsers(
              ids.filter((id) => id !== authedUserId),
              isStart
                ? {
                    type: 'typing:start',
                    conversationId: msg.conversationId,
                    channelId: null,
                    userId: authedUserId,
                    username: authedUser.displayName || authedUser.username || 'Alguien',
                    typingText: authedUser.customTypingText || null,
                  }
                : { type: 'typing:stop', conversationId: msg.conversationId, channelId: null, userId: authedUserId },
            );
          } else if (msg.channelId) {
            const access = await getChannelWithAccess(msg.channelId, authedUserId);
            if (!access) return;
            const ids = await getServerMemberIds(access.channel.serverId);
            broadcastToUsers(
              ids.filter((id) => id !== authedUserId),
              isStart
                ? {
                    type: 'typing:start',
                    conversationId: null,
                    channelId: msg.channelId,
                    userId: authedUserId,
                    username: authedUser.displayName || authedUser.username || 'Alguien',
                    typingText: authedUser.customTypingText || null,
                  }
                : { type: 'typing:stop', conversationId: null, channelId: msg.channelId, userId: authedUserId },
            );
          }
        }
      } catch {
        // Ignore malformed frame.
      }
    });

    ws.on('close', () => {
      if (!authedUserId) return;
      const set = liveSockets.get(authedUserId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) liveSockets.delete(authedUserId);
      }
      if (!isUserOnline(authedUserId)) {
        removeUserFromAllVoiceRooms(authedUserId);
        void notifyPeersPresence(authedUserId, false);
      }
    });

    // Authenticate immediately if session cookie is present.
    const cookies = parseCookies(request.headers.cookie);
    const sessionToken = cookies[SESSION_COOKIE_NAME];
    if (sessionToken) {
      void getUserBySessionToken(sessionToken)
        .then((dbUser) => {
          if (dbUser) {
            registerSocket({
              ...dbUser,
              authProvider: dbUser.authProvider === 'google' ? 'google' : 'email',
            });
          }
        })
        .catch(() => {});
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Hilo server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
