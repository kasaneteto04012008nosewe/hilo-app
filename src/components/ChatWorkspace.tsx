import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  ArrowLeft,
  BarChart3,
  Bell,
  BellOff,
  Check,
  Copy,
  Crown,
  Download,
  Hash,
  Info,
  Lightbulb,
  LogOut,
  Megaphone,
  MessageSquare,
  Mic,
  MicOff,
  Palette,
  Paperclip,
  Phone,
  Plus,
  Search,
  Send,
  Settings,
  Shield,
  Smile,
  Square,
  Trash2,
  User as UserIcon,
  UserPlus,
  Users,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import {
  apiFetch,
  subscribeRealtimeStream,
  uploadMediaFile,
} from '../lib/api.ts';
import { getFirebaseIdToken } from '../lib/firebase.ts';
import { USER_STATUS_OPTIONS } from '../lib/profileDecor.ts';
import type {
  AttachmentType,
  ChannelSummary,
  ChatMessage,
  ConversationSummary,
  CustomEmoji,
  FavoriteGif,
  IncomingCallEvent,
  ServerDetail,
  ServerSummary,
  UserProfile,
  UserStatus,
  VoiceParticipant,
  WsServerEvent,
} from '../lib/types.ts';
import { CustomEmojiImg, ServerIconImg } from './SafeMedia.tsx';
import { Avatar } from './Avatar.tsx';
import { EmojiPicker } from './EmojiPicker.tsx';
import { GifPicker } from './GifPicker.tsx';
import { GroupModal } from './GroupModal.tsx';
import { MessageItem } from './MessageItem.tsx';
import { NewChatModal } from './NewChatModal.tsx';
import { PollModal } from './PollModal.tsx';
import { ProfilePopover, type ProfileCardData } from './ProfilePopover.tsx';
import { ProfileSetupView } from './ProfileSetupView.tsx';
import { SendIdeaModal } from './SendIdeaModal.tsx';
import { ServerModal } from './ServerModal.tsx';
import { ThemePickerModal } from './ThemePickerModal.tsx';
import { VoiceRoomBar } from './VoiceRoomBar.tsx';

interface ChatWorkspaceProps {
  currentUser: UserProfile;
  themeId: string;
  discordBotTokenConfigured?: boolean;
  onChangeTheme: (themeId: string) => void;
  onUserUpdated: (user: UserProfile) => void;
  onLogout: () => Promise<void>;
}

function formatListTime(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Ayer';
  return date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

function formatDateDivider(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return 'Hoy';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Ayer';
  return date.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'long',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

function mergeMessageIdempotent(
  list: ChatMessage[],
  incoming: ChatMessage,
): ChatMessage[] {
  const idxById = list.findIndex((m) => m.id > 0 && m.id === incoming.id);
  if (idxById !== -1) {
    const next = [...list];
    next[idxById] = { ...incoming, pending: false, failed: false };
    return next;
  }
  if (incoming.clientMessageId) {
    const idxByClient = list.findIndex(
      (m) => m.clientMessageId === incoming.clientMessageId,
    );
    if (idxByClient !== -1) {
      const next = [...list];
      next[idxByClient] = { ...incoming, pending: false, failed: false };
      return next;
    }
  }
  return [...list, incoming];
}

function channelIcon(type: ChannelSummary['type'], className = 'h-4 w-4') {
  if (type === 'info') return <Info className={className} />;
  if (type === 'announcement') return <Megaphone className={className} />;
  if (type === 'voice') return <Volume2 className={className} />;
  return <Hash className={className} />;
}

export function ChatWorkspace({
  currentUser,
  themeId,
  discordBotTokenConfigured = false,
  onChangeTheme,
  onUserUpdated,
  onLogout,
}: ChatWorkspaceProps) {
  // Navigation state: null = Home (DMs & Groups), number = active server
  const [activeServerId, setActiveServerId] = useState<number | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);
  const [activeChannelId, setActiveChannelId] = useState<number | null>(null);
  const [showMembersList, setShowMembersList] = useState(true);

  // Data state
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [servers, setServers] = useState<ServerSummary[]>([]);
  const [activeServer, setActiveServer] = useState<ServerDetail | null>(null);
  const [customEmojis, setCustomEmojis] = useState<CustomEmoji[]>([]);
  const [favoriteGifUrls, setFavoriteGifUrls] = useState<Set<string>>(new Set());
  const [voiceByRoom, setVoiceByRoom] = useState<Record<string, VoiceParticipant[]>>({});
  const [joinedVoice, setJoinedVoice] = useState<{
    roomKey: string;
    label: string;
    sublabel: string;
    withVideo?: boolean;
  } | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCallEvent | null>(null);
  const [incomingVoiceSignal, setIncomingVoiceSignal] = useState<{
    roomKey: string;
    fromUserId: number;
    signal: Record<string, unknown>;
  } | null>(null);

  // Messages state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [highlightedMsgId, setHighlightedMsgId] = useState<number | null>(null);

  // Search drawer state
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<ChatMessage[]>([]);
  const [searching, setSearching] = useState(false);

  // Composer state
  const [draft, setDraft] = useState('');
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [pendingAttachment, setPendingAttachment] = useState<{
    url: string;
    type: AttachmentType;
    name: string;
  } | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [recordingAudio, setRecordingAudio] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [filterQuery, setFilterQuery] = useState('');
  const [typingLabelMap, setTypingLabelMap] = useState<
    Record<string, { name: string; text?: string | null; expiresAt: number }>
  >({});

  // Popovers & Modals
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [reactionTargetMsgId, setReactionTargetMsgId] = useState<number | null>(null);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [showPollModal, setShowPollModal] = useState(false);
  const [showStatusMenu, setShowStatusMenu] = useState(false);
  const [themeModalTab, setThemeModalTab] = useState<'themes' | 'vencord' | 'download' | null>(null);
  const [showSendIdea, setShowSendIdea] = useState(false);
  const [showNewDm, setShowNewDm] = useState(false);
  const [groupModalMode, setGroupModalMode] = useState<'create' | 'manage' | null>(null);
  const [serverModalMode, setServerModalMode] = useState<'create-or-join' | 'create-channel' | 'settings' | null>(null);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [profileCard, setProfileCard] = useState<ProfileCardData | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedMyHandle, setCopiedMyHandle] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const lastTypingSentRef = useRef<number>(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const recChunksRef = useRef<Blob[]>([]);

  const activeConvIdRef = useRef<number | null>(null);
  const activeChannelIdRef = useRef<number | null>(null);
  const activeServerIdRef = useRef<number | null>(null);
  activeConvIdRef.current = activeServerId === null ? activeConversationId : null;
  activeChannelIdRef.current = activeServerId !== null ? activeChannelId : null;
  activeServerIdRef.current = activeServerId;

  const activeConversation = useMemo(
    () =>
      activeServerId === null
        ? conversations.find((c) => c.id === activeConversationId) ?? null
        : null,
    [activeServerId, conversations, activeConversationId],
  );

  const activeChannel = useMemo(
    () =>
      activeServerId !== null
        ? activeServer?.channels.find((ch) => ch.id === activeChannelId) ?? null
        : null,
    [activeServerId, activeServer, activeChannelId],
  );

  const myPerms = activeServer?.myPermissions ?? {};
  const isServerAdmin =
    activeServer?.myRole === 'owner' ||
    activeServer?.myRole === 'admin' ||
    Boolean(myPerms['administrator']) ||
    Boolean(myPerms['manage_server']) ||
    Boolean(myPerms['manage_roles']) ||
    Boolean(myPerms['manage_channels']);

  const canManageMessages =
    Boolean(activeChannel) &&
    (isServerAdmin || Boolean(myPerms['manage_messages']));

  const canPostInActiveChannel =
    !activeChannel ||
    activeChannel.type === 'text' ||
    ((activeChannel.type === 'info' || activeChannel.type === 'announcement') &&
      (isServerAdmin || Boolean(myPerms['manage_channels'])));

  const hasActiveChat = Boolean(activeConversation || activeChannel);

  // Clean up expired typing indicators every 2s
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      setTypingLabelMap((prev) => {
        let changed = false;
        const next: typeof prev = {};
        for (const [k, v] of Object.entries(prev)) {
          if (v.expiresAt > now) next[k] = v;
          else changed = true;
        }
        return changed ? next : prev;
      });
    }, 2000);
    return () => window.clearInterval(id);
  }, []);

  // Load initial data
  const loadConversations = useCallback(async () => {
    try {
      const res = await apiFetch<{ conversations: ConversationSummary[] }>(
        '/api/conversations',
      );
      setConversations(res.conversations);
    } catch {
      // Ignore transient error.
    } finally {
      setLoadingConversations(false);
    }
  }, []);

  const loadServers = useCallback(async () => {
    try {
      const res = await apiFetch<{ servers: ServerSummary[] }>('/api/servers');
      setServers(res.servers);
    } catch {
      // Ignore.
    }
  }, []);

  const loadServerDetail = useCallback(async (serverId: number) => {
    try {
      const res = await apiFetch<{
        server: ServerDetail;
        voiceParticipants: VoiceParticipant[];
      }>(`/api/servers/${serverId}`);
      if (activeServerIdRef.current !== serverId) return;
      setActiveServer(res.server);

      const map: Record<string, VoiceParticipant[]> = {};
      for (const p of res.voiceParticipants || []) {
        const key = p.roomKey || `channel:${p.channelId}`;
        map[key] = [...(map[key] || []), p];
      }
      setVoiceByRoom((prev) => {
        const next = { ...prev };
        for (const ch of res.server.channels) {
          if (ch.type === 'voice') next[`channel:${ch.id}`] = map[`channel:${ch.id}`] || [];
        }
        return next;
      });

      setActiveChannelId((current) => {
        if (current && res.server.channels.some((c) => c.id === current && c.type !== 'voice')) {
          return current;
        }
        const firstText =
          res.server.channels.find((c) => c.type === 'text') ||
          res.server.channels.find((c) => c.type !== 'voice');
        return firstText?.id ?? null;
      });
    } catch {
      setActiveServerId(null);
      setActiveServer(null);
    }
  }, []);

  const loadEmojis = useCallback(async () => {
    try {
      const res = await apiFetch<{ emojis: CustomEmoji[] }>('/api/emojis');
      setCustomEmojis(res.emojis);
    } catch {
      // Ignore.
    }
  }, []);

  const loadFavGifs = useCallback(async () => {
    try {
      const res = await apiFetch<{ favorites: FavoriteGif[] }>('/api/gifs/favorites');
      setFavoriteGifUrls(new Set(res.favorites.map((f) => f.url)));
    } catch {
      // Ignore.
    }
  }, []);

  useEffect(() => {
    void loadConversations();
    void loadServers();
    void loadEmojis();
    void loadFavGifs();
  }, [loadConversations, loadServers, loadEmojis, loadFavGifs]);

  useEffect(() => {
    if (activeServerId !== null) {
      void loadServerDetail(activeServerId);
    } else {
      setActiveServer(null);
      setActiveChannelId(null);
    }
  }, [activeServerId, loadServerDetail]);

  const markRead = useCallback(async (convId: number) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c)),
    );
    try {
      await apiFetch(`/api/conversations/${convId}/read`, { method: 'POST' });
    } catch {
      // Non-critical.
    }
  }, []);

  const loadActiveMessages = useCallback(async () => {
    const convId = activeConvIdRef.current;
    const chId = activeChannelIdRef.current;
    if (!convId && !chId) {
      setMessages([]);
      setHasMoreMessages(false);
      return;
    }

    setLoadingMessages(true);
    try {
      const url = convId
        ? `/api/conversations/${convId}/messages`
        : `/api/channels/${chId}/messages`;
      const res = await apiFetch<{ messages: ChatMessage[]; hasMore: boolean }>(url);
      if (convId !== activeConvIdRef.current || chId !== activeChannelIdRef.current) {
        return;
      }
      setMessages(res.messages);
      setHasMoreMessages(res.hasMore);
      if (convId) void markRead(convId);
      window.requestAnimationFrame(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
      });
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : 'No se pudieron cargar los mensajes.',
      );
    } finally {
      setLoadingMessages(false);
    }
  }, [markRead]);

  useEffect(() => {
    setReplyingTo(null);
    setPendingAttachment(null);
    void loadActiveMessages();
  }, [activeServerId, activeConversationId, activeChannelId, loadActiveMessages]);

  // Unified Idempotent Real-Time Event Handler (called by BOTH SSE and WebSocket!)
  const handleRealtimeEvent = useCallback(
    (data: WsServerEvent) => {
      if (data.type === 'message:created') {
        const incoming = data.message;
        const matchesConv =
          data.conversationId !== null &&
          activeConvIdRef.current === data.conversationId;
        const matchesCh =
          data.channelId !== null && activeChannelIdRef.current === data.channelId;

        if (matchesConv || matchesCh) {
          setMessages((prev) => mergeMessageIdempotent(prev, incoming));
          window.requestAnimationFrame(() => {
            messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
          });
          if (matchesConv && incoming.senderId !== currentUser.id) {
            void markRead(data.conversationId!);
          }
        }

        // Clear typing indicator for sender
        const typingKey = data.conversationId
          ? `c:${data.conversationId}`
          : `ch:${data.channelId}`;
        setTypingLabelMap((prev) => {
          if (!prev[typingKey]) return prev;
          const next = { ...prev };
          delete next[typingKey];
          return next;
        });

        if (data.conversationId !== null) {
          setConversations((prev) => {
            const idx = prev.findIndex((c) => c.id === data.conversationId);
            if (idx === -1) {
              void loadConversations();
              return prev;
            }
            const target = prev[idx]!;
            const preview = incoming.body.trim()
              ? incoming.body.trim().slice(0, 120)
              : incoming.attachmentType === 'gif'
                ? 'Envió un GIF'
                : incoming.attachmentType === 'video'
                  ? 'Envió un video'
                  : 'Envió una imagen';
            const updated: ConversationSummary = {
              ...target,
              lastMessageAt: incoming.createdAt,
              lastMessagePreview: preview,
              lastMessageSenderId: incoming.senderId,
              unreadCount:
                incoming.senderId !== currentUser.id && !matchesConv
                  ? target.unreadCount + 1
                  : matchesConv
                    ? 0
                    : target.unreadCount,
            };
            return [updated, ...prev.filter((_, i) => i !== idx)];
          });
        }
      } else if (data.type === 'message:deleted') {
        const matchesConv =
          data.conversationId !== null &&
          activeConvIdRef.current === data.conversationId;
        const matchesCh =
          data.channelId !== null && activeChannelIdRef.current === data.channelId;
        if (matchesConv || matchesCh) {
          setMessages((prev) => prev.filter((m) => m.id !== data.messageId));
        }
      } else if (data.type === 'reaction:updated') {
        const matchesConv =
          data.conversationId !== null &&
          activeConvIdRef.current === data.conversationId;
        const matchesCh =
          data.channelId !== null && activeChannelIdRef.current === data.channelId;
        if (matchesConv || matchesCh) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === data.messageId ? { ...m, reactions: data.reactions } : m,
            ),
          );
        }
      } else if (data.type === 'poll:updated') {
        setMessages((prev) =>
          prev.map((m) =>
            m.pollId === data.poll.id ? { ...m, poll: data.poll } : m,
          ),
        );
      } else if (data.type === 'messages:read') {
        if (activeConvIdRef.current === data.conversationId) {
          setMessages((prev) =>
            prev.map((m) =>
              m.senderId === currentUser.id && !m.readAt
                ? { ...m, readAt: data.readAt }
                : m,
            ),
          );
        }
      } else if (data.type === 'typing:start') {
        if (data.userId === currentUser.id) return;
        const key = data.conversationId
          ? `c:${data.conversationId}`
          : `ch:${data.channelId}`;
        setTypingLabelMap((prev) => ({
          ...prev,
          [key]: {
            name: data.username,
            text: data.typingText,
            expiresAt: Date.now() + 4000,
          },
        }));
      } else if (data.type === 'typing:stop') {
        const key = data.conversationId
          ? `c:${data.conversationId}`
          : `ch:${data.channelId}`;
        setTypingLabelMap((prev) => {
          if (!prev[key]) return prev;
          const next = { ...prev };
          delete next[key];
          return next;
        });
      } else if (data.type === 'presence:update') {
        setConversations((prev) =>
          prev.map((c) => ({
            ...c,
            peer:
              c.peer && c.peer.id === data.userId
                ? {
                    ...c.peer,
                    online: data.online,
                    status: data.status ?? c.peer.status,
                    customStatus:
                      data.customStatus !== undefined ? data.customStatus : c.peer.customStatus,
                    lastSeenAt: data.lastSeenAt,
                  }
                : c.peer,
            members: c.members.map((m) =>
              m.id === data.userId
                ? {
                    ...m,
                    online: data.online,
                    status: data.status ?? m.status,
                    lastSeenAt: data.lastSeenAt,
                  }
                : m,
            ),
          })),
        );
        setActiveServer((prev) =>
          prev
            ? {
                ...prev,
                members: prev.members.map((m) =>
                  m.userId === data.userId
                    ? {
                        ...m,
                        user: {
                          ...m.user,
                          online: data.online,
                          status: data.status ?? m.user.status,
                          customStatus:
                            data.customStatus !== undefined
                              ? data.customStatus
                              : m.user.customStatus,
                          lastSeenAt: data.lastSeenAt,
                        },
                      }
                    : m,
                ),
              }
            : null,
        );
      } else if (data.type === 'emoji:created' || data.type === 'emoji:deleted') {
        void loadEmojis();
      } else if (data.type === 'conversation:updated') {
        void loadConversations();
      } else if (data.type === 'server:updated') {
        void loadServers();
        if (activeServerIdRef.current === data.serverId) {
          void loadServerDetail(data.serverId);
        }
      } else if (data.type === 'voice:state') {
        setVoiceByRoom((prev) => ({
          ...prev,
          [data.roomKey]: data.participants,
        }));
      } else if (data.type === 'voice:signal') {
        setIncomingVoiceSignal({
          roomKey: data.roomKey,
          fromUserId: data.fromUserId,
          signal: data.signal,
        });
      } else if (data.type === 'call:ring') {
        if (data.call.fromUser.id !== currentUser.id) {
          setIncomingCall(data.call);
        }
      } else if (data.type === 'call:ended') {
        setIncomingCall((cur) => (cur?.roomKey === data.roomKey ? null : cur));
      }
    },
    [currentUser.id, loadConversations, loadEmojis, loadServerDetail, loadServers, markRead],
  );

  // Connect BOTH SSE (guaranteed HTTP real-time stream!) AND WebSocket
  useEffect(() => {
    const syncLatest = () => {
      void loadConversations();
      void loadServers();
      if (activeServerIdRef.current) void loadServerDetail(activeServerIdRef.current);
      const convId = activeConvIdRef.current;
      const chId = activeChannelIdRef.current;
      if (convId || chId) {
        const url = convId
          ? `/api/conversations/${convId}/messages`
          : `/api/channels/${chId}/messages`;
        void apiFetch<{ messages: ChatMessage[] }>(url)
          .then((res) => {
            setMessages((prev) => {
              let next = [...prev];
              for (const m of res.messages) {
                next = mergeMessageIdempotent(next, m);
              }
              return next;
            });
          })
          .catch(() => {});
      }
    };

    // 1. SSE persistent stream
    const unsubSse = subscribeRealtimeStream(handleRealtimeEvent, syncLatest);

    // 2. WebSocket (optional low-latency dual channel)
    let stopped = false;
    let wsRetry: number | null = null;
    async function connectWs() {
      if (stopped) return;
      try {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const sock = new WebSocket(`${protocol}//${window.location.host}/ws`);
        wsRef.current = sock;
        sock.onopen = async () => {
          const token = await getFirebaseIdToken().catch(() => null);
          if (token && sock.readyState === WebSocket.OPEN) {
            sock.send(JSON.stringify({ type: 'auth', token }));
          }
        };
        sock.onmessage = (ev) => {
          try {
            handleRealtimeEvent(JSON.parse(ev.data as string) as WsServerEvent);
          } catch {
            // Ignore.
          }
        };
        sock.onclose = () => {
          if (!stopped) {
            wsRetry = window.setTimeout(() => void connectWs(), 5000);
          }
        };
      } catch {
        // SSE continues working smoothly.
      }
    }
    void connectWs();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncLatest();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      stopped = true;
      unsubSse();
      if (wsRetry) window.clearTimeout(wsRetry);
      wsRef.current?.close();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [handleRealtimeEvent, loadConversations, loadServerDetail, loadServers]);

  // Custom Emoji `:shortcode` autocomplete
  const emojiAutocomplete = useMemo(() => {
    const match = draft.match(/(?:^|\s):([a-z0-9_]{1,24})$/i);
    if (!match) return [];
    const term = match[1]!.toLowerCase();
    return customEmojis
      .filter(
        (e) =>
          e.name.includes(term) ||
          e.shortcode.toLowerCase().includes(term) ||
          e.creatorUsername.toLowerCase().includes(term),
      )
      .slice(0, 7);
  }, [draft, customEmojis]);

  // `@` Mention autocomplete (Foto 2: @everyone, server roles, members/DM peers)
  const mentionAutocomplete = useMemo(() => {
    const match = draft.match(/(?:^|\s)@([a-zA-Z0-9._-]{0,24})$/);
    if (!match) return [];
    const term = (match[1] || '').toLowerCase();
    const out: Array<{ key: string; insert: string; label: string; sub: string; color?: string; avatarUrl?: string | null; kind: 'everyone' | 'role' | 'user' }> = [];

    if (activeServer) {
      if ('everyone'.includes(term)) {
        out.push({
          key: 'everyone',
          insert: '@everyone',
          label: '@everyone',
          sub: 'Notificar a todos en este canal',
          color: '#F97316',
          kind: 'everyone',
        });
      }
      for (const r of activeServer.roles) {
        if (!r.isDefault && r.mentionable && r.name.toLowerCase().includes(term)) {
          out.push({
            key: `role-${r.id}`,
            insert: `@${r.name}`,
            label: `@${r.name}`,
            sub: 'Rol del servidor',
            color: r.color || '#14B8A6',
            kind: 'role',
          });
        }
      }
      for (const m of activeServer.members) {
        const name = m.user.displayName || m.user.username;
        if (
          m.user.username.toLowerCase().includes(term) ||
          name.toLowerCase().includes(term)
        ) {
          out.push({
            key: `user-${m.userId}`,
            insert: `@${m.user.username}`,
            label: name,
            sub: `@${m.user.username}`,
            color: m.topRoleColor || undefined,
            avatarUrl: m.user.avatarUrl,
            kind: 'user',
          });
        }
      }
    } else if (activeConversation) {
      const peers = activeConversation.isGroup
        ? activeConversation.members
        : activeConversation.peer
          ? [activeConversation.peer]
          : [];
      for (const p of peers) {
        const name = p.displayName || p.username;
        if (p.username.toLowerCase().includes(term) || name.toLowerCase().includes(term)) {
          out.push({
            key: `peer-${p.id}`,
            insert: `@${p.username}`,
            label: name,
            sub: `@${p.username}`,
            avatarUrl: p.avatarUrl,
            kind: 'user',
          });
        }
      }
    }

    return out.slice(0, 7);
  }, [draft, activeServer, activeConversation]);

  function applyEmojiAutocomplete(ce: CustomEmoji) {
    setDraft((prev) =>
      prev.replace(/(^|\s):[a-z0-9_]{1,24}$/i, `$1${ce.shortcode} `),
    );
    textareaRef.current?.focus();
  }

  function applyMentionAutocomplete(insert: string) {
    setDraft((prev) =>
      prev.replace(/(^|\s)@[a-zA-Z0-9._-]{0,24}$/, `$1${insert} `),
    );
    textareaRef.current?.focus();
  }

  function insertTextIntoComposer(snippet: string) {
    setDraft((prev) => `${prev}${snippet}`);
    textareaRef.current?.focus();
  }

  function emitTyping(active: boolean) {
    const convId = activeConvIdRef.current;
    const chId = activeChannelIdRef.current;
    if (!convId && !chId) return;
    void apiFetch('/api/typing', {
      method: 'POST',
      body: JSON.stringify({ conversationId: convId, channelId: chId, active }),
    }).catch(() => {});
  }

  function handleDraftChange(val: string) {
    setDraft(val);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 132)}px`;
    }
    if (val.trim()) {
      const now = Date.now();
      if (now - lastTypingSentRef.current > 2200) {
        lastTypingSentRef.current = now;
        emitTyping(true);
      }
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = window.setTimeout(() => emitTyping(false), 2400);
    } else {
      emitTyping(false);
    }
  }

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMedia(true);
    setGlobalError(null);
    try {
      const up = await uploadMediaFile(file);
      setPendingAttachment({ url: up.url, type: up.type, name: up.name });
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : 'No se pudo subir el archivo.',
      );
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
    }
  }

  async function sendMessage(params: {
    body: string;
    attachment?: { url: string; type: AttachmentType; name: string } | null;
    replyTo?: ChatMessage | null;
    existingClientId?: string;
  }) {
    const convId = activeConvIdRef.current;
    const chId = activeChannelIdRef.current;
    if (!convId && !chId) return;
    const trimmed = params.body.trim();
    if (!trimmed && !params.attachment) return;

    const clientMessageId =
      params.existingClientId ||
      (typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

    const optimistic: ChatMessage = {
      id: -Date.now(),
      conversationId: convId,
      channelId: chId,
      senderId: currentUser.id,
      sender: {
        id: currentUser.id,
        username: currentUser.username || 'yo',
        displayName: currentUser.displayName,
        avatarUrl: currentUser.avatarUrl,
        bannerUrl: currentUser.bannerUrl,
        bannerColor: currentUser.bannerColor,
        bio: currentUser.bio,
        status: currentUser.status,
        customStatus: currentUser.customStatus,
        socialLinks: currentUser.socialLinks,
        profileDecor: currentUser.profileDecor,
      },
      body: trimmed,
      replyToId: params.replyTo?.id ?? null,
      replyTo: params.replyTo
        ? {
            id: params.replyTo.id,
            senderId: params.replyTo.senderId,
            senderName:
              params.replyTo.sender.displayName || params.replyTo.sender.username,
            senderAvatarUrl: params.replyTo.sender.avatarUrl,
            body: params.replyTo.body,
            attachmentType: params.replyTo.attachmentType,
          }
        : null,
      attachmentUrl: params.attachment?.url ?? null,
      attachmentType: params.attachment?.type ?? null,
      attachmentName: params.attachment?.name ?? null,
      pollId: null,
      poll: null,
      botName: null,
      botColor: null,
      botAvatar: null,
      clientMessageId,
      readAt: null,
      reactions: [],
      createdAt: new Date().toISOString(),
      pending: true,
      failed: false,
    };

    if (!params.existingClientId) {
      setMessages((prev) => [...prev, optimistic]);
      window.requestAnimationFrame(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      });
    } else {
      setMessages((prev) =>
        prev.map((m) =>
          m.clientMessageId === clientMessageId
            ? { ...m, pending: true, failed: false }
            : m,
        ),
      );
    }

    emitTyping(false);

    try {
      const endpoint = convId
        ? `/api/conversations/${convId}/messages`
        : `/api/channels/${chId}/messages`;
      const res = await apiFetch<{ message: ChatMessage }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          body: trimmed,
          replyToId: params.replyTo?.id ?? null,
          attachmentUrl: params.attachment?.url ?? null,
          attachmentType: params.attachment?.type ?? null,
          attachmentName: params.attachment?.name ?? null,
          clientMessageId,
        }),
      });
      setMessages((prev) => mergeMessageIdempotent(prev, res.message));
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : 'No se pudo enviar el mensaje.',
      );
      setMessages((prev) =>
        prev.map((m) =>
          m.clientMessageId === clientMessageId
            ? { ...m, pending: false, failed: true }
            : m,
        ),
      );
    }
  }

  function handleComposerSubmit(e?: FormEvent) {
    e?.preventDefault();
    if (!draft.trim() && !pendingAttachment) return;
    const text = draft;
    const att = pendingAttachment;
    const rep = replyingTo;
    setDraft('');
    setPendingAttachment(null);
    setReplyingTo(null);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    void sendMessage({ body: text, attachment: att, replyTo: rep });
  }

  function handleComposerKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleComposerSubmit();
    }
  }

  async function handleToggleReaction(msgId: number, emoji: string) {
    try {
      const res = await apiFetch<{ reactions: ChatMessage['reactions'] }>(
        `/api/messages/${msgId}/reactions`,
        {
          method: 'POST',
          body: JSON.stringify({ emoji }),
        },
      );
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, reactions: res.reactions } : m)),
      );
    } catch {
      // Ignore.
    }
  }

  async function handleDeleteMessage(msgId: number) {
    try {
      await apiFetch(`/api/messages/${msgId}`, { method: 'DELETE' });
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : 'No se pudo borrar el mensaje.',
      );
    }
  }

  function handleJumpToMessage(msgId: number) {
    const el = document.getElementById(`msg-${msgId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMsgId(msgId);
      window.setTimeout(() => setHighlightedMsgId(null), 1600);
    }
  }

  async function handleToggleFavGif(url: string, title: string) {
    try {
      const res = await apiFetch<{ favorites: FavoriteGif[] }>(
        '/api/gifs/favorites',
        {
          method: 'POST',
          body: JSON.stringify({ url, previewUrl: url, title }),
        },
      );
      setFavoriteGifUrls(new Set(res.favorites.map((f) => f.url)));
    } catch {
      // Ignore.
    }
  }

  async function handleStartDmByUserId(peerUserId: number) {
    const res = await apiFetch<{ conversation: ConversationSummary }>(
      '/api/conversations',
      {
        method: 'POST',
        body: JSON.stringify({ peerUserId }),
      },
    );
    setConversations((prev) => {
      const exists = prev.some((c) => c.id === res.conversation.id);
      return exists
        ? prev.map((c) => (c.id === res.conversation.id ? res.conversation : c))
        : [res.conversation, ...prev];
    });
    setActiveServerId(null);
    setActiveConversationId(res.conversation.id);
    setShowNewDm(false);
    window.setTimeout(() => textareaRef.current?.focus(), 80);
  }

  async function handleJoinVoiceChannel(ch: ChannelSummary) {
    if (!activeServer) return;
    const roomKey = `channel:${ch.id}`;
    if (joinedVoice?.roomKey === roomKey) return;
    try {
      const res = await apiFetch<{ roomKey: string; participants: VoiceParticipant[] }>(
        '/api/voice/join',
        { method: 'POST', body: JSON.stringify({ channelId: ch.id }) },
      );
      setVoiceByRoom((prev) => ({ ...prev, [roomKey]: res.participants }));
      setJoinedVoice({
        roomKey,
        label: ch.name,
        sublabel: activeServer.name,
      });
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : 'No se pudo entrar al canal de voz.',
      );
    }
  }

  async function handleStartConversationCall(conv: ConversationSummary, withVideo: boolean) {
    const roomKey = `conv:${conv.id}`;
    try {
      const res = await apiFetch<{ roomKey: string; participants: VoiceParticipant[] }>(
        '/api/voice/join',
        {
          method: 'POST',
          body: JSON.stringify({ conversationId: conv.id, withVideo, ring: true }),
        },
      );
      setVoiceByRoom((prev) => ({ ...prev, [roomKey]: res.participants }));
      setJoinedVoice({
        roomKey,
        label: conv.isGroup
          ? conv.name || 'Grupo'
          : conv.peer?.displayName || conv.peer?.username || 'Llamada',
        sublabel: conv.isGroup ? 'Llamada grupal' : 'Llamada directa',
        withVideo,
      });
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : 'No se pudo iniciar la llamada.',
      );
    }
  }

  async function handleAcceptIncomingCall(call: IncomingCallEvent) {
    setIncomingCall(null);
    setActiveServerId(null);
    setActiveConversationId(call.conversationId);
    try {
      const res = await apiFetch<{ roomKey: string; participants: VoiceParticipant[] }>(
        '/api/voice/join',
        {
          method: 'POST',
          body: JSON.stringify({ conversationId: call.conversationId, withVideo: call.withVideo }),
        },
      );
      setVoiceByRoom((prev) => ({ ...prev, [call.roomKey]: res.participants }));
      setJoinedVoice({
        roomKey: call.roomKey,
        label: call.chatName,
        sublabel: call.isGroup ? 'Llamada grupal' : 'Llamada directa',
        withVideo: call.withVideo,
      });
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'No se pudo conectar la llamada.');
    }
  }

  async function handleLeaveVoice() {
    setJoinedVoice(null);
    await apiFetch('/api/voice/leave', { method: 'POST' }).catch(() => {});
  }

  async function handleUpdateStatus(patch: {
    status?: UserStatus;
    customStatus?: string | null;
    notificationSounds?: boolean;
  }) {
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/users/status', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      onUserUpdated(res.user);
      setShowStatusMenu(false);
    } catch {
      // Ignore.
    }
  }

  async function handleCreatePoll(payload: {
    question: string;
    options: string[];
    allowMultiple: boolean;
    durationHours: number | null;
  }) {
    const convId = activeConvIdRef.current;
    const chId = activeChannelIdRef.current;
    if (!convId && !chId) return;
    const url = convId ? `/api/conversations/${convId}/polls` : `/api/channels/${chId}/polls`;
    const res = await apiFetch<{ message: ChatMessage }>(url, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setMessages((prev) => mergeMessageIdempotent(prev, res.message));
    window.requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    });
  }

  async function handleVotePoll(pollId: number, optionId: number) {
    try {
      const res = await apiFetch<{ poll: ChatMessage['poll'] }>(`/api/polls/${pollId}/vote`, {
        method: 'POST',
        body: JSON.stringify({ optionId }),
      });
      if (res.poll) {
        setMessages((prev) =>
          prev.map((m) => (m.pollId === pollId ? { ...m, poll: res.poll } : m)),
        );
      }
    } catch {
      // Ignore.
    }
  }

  async function handleRunSearch(q: string) {
    setSearchQuery(q);
    if (q.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const convId = activeConvIdRef.current;
    const chId = activeChannelIdRef.current;
    if (!convId && !chId) return;
    setSearching(true);
    try {
      const qs = convId
        ? `conversationId=${convId}&q=${encodeURIComponent(q.trim())}`
        : `channelId=${chId}&q=${encodeURIComponent(q.trim())}`;
      const res = await apiFetch<{ results: ChatMessage[] }>(`/api/search/messages?${qs}`);
      setSearchResults(res.results);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  }

  async function handleToggleVoiceNote() {
    if (recordingAudio && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recTimerRef.current) window.clearInterval(recTimerRef.current);
        setRecordingAudio(false);
        setRecordingSeconds(0);
        const blob = new Blob(recChunksRef.current, { type: mime || 'audio/webm' });
        if (blob.size < 400) return;
        const file = new File([blob], `nota-voz-${Date.now()}.weba`, {
          type: 'audio/webm',
        });
        setUploadingMedia(true);
        try {
          const up = await uploadMediaFile(file);
          void sendMessage({
            body: '',
            attachment: { url: up.url, type: 'audio', name: 'Nota de voz' },
          });
        } catch (err) {
          setGlobalError(err instanceof Error ? err.message : 'No se pudo subir la nota de voz.');
        } finally {
          setUploadingMedia(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingAudio(true);
      setRecordingSeconds(0);
      recTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setGlobalError('Permite el micrófono para grabar notas de voz.');
    }
  }

  async function handleDeleteChannel(channelId: number) {
    if (!activeServer) return;
    try {
      await apiFetch(`/api/servers/${activeServer.id}/channels/${channelId}`, {
        method: 'DELETE',
      });
      await loadServerDetail(activeServer.id);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'No se pudo borrar el canal.');
    }
  }

  async function handleLeaveGroup() {
    if (!activeConversation?.isGroup) return;
    try {
      await apiFetch(`/api/groups/${activeConversation.id}/members/me`, {
        method: 'DELETE',
      });
      setActiveConversationId(null);
      void loadConversations();
    } catch {
      // Ignore.
    }
  }

  async function handleCopyInvite() {
    if (!activeServer) return;
    try {
      await navigator.clipboard.writeText(activeServer.inviteCode);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      // Fallback silent.
    }
  }

  async function handleCopyMyHandle() {
    if (!currentUser.username) return;
    try {
      await navigator.clipboard.writeText(`@${currentUser.username}`);
      setCopiedMyHandle(true);
      window.setTimeout(() => setCopiedMyHandle(false), 1600);
    } catch {
      // Ignore.
    }
  }

  async function handleLoadOlder() {
    const convId = activeConvIdRef.current;
    const chId = activeChannelIdRef.current;
    const firstReal = messages.find((m) => m.id > 0);
    if (!firstReal || loadingOlder || (!convId && !chId)) return;
    setLoadingOlder(true);
    try {
      const url = convId
        ? `/api/conversations/${convId}/messages?beforeId=${firstReal.id}`
        : `/api/channels/${chId}/messages?beforeId=${firstReal.id}`;
      const res = await apiFetch<{ messages: ChatMessage[]; hasMore: boolean }>(url);
      setMessages((prev) => [...res.messages, ...prev]);
      setHasMoreMessages(res.hasMore);
    } finally {
      setLoadingOlder(false);
    }
  }

  const filteredConversations = useMemo(() => {
    const q = filterQuery.trim().replace(/^@+/, '').toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => {
      if (c.isGroup) return (c.name || '').toLowerCase().includes(q);
      const name = (c.peer?.displayName || '').toLowerCase();
      const handle = (c.peer?.username || '').toLowerCase();
      return name.includes(q) || handle.includes(q);
    });
  }, [conversations, filterQuery]);

  const groupedServerChannels = useMemo(() => {
    if (!activeServer) return [];
    const map = new Map<string, ChannelSummary[]>();
    for (const ch of activeServer.channels) {
      const cat = ch.category || 'Texto';
      map.set(cat, [...(map.get(cat) || []), ch]);
    }
    return Array.from(map.entries());
  }, [activeServer]);

  const activeTypingText = useMemo(() => {
    const key = activeConversation
      ? `c:${activeConversation.id}`
      : activeChannel
        ? `ch:${activeChannel.id}`
        : '';
    const entry = key ? typingLabelMap[key] : undefined;
    if (!entry || entry.expiresAt <= Date.now()) return null;
    const action = entry.text?.trim() || 'está escribiendo';
    return `${entry.name} ${action}...`;
  }, [activeConversation, activeChannel, typingLabelMap]);

  const onlineMembers = useMemo(
    () => activeServer?.members.filter((m) => m.user.online) ?? [],
    [activeServer],
  );
  const offlineMembers = useMemo(
    () => activeServer?.members.filter((m) => !m.user.online) ?? [],
    [activeServer],
  );

  const mobileShowingChat =
    (activeServerId === null && activeConversationId !== null) ||
    (activeServerId !== null && activeChannelId !== null);

  return (
    <div className="vc-app-root flex h-dvh w-full overflow-hidden hilo-main">
      {/* 1. Far-left Server Rail (Discord-style!) */}
      <nav
        aria-label="Servidores"
        className={`${
          mobileShowingChat ? 'hidden md:flex' : 'flex'
        } vc-rail h-full w-[68px] shrink-0 flex-col items-center gap-2 border-r hilo-rail py-3 overflow-y-auto chat-scroll`}
      >
        {/* Home (DMs & Groups) */}
        <button
          type="button"
          onClick={() => setActiveServerId(null)}
          title="Mensajes directos y grupos"
          className={`relative flex h-12 w-12 items-center justify-center transition-all ${
            activeServerId === null
              ? 'rounded-2xl bg-[#0F766E] text-white'
              : 'rounded-[24px] bg-white dark:bg-[#313338] text-[#0F766E] dark:text-[#2DD4BF] hover:rounded-2xl hover:bg-[#0F766E] hover:text-white'
          }`}
        >
          {activeServerId === null && (
            <span className="absolute -left-2.5 h-8 w-1 rounded-r-full bg-[#0F766E] dark:bg-[#F2F3F5]" />
          )}
          <MessageSquare className="h-5 w-5" />
        </button>

        <div className="h-0.5 w-8 rounded-full bg-[#D1D5DB] dark:bg-[#35373C]" />

        {/* Server icons */}
        {servers.map((srv) => {
          const isActive = activeServerId === srv.id;
          return (
            <button
              key={srv.id}
              type="button"
              onClick={() => setActiveServerId(srv.id)}
              title={srv.name}
              className={`relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden font-display text-sm font-bold transition-all ${
                isActive
                  ? 'rounded-2xl bg-[#0F766E] text-white'
                  : 'rounded-[24px] bg-white dark:bg-[#313338] text-[#111827] dark:text-[#DBDEE1] hover:rounded-2xl hover:bg-[#0F766E] hover:text-white'
              }`}
            >
              {isActive && (
                <span className="absolute -left-2.5 h-8 w-1 rounded-r-full bg-[#0F766E] dark:bg-[#F2F3F5]" />
              )}
              <ServerIconImg
                src={srv.iconUrl}
                name={srv.name}
                className="h-full w-full object-cover"
              />
            </button>
          );
        })}

        {/* Add / Join Server */}
        <button
          type="button"
          onClick={() => setServerModalMode('create-or-join')}
          title="Crear o unirse a un servidor"
          aria-label="Crear o unirse a un servidor"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[24px] bg-white dark:bg-[#313338] text-[#16A34A] transition-all hover:rounded-2xl hover:bg-[#16A34A] hover:text-white"
        >
          <Plus className="h-5 w-5" />
        </button>
      </nav>

      {/* 2. Secondary Sidebar: DMs/Groups OR Server Channels */}
      <aside
        className={`${
          mobileShowingChat ? 'hidden md:flex' : 'flex'
        } vc-sidebar h-full min-w-0 flex-1 md:flex-none md:w-[252px] shrink-0 flex-col border-r hilo-sidebar`}
      >
        {activeServerId === null ? (
          /* Home: DMs & Groups */
          <>
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#E5E7EB] dark:border-[#1E1F22] px-3.5">
              <span className="font-display text-sm font-bold tracking-tight">
                Hilo · Chats
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowNewDm(true)}
                  title="Nuevo mensaje directo"
                  aria-label="Nuevo DM"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] dark:text-[#B5BAC1] hover:bg-[#F3F4F6] dark:hover:bg-[#35373C] hover:text-[#111827] dark:hover:text-white"
                >
                  <UserPlus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setGroupModalMode('create')}
                  title="Crear grupo (estilo WhatsApp)"
                  aria-label="Nuevo grupo"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] dark:text-[#B5BAC1] hover:bg-[#F3F4F6] dark:hover:bg-[#35373C] hover:text-[#111827] dark:hover:text-white"
                >
                  <Users className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="px-3 pt-3 pb-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#949BA4]" />
                <input
                  type="text"
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  placeholder="Filtrar chats..."
                  className="h-9 w-full rounded-lg bg-[#F3F4F6] dark:bg-[#1E1F22] pl-8 pr-2.5 text-xs text-[#111827] dark:text-[#F2F3F5] placeholder:text-[#949BA4] focus:outline-none"
                />
              </div>
            </div>

            <div className="chat-scroll flex-1 overflow-y-auto px-2 pb-2">
              {loadingConversations ? (
                <div className="space-y-2 p-2">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-12 animate-pulse rounded-lg bg-[#F3F4F6] dark:bg-[#35373C]" />
                  ))}
                </div>
              ) : filteredConversations.length === 0 ? (
                <div className="px-3 py-10 text-center">
                  <p className="text-xs font-semibold">Sin chats todavía</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#6B7280] dark:text-[#949BA4]">
                    Busca un amigo real, crea un grupo o pulsa + en la barra izquierda para crear un servidor.
                  </p>
                  <div className="mt-3 flex flex-col gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowNewDm(true)}
                      className="h-9 rounded-lg bg-[#0F766E] px-3 text-xs font-semibold text-white hover:bg-[#115E59]"
                    >
                      Buscar amigos
                    </button>
                    {currentUser.username && (
                      <button
                        type="button"
                        onClick={() => void handleCopyMyHandle()}
                        className="inline-flex h-8 items-center justify-center gap-1 text-[11px] text-[#6B7280] dark:text-[#B5BAC1] hover:text-[#111827] dark:hover:text-white"
                      >
                        {copiedMyHandle ? <Check className="h-3 w-3 text-[#22C55E]" /> : <Copy className="h-3 w-3" />}
                        <span>@{currentUser.username}</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <ul className="space-y-0.5">
                  {filteredConversations.map((conv) => {
                    const selected = conv.id === activeConversationId;
                    const title = conv.isGroup
                      ? conv.name || 'Grupo'
                      : conv.peer?.displayName || conv.peer?.username || 'Chat';
                    const avatarSrc = conv.isGroup ? conv.iconUrl : conv.peer?.avatarUrl;
                    const typing = typingLabelMap[`c:${conv.id}`];

                    return (
                      <li key={conv.id}>
                        <button
                          type="button"
                          onClick={() => setActiveConversationId(conv.id)}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors ${
                            selected
                              ? 'bg-[#E5E7EB] dark:bg-[#404249] text-[#111827] dark:text-white'
                              : 'text-[#374151] dark:text-[#949BA4] hover:bg-[#F3F4F6] dark:hover:bg-[#35373C] hover:text-[#111827] dark:hover:text-[#DBDEE1]'
                          }`}
                        >
                          <Avatar
                            src={avatarSrc}
                            name={title}
                            size="sm"
                            online={conv.isGroup ? false : conv.peer?.online}
                            showPresence={!conv.isGroup}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-1.5">
                              <span className="truncate text-sm font-medium">
                                {title}
                              </span>
                              <span className="shrink-0 font-mono text-[10px] text-[#949BA4] tabular-nums">
                                {formatListTime(conv.lastMessageAt)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="truncate text-[11px] text-[#6B7280] dark:text-[#949BA4]">
                                {typing
                                  ? 'Escribiendo...'
                                  : conv.lastMessagePreview ||
                                    (conv.isGroup
                                      ? `${conv.memberCount} miembros`
                                      : `@${conv.peer?.username}`)}
                              </span>
                              {conv.unreadCount > 0 && (
                                <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#0F766E] px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                                  {conv.unreadCount}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        ) : (
          /* Server Channels Sidebar */
          <>
            <div className="relative shrink-0 border-b border-[#E5E7EB] dark:border-[#1E1F22]">
              {activeServer?.bannerUrl && (
                <div className="h-20 w-full overflow-hidden">
                  <img
                    src={activeServer.bannerUrl}
                    alt=""
                    onError={(e) => {
                      (e.currentTarget.parentElement as HTMLElement | null)?.classList.add('hidden');
                    }}
                    className="h-full w-full object-cover"
                  />
                </div>
              )}
              <div className="flex h-14 items-center justify-between gap-2 px-3.5">
                <h2 className="truncate font-display text-sm font-bold">
                  {activeServer?.name || 'Cargando...'}
                </h2>
                <div className="flex items-center gap-0.5 shrink-0">
                  {activeServer && (
                    <button
                      type="button"
                      onClick={() => void handleCopyInvite()}
                      title={`Copiar código: ${activeServer.inviteCode}`}
                      aria-label="Copiar código de invitación"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] dark:text-[#B5BAC1] hover:bg-[#F3F4F6] dark:hover:bg-[#35373C]"
                    >
                      {copiedInvite ? <Check className="h-4 w-4 text-[#22C55E]" /> : <UserPlus className="h-4 w-4" />}
                    </button>
                  )}
                  {isServerAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => setServerModalMode('create-channel')}
                        title="Crear canal"
                        aria-label="Crear canal"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] dark:text-[#B5BAC1] hover:bg-[#F3F4F6] dark:hover:bg-[#35373C]"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setServerModalMode('settings')}
                        title="Ajustes del servidor"
                        aria-label="Ajustes del servidor"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] dark:text-[#B5BAC1] hover:bg-[#F3F4F6] dark:hover:bg-[#35373C]"
                      >
                        <Settings className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="chat-scroll flex-1 overflow-y-auto px-2 py-3 space-y-4">
              {groupedServerChannels.map(([category, chs]) => (
                <div key={category}>
                  <div className="mb-1 flex items-center justify-between px-2">
                    <span className="text-[11px] font-bold tracking-wide text-[#6B7280] dark:text-[#949BA4]">
                      {category}
                    </span>
                  </div>
                  <ul className="space-y-0.5">
                    {chs.map((ch) => {
                      const isVoice = ch.type === 'voice';
                      const isSelected = !isVoice && activeChannelId === ch.id;
                      const voiceUsers = isVoice ? voiceByRoom[`channel:${ch.id}`] || [] : [];

                      return (
                        <li key={ch.id}>
                          <div className="group flex items-center">
                            <button
                              type="button"
                              onClick={() => {
                                if (isVoice) void handleJoinVoiceChannel(ch);
                                else setActiveChannelId(ch.id);
                              }}
                              className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors ${
                                isSelected
                                  ? 'bg-[#E5E7EB] dark:bg-[#404249] font-medium text-[#111827] dark:text-white'
                                  : 'text-[#4B5563] dark:text-[#949BA4] hover:bg-[#F3F4F6] dark:hover:bg-[#35373C] hover:text-[#111827] dark:hover:text-[#DBDEE1]'
                              }`}
                            >
                              {channelIcon(ch.type, 'h-4 w-4 shrink-0 opacity-80')}
                              <span className="truncate">{ch.name}</span>
                            </button>
                            {isServerAdmin && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteChannel(ch.id)}
                                title="Borrar canal"
                                className="hidden h-6 w-6 shrink-0 items-center justify-center rounded text-[#949BA4] hover:text-[#EF4444] group-hover:flex"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>

                          {/* Connected users under Voice channel */}
                          {isVoice && voiceUsers.length > 0 && (
                            <ul className="ml-6 mt-1 space-y-1">
                              {voiceUsers.map((vp) => (
                                <li
                                  key={vp.userId}
                                  className="flex items-center gap-2 py-0.5 text-xs text-[#374151] dark:text-[#DBDEE1]"
                                >
                                  <Avatar
                                    src={vp.avatarUrl}
                                    name={vp.displayName || vp.username}
                                    size="xs"
                                  />
                                  <span className="truncate flex-1">
                                    {vp.displayName || vp.username}
                                  </span>
                                  {vp.muted && <MicOff className="h-3 w-3 text-[#EF4444]" />}
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Active WebRTC Voice / Video / Screen Share Dock */}
        {joinedVoice && (
          <VoiceRoomBar
            roomKey={joinedVoice.roomKey}
            label={joinedVoice.label}
            sublabel={joinedVoice.sublabel}
            initialWithVideo={joinedVoice.withVideo}
            currentUserId={currentUser.id}
            participants={voiceByRoom[joinedVoice.roomKey] || []}
            incomingSignal={incomingVoiceSignal}
            onSignalConsumed={() => setIncomingVoiceSignal(null)}
            onLeave={() => void handleLeaveVoice()}
          />
        )}

        {/* User Profile Bar + Status Popover (matching Fotos 3 & 4!) */}
        <div className="vc-userbar relative flex shrink-0 items-center justify-between gap-1 border-t border-[var(--hilo-border)] bg-[var(--hilo-panel)] px-2.5 py-2">
          {showStatusMenu && (
            <div className="absolute bottom-full left-2 right-2 z-50 mb-2 overflow-hidden rounded-2xl border border-white/15 bg-[#1E1F22] p-1.5 text-[#F2F3F5] shadow-2xl">
              {USER_STATUS_OPTIONS.map((opt) => {
                const active = (currentUser.status || 'online') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => void handleUpdateStatus({ status: opt.id })}
                    className={`flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                      active ? 'bg-[#35373C]' : 'hover:bg-white/5'
                    }`}
                  >
                    <span
                      className="mt-1 h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: opt.color }}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold">{opt.label}</p>
                      <p className="text-[10px] text-[#949BA4] leading-snug">
                        {opt.description}
                      </p>
                    </div>
                  </button>
                );
              })}

              <div className="my-1 h-px bg-white/10" />

              <button
                type="button"
                onClick={() =>
                  void handleUpdateStatus({
                    notificationSounds: !currentUser.notificationSounds,
                  })
                }
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs hover:bg-white/5"
              >
                {currentUser.notificationSounds ? (
                  <Bell className="h-4 w-4 text-[#FBBF24]" />
                ) : (
                  <BellOff className="h-4 w-4 text-[#949BA4]" />
                )}
                <div>
                  <p className="font-semibold">Sonidos de notificación</p>
                  <p className="text-[10px] text-[#949BA4]">
                    {currentUser.notificationSounds ? 'Activados' : 'Silenciados'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowStatusMenu(false);
                  setProfileCard({
                    id: currentUser.id,
                    username: currentUser.username || 'yo',
                    displayName: currentUser.displayName,
                    avatarUrl: currentUser.avatarUrl,
                    bannerUrl: currentUser.bannerUrl,
                    bannerColor: currentUser.bannerColor,
                    bio: currentUser.bio,
                    status: currentUser.status,
                    customStatus: currentUser.customStatus,
                    socialLinks: currentUser.socialLinks,
                    profileDecor: currentUser.profileDecor,
                    online: true,
                  });
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold hover:bg-white/5"
              >
                <UserIcon className="h-4 w-4 text-[#B5BAC1]" />
                <span>Ver mi perfil</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowStatusMenu(false);
                  void onLogout();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-[#F87171] hover:bg-red-500/10"
              >
                <LogOut className="h-4 w-4" />
                <span>Cambiar o añadir cuenta</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowStatusMenu((v) => !v)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1 text-left hover:bg-black/5 dark:hover:bg-white/5"
          >
            <Avatar
              src={currentUser.avatarUrl}
              name={currentUser.displayName || currentUser.username || 'Yo'}
              size="sm"
              online={currentUser.status !== 'invisible'}
              status={currentUser.status || 'online'}
              showPresence
              frameId={currentUser.profileDecor?.avatarFrame}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold leading-tight">
                {currentUser.displayName || currentUser.username}
              </p>
              <p className="truncate text-[10px] text-[var(--hilo-muted)]">
                {currentUser.customStatus ||
                  USER_STATUS_OPTIONS.find((s) => s.id === (currentUser.status || 'online'))
                    ?.label ||
                  'En línea'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setShowSendIdea(true)}
            title="Enviar idea al creador (@mellamowey)"
            aria-label="Enviar idea al creador"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--hilo-muted)] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#FBBF24]"
          >
            <Lightbulb className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setThemeModalTab('themes')}
            title="Temas de color y Vencord gratis"
            aria-label="Temas de color"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--hilo-muted)] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[var(--hilo-text)]"
          >
            <Palette className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setThemeModalTab('download')}
            title="Descargar / compilar .exe y app móvil"
            aria-label="Descargar app"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--hilo-muted)] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[var(--hilo-text)]"
          >
            <Download className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowEditProfile(true)}
            title="Editar y decorar perfil"
            aria-label="Editar perfil"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--hilo-muted)] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[var(--hilo-text)]"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </aside>

      {/* 3. Main Chat Area */}
      <main
        className={`${
          mobileShowingChat ? 'flex' : 'hidden md:flex'
        } vc-main h-full min-w-0 flex-1 flex-col hilo-main`}
      >
        {globalError && (
          <div className="flex items-center justify-between border-b border-[#FECACA] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#450A0A]/60 px-4 py-2 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">
            <span>{globalError}</span>
            <button
              type="button"
              onClick={() => setGlobalError(null)}
              className="font-semibold underline"
            >
              Cerrar
            </button>
          </div>
        )}

        {!hasActiveChat ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0F766E]/15 text-[#0F766E] dark:text-[#2DD4BF]">
              <MessageSquare className="h-7 w-7" />
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight">
              Bienvenido a Hilo
            </h1>
            <p className="mt-2 max-w-sm text-sm text-[#6B7280] dark:text-[#949BA4]">
              Abre un DM, crea un grupo estilo WhatsApp o arma tu propio servidor con canales de texto, anuncios, información y voz.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowNewDm(true)}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#0F766E] px-4 text-sm font-semibold text-white hover:bg-[#115E59]"
              >
                <UserPlus className="h-4 w-4" />
                <span>Nuevo DM</span>
              </button>
              <button
                type="button"
                onClick={() => setGroupModalMode('create')}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#D1D5DB] dark:border-[#4E5058] bg-white dark:bg-[#2B2D31] px-4 text-sm font-semibold hover:bg-[#F3F4F6] dark:hover:bg-[#35373C]"
              >
                <Users className="h-4 w-4" />
                <span>Crear grupo</span>
              </button>
              <button
                type="button"
                onClick={() => setServerModalMode('create-or-join')}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#D1D5DB] dark:border-[#4E5058] bg-white dark:bg-[#2B2D31] px-4 text-sm font-semibold hover:bg-[#F3F4F6] dark:hover:bg-[#35373C]"
              >
                <Plus className="h-4 w-4" />
                <span>Crear servidor</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Top Chat Header */}
            <header className="vc-header flex h-14 shrink-0 items-center gap-3 border-b hilo-sidebar px-3 sm:px-5">
              <button
                type="button"
                onClick={() => {
                  if (activeServerId !== null) setActiveChannelId(null);
                  else setActiveConversationId(null);
                }}
                aria-label="Volver"
                className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-[#F3F4F6] dark:hover:bg-[#35373C] md:hidden"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>

              {activeConversation && !activeConversation.isGroup && activeConversation.peer && (
                <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setProfileCard({
                        ...activeConversation.peer!,
                      })
                    }
                    className="flex min-w-0 items-center gap-2.5 text-left hover:opacity-90"
                  >
                    <Avatar
                      src={activeConversation.peer.avatarUrl}
                      name={activeConversation.peer.displayName || activeConversation.peer.username}
                      size="sm"
                      online={activeConversation.peer.online}
                      status={activeConversation.peer.status}
                      showPresence
                      frameId={activeConversation.peer.profileDecor?.avatarFrame}
                    />
                    <div className="min-w-0">
                      <h2 className="truncate font-display text-sm font-bold leading-tight">
                        {activeConversation.peer.displayName || activeConversation.peer.username}
                      </h2>
                      <p className="truncate text-[11px] text-[var(--hilo-muted)]">
                        {activeConversation.peer.customStatus ||
                          `@${activeConversation.peer.username}${activeConversation.peer.online ? ' · En línea' : ''}`}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleStartConversationCall(activeConversation, false)}
                      title="Llamada de voz"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--hilo-muted)] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#22C55E]"
                    >
                      <Phone className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleStartConversationCall(activeConversation, true)}
                      title="Videollamada"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--hilo-muted)] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#14B8A6]"
                    >
                      <Video className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSearch((v) => !v)}
                      title="Buscar mensajes"
                      className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                        showSearch ? 'bg-[#14B8A6]/20 text-[#2DD4BF]' : 'text-[var(--hilo-muted)] hover:bg-black/5 dark:hover:bg-white/10'
                      }`}
                    >
                      <Search className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}

              {activeConversation && activeConversation.isGroup && (
                <>
                  <Avatar
                    src={activeConversation.iconUrl}
                    name={activeConversation.name || 'Grupo'}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-display text-sm font-bold leading-tight">
                      {activeConversation.name}
                    </h2>
                    <p className="truncate text-[11px] text-[var(--hilo-muted)]">
                      {activeConversation.memberCount} miembros
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleStartConversationCall(activeConversation, false)}
                    title="Llamada grupal"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--hilo-muted)] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#22C55E]"
                  >
                    <Phone className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleStartConversationCall(activeConversation, true)}
                    title="Videollamada grupal"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--hilo-muted)] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#14B8A6]"
                  >
                    <Video className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSearch((v) => !v)}
                    title="Buscar mensajes"
                    className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                      showSearch ? 'bg-[#14B8A6]/20 text-[#2DD4BF]' : 'text-[var(--hilo-muted)] hover:bg-black/5 dark:hover:bg-white/10'
                    }`}
                  >
                    <Search className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroupModalMode('manage')}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-black/5 dark:bg-white/10 px-2.5 text-xs font-medium hover:bg-black/10 dark:hover:bg-white/15"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Miembros</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLeaveGroup()}
                    title="Salir del grupo"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--hilo-muted)] hover:text-[#EF4444]"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </>
              )}

              {activeChannel && activeServer && (
                <>
                  <span className="text-[var(--hilo-muted)]">
                    {channelIcon(activeChannel.type, 'h-5 w-5')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h2 className="truncate font-display text-sm font-bold">
                        {activeChannel.name}
                      </h2>
                      {activeChannel.topic && (
                        <span className="hidden lg:inline truncate border-l border-white/15 pl-2 text-xs text-[var(--hilo-muted)]">
                          {activeChannel.topic}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSearch((v) => !v)}
                    title="Buscar mensajes en el canal"
                    className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                      showSearch ? 'bg-[#14B8A6]/20 text-[#2DD4BF]' : 'text-[var(--hilo-muted)] hover:bg-black/5 dark:hover:bg-white/10'
                    }`}
                  >
                    <Search className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowMembersList((v) => !v)}
                    title="Lista de miembros"
                    aria-label="Lista de miembros"
                    className={`hidden md:flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                      showMembersList
                        ? 'bg-black/10 dark:bg-white/15'
                        : 'text-[var(--hilo-muted)] hover:bg-black/5 dark:hover:bg-white/10'
                    }`}
                  >
                    <Users className="h-4 w-4" />
                  </button>
                </>
              )}
            </header>

            {/* Message Search Drawer */}
            {showSearch && (
              <div className="border-b border-white/10 bg-[var(--hilo-panel)] px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <Search className="h-4 w-4 text-[var(--hilo-muted)]" />
                  <input
                    type="text"
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => void handleRunSearch(e.target.value)}
                    placeholder="Buscar mensajes en este chat…"
                    className="h-8 flex-1 bg-transparent text-sm focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setShowSearch(false);
                      setSearchQuery('');
                      setSearchResults([]);
                    }}
                    className="text-[var(--hilo-muted)] hover:text-[var(--hilo-text)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {searching && (
                  <p className="mt-2 text-xs text-[var(--hilo-muted)]">Buscando…</p>
                )}
                {!searching && searchResults.length > 0 && (
                  <div className="mt-2 max-h-48 space-y-1 overflow-y-auto chat-scroll">
                    {searchResults.map((res) => (
                      <button
                        key={res.id}
                        type="button"
                        onClick={() => {
                          handleJumpToMessage(res.id);
                          setShowSearch(false);
                        }}
                        className="flex w-full items-start gap-2 rounded-lg bg-black/5 dark:bg-white/5 px-2.5 py-1.5 text-left text-xs hover:bg-[#14B8A6]/15"
                      >
                        <strong className="shrink-0">
                          {res.botName || res.sender.displayName || res.sender.username}:
                        </strong>
                        <span className="truncate opacity-85">{res.body}</span>
                      </button>
                    ))}
                  </div>
                )}
                {!searching && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
                  <p className="mt-2 text-xs text-[var(--hilo-muted)]">
                    Sin resultados para &quot;{searchQuery}&quot;.
                  </p>
                )}
              </div>
            )}

            {/* Message Feed */}
            <div className="chat-scroll flex-1 overflow-y-auto py-4">
              {loadingMessages ? (
                <div className="flex h-full items-center justify-center text-sm text-[#6B7280] dark:text-[#949BA4]">
                  Cargando mensajes...
                </div>
              ) : messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                  <p className="font-display text-base font-bold">
                    {activeChannel
                      ? `Bienvenido a #${activeChannel.name}`
                      : activeConversation?.isGroup
                        ? `Grupo "${activeConversation.name}"`
                        : `Inicio del chat con ${activeConversation?.peer?.displayName || activeConversation?.peer?.username}`}
                  </p>
                  <p className="mt-1 text-xs text-[#6B7280] dark:text-[#949BA4]">
                    {activeChannel?.topic || 'Envía el primer mensaje, GIF, video o emoji personalizado.'}
                  </p>
                </div>
              ) : (
                <div className="flex flex-col">
                  {hasMoreMessages && (
                    <div className="mb-3 flex justify-center">
                      <button
                        type="button"
                        disabled={loadingOlder}
                        onClick={() => void handleLoadOlder()}
                        className="rounded-lg border border-[#E5E7EB] dark:border-[#3F4147] bg-white dark:bg-[#2B2D31] px-3.5 py-1.5 text-xs font-medium hover:bg-[#F3F4F6] dark:hover:bg-[#35373C]"
                      >
                        {loadingOlder ? 'Cargando...' : 'Cargar mensajes anteriores'}
                      </button>
                    </div>
                  )}

                  {messages.map((msg, idx) => {
                    const prev = messages[idx - 1];
                    const showDate =
                      !prev ||
                      new Date(prev.createdAt).toDateString() !==
                        new Date(msg.createdAt).toDateString();
                    const within5Min =
                      prev &&
                      Math.abs(
                        new Date(msg.createdAt).getTime() -
                          new Date(prev.createdAt).getTime(),
                      ) <
                        5 * 60_000;
                    const compact =
                      !showDate &&
                      Boolean(prev) &&
                      prev!.senderId === msg.senderId &&
                      Boolean(within5Min) &&
                      !msg.replyTo;

                    const canDelete =
                      msg.senderId === currentUser.id || canManageMessages;
                    const authorMember = activeServer?.members.find(
                      (m) => m.userId === msg.senderId,
                    );

                    return (
                      <div key={msg.id > 0 ? msg.id : msg.clientMessageId}>
                        {showDate && (
                          <div className="my-4 flex items-center gap-3 px-4">
                            <div className="h-px flex-1 bg-black/10 dark:bg-white/10" />
                            <span className="text-[11px] font-semibold text-[var(--hilo-muted)]">
                              {formatDateDivider(msg.createdAt)}
                            </span>
                            <div className="h-px flex-1 bg-black/10 dark:bg-white/10" />
                          </div>
                        )}
                        <MessageItem
                          message={msg}
                          compact={compact}
                          isMine={msg.senderId === currentUser.id}
                          canDelete={canDelete}
                          showReadReceipt={Boolean(
                            activeConversation && !activeConversation.isGroup,
                          )}
                          currentUserId={currentUser.id}
                          currentUsername={currentUser.username}
                          authorColor={authorMember?.topRoleColor ?? null}
                          roles={activeServer?.roles ?? []}
                          customEmojis={customEmojis}
                          isHighlighted={highlightedMsgId === msg.id}
                          isFavGif={Boolean(
                            msg.attachmentUrl && favoriteGifUrls.has(msg.attachmentUrl),
                          )}
                          onReply={(m) => {
                            setReplyingTo(m);
                            textareaRef.current?.focus();
                          }}
                          onDelete={(id) => void handleDeleteMessage(id)}
                          onToggleReaction={(id, emoji) =>
                            void handleToggleReaction(id, emoji)
                          }
                          onVotePoll={(pollId, optionId) =>
                            void handleVotePoll(pollId, optionId)
                          }
                          onOpenReactionPicker={(id) => {
                            setReactionTargetMsgId(id);
                            setShowEmojiPicker(false);
                            setShowGifPicker(false);
                          }}
                          onJumpToMessage={handleJumpToMessage}
                          onOpenProfile={(p) => setProfileCard(p)}
                          onMentionClick={(uname) => {
                            const srvM = activeServer?.members.find(
                              (m) => m.user.username.toLowerCase() === uname,
                            );
                            if (srvM) {
                              setProfileCard({ ...srvM.user, role: srvM.role });
                              return;
                            }
                            if (activeConversation?.peer?.username.toLowerCase() === uname) {
                              setProfileCard({ ...activeConversation.peer });
                            }
                          }}
                          onOpenImage={(url) => setLightboxUrl(url)}
                          onToggleFavGif={(url, title) =>
                            void handleToggleFavGif(url, title)
                          }
                          onRetry={(m) =>
                            void sendMessage({
                              body: m.body,
                              attachment: m.attachmentUrl && m.attachmentType
                                ? {
                                    url: m.attachmentUrl,
                                    type: m.attachmentType,
                                    name: m.attachmentName || 'Archivo',
                                  }
                                : null,
                              existingClientId: m.clientMessageId || undefined,
                            })
                          }
                        />
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>

            {/* Typing Indicator */}
            <div className="h-5 px-5 text-[11px] font-medium text-[#6B7280] dark:text-[#949BA4]">
              {activeTypingText || ''}
            </div>

            {/* Composer */}
            <div className="relative shrink-0 px-3 pb-3 sm:px-4">
              {/* `@` Mention Autocomplete Popup (Foto 2!) */}
              {mentionAutocomplete.length > 0 && (
                <div className="mb-2 overflow-hidden rounded-xl border border-white/10 bg-[#232428] p-1.5 text-[#F2F3F5] shadow-2xl">
                  <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#949BA4]">
                    Menciones
                  </p>
                  {mentionAutocomplete.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => applyMentionAutocomplete(item.insert)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[#35373C]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {item.kind === 'everyone' ? (
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F97316] font-bold text-white">
                            @
                          </span>
                        ) : item.kind === 'role' ? (
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.color || '#14B8A6' }}
                          />
                        ) : (
                          <Avatar src={item.avatarUrl} name={item.label} size="xs" />
                        )}
                        <span
                          className="truncate font-semibold"
                          style={item.color ? { color: item.color } : undefined}
                        >
                          {item.label}
                        </span>
                      </div>
                      <span className="shrink-0 text-[11px] text-[#949BA4]">{item.sub}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Custom Emoji `:name` Autocomplete Popup */}
              {emojiAutocomplete.length > 0 && (
                <div className="mb-2 overflow-hidden rounded-xl border border-[#E5E7EB] dark:border-[#3F4147] bg-white dark:bg-[#2B2D31] p-1 shadow-xl">
                  {emojiAutocomplete.map((ce) => (
                    <button
                      key={ce.id}
                      type="button"
                      onClick={() => applyEmojiAutocomplete(ce)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-[#F3F4F6] dark:hover:bg-[#35373C]"
                    >
                      <CustomEmojiImg
                        src={ce.imageUrl}
                        shortcode={ce.shortcode}
                        className="h-6 w-6 object-contain"
                      />
                      <span className="font-mono font-semibold text-[#111827] dark:text-[#F2F3F5]">
                        {ce.shortcode}
                      </span>
                      <span className="text-[#6B7280] dark:text-[#949BA4]">
                        por @{ce.creatorUsername}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* Reaction Emoji Picker Popover */}
              {reactionTargetMsgId !== null && (
                <div className="absolute bottom-full right-4 z-40 mb-2">
                  <EmojiPicker
                    customEmojis={customEmojis}
                    currentUserId={currentUser.id}
                    mode="react"
                    onSelectUnicode={(emoji) => {
                      void handleToggleReaction(reactionTargetMsgId, emoji);
                      setReactionTargetMsgId(null);
                    }}
                    onSelectCustom={(ce) => {
                      void handleToggleReaction(reactionTargetMsgId, `custom:${ce.id}`);
                      setReactionTargetMsgId(null);
                    }}
                    onEmojiCreated={() => void loadEmojis()}
                    onEmojiDeleted={() => void loadEmojis()}
                    onClose={() => setReactionTargetMsgId(null)}
                  />
                </div>
              )}

              {/* Composer Emoji Picker Popover */}
              {showEmojiPicker && (
                <div className="absolute bottom-full right-4 z-40 mb-2">
                  <EmojiPicker
                    customEmojis={customEmojis}
                    currentUserId={currentUser.id}
                    mode="insert"
                    onSelectUnicode={(emoji) => insertTextIntoComposer(emoji)}
                    onSelectCustom={(ce) => insertTextIntoComposer(`${ce.shortcode} `)}
                    onEmojiCreated={() => void loadEmojis()}
                    onEmojiDeleted={() => void loadEmojis()}
                    onClose={() => setShowEmojiPicker(false)}
                  />
                </div>
              )}

              {/* GIF Picker Popover */}
              {showGifPicker && (
                <div className="absolute bottom-full right-4 z-40 mb-2">
                  <GifPicker
                    onSelectGif={(gif) =>
                      void sendMessage({
                        body: '',
                        attachment: { url: gif.url, type: 'gif', name: gif.title },
                        replyTo: replyingTo,
                      }).then(() => setReplyingTo(null))
                    }
                    onClose={() => setShowGifPicker(false)}
                  />
                </div>
              )}

              {!canPostInActiveChannel ? (
                <div className="flex h-11 items-center justify-center rounded-xl bg-[#E5E7EB] dark:bg-[#2B2D31] text-xs font-medium text-[#6B7280] dark:text-[#949BA4]">
                  Solo el propietario o admins pueden publicar en este canal.
                </div>
              ) : (
                <form
                  onSubmit={handleComposerSubmit}
                  className="vc-composer overflow-hidden rounded-xl border border-[#D1D5DB] dark:border-[#1E1F22] bg-white dark:bg-[#383A40]"
                >
                  {/* Reply Preview Bar */}
                  {replyingTo && (
                    <div className="flex items-center justify-between border-b border-[#E5E7EB] dark:border-[#2B2D31] bg-[#F3F4F6] dark:bg-[#2B2D31] px-3 py-1.5 text-xs">
                      <span className="truncate text-[#6B7280] dark:text-[#B5BAC1]">
                        Respondiendo a{' '}
                        <strong className="text-[#111827] dark:text-white">
                          {replyingTo.sender.displayName || replyingTo.sender.username}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setReplyingTo(null)}
                        aria-label="Cancelar respuesta"
                        className="flex h-6 w-6 items-center justify-center rounded text-[#6B7280] dark:text-[#949BA4] hover:text-[#111827] dark:hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Pending Uploaded Attachment Preview */}
                  {pendingAttachment && (
                    <div className="flex items-center gap-3 border-b border-[#E5E7EB] dark:border-[#2B2D31] p-2.5">
                      {pendingAttachment.type === 'video' ? (
                        <video
                          src={pendingAttachment.url}
                          className="h-16 w-24 rounded-lg bg-black object-cover"
                        />
                      ) : (
                        <img
                          src={pendingAttachment.url}
                          alt={pendingAttachment.name}
                          className="h-16 w-16 rounded-lg object-cover"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold">
                          {pendingAttachment.name}
                        </p>
                        <p className="text-[11px] uppercase text-[#6B7280] dark:text-[#949BA4]">
                          {pendingAttachment.type}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingAttachment(null)}
                        aria-label="Quitar archivo"
                        className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[#F3F4F6] dark:hover:bg-[#404249]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  <div className="flex items-end gap-1 px-2 py-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingMedia}
                      title="Subir imagen, GIF, video o audio"
                      aria-label="Subir archivo"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--hilo-muted)] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[var(--hilo-text)] disabled:opacity-50"
                    >
                      <Paperclip className="h-4.5 w-4.5" />
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,video/*,audio/*,.mkv,.mov,.m4v,.m4a,.ogg,.weba,.flac,.aac"
                      onChange={handleFileUpload}
                      className="hidden"
                    />

                    <button
                      type="button"
                      onClick={() => setShowPollModal(true)}
                      title="Crear encuesta"
                      aria-label="Crear encuesta"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--hilo-muted)] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#F97316]"
                    >
                      <BarChart3 className="h-4.5 w-4.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleToggleVoiceNote()}
                      title={recordingAudio ? 'Detener y enviar audio' : 'Grabar nota de voz'}
                      aria-label="Nota de voz"
                      className={`flex h-9 shrink-0 items-center justify-center gap-1 rounded-lg px-2 transition-colors ${
                        recordingAudio
                          ? 'bg-red-500 text-white animate-pulse'
                          : 'text-[var(--hilo-muted)] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#14B8A6]'
                      }`}
                    >
                      {recordingAudio ? (
                        <>
                          <Square className="h-3.5 w-3.5 fill-current" />
                          <span className="font-mono text-[11px]">{recordingSeconds}s</span>
                        </>
                      ) : (
                        <Mic className="h-4.5 w-4.5" />
                      )}
                    </button>

                    <textarea
                      ref={textareaRef}
                      rows={1}
                      value={draft}
                      onChange={(e) => handleDraftChange(e.target.value)}
                      onKeyDown={handleComposerKeyDown}
                      placeholder={
                        uploadingMedia
                          ? 'Subiendo archivo...'
                          : activeChannel
                            ? `Escribir en #${activeChannel.name} (admite Markdown, @menciones, :emojis:)`
                            : activeConversation?.isGroup
                              ? `Escribir en ${activeConversation.name}`
                              : `Mensaje a @${activeConversation?.peer?.username}`
                      }
                      maxLength={2000}
                      className="chat-scroll max-h-[132px] min-h-[36px] flex-1 resize-none bg-transparent px-1.5 py-1.5 text-[15px] leading-snug text-[var(--hilo-text)] placeholder:text-[var(--hilo-muted)] focus:outline-none"
                    />

                    <button
                      type="button"
                      onClick={() => {
                        setShowGifPicker((v) => !v);
                        setShowEmojiPicker(false);
                        setReactionTargetMsgId(null);
                      }}
                      title="Buscar GIFs"
                      className={`flex h-9 shrink-0 items-center justify-center rounded-lg px-2 font-mono text-[11px] font-bold transition-colors ${
                        showGifPicker
                          ? 'bg-[#0F766E] text-white'
                          : 'text-[#6B7280] dark:text-[#B5BAC1] hover:bg-[#F3F4F6] dark:hover:bg-[#404249] hover:text-[#111827] dark:hover:text-white'
                      }`}
                    >
                      GIF
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowEmojiPicker((v) => !v);
                        setShowGifPicker(false);
                        setReactionTargetMsgId(null);
                      }}
                      title="Emojis y emojis personalizados"
                      aria-label="Abrir emojis"
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
                        showEmojiPicker
                          ? 'bg-[#0F766E] text-white'
                          : 'text-[#6B7280] dark:text-[#B5BAC1] hover:bg-[#F3F4F6] dark:hover:bg-[#404249] hover:text-[#111827] dark:hover:text-white'
                      }`}
                    >
                      <Smile className="h-5 w-5" />
                    </button>

                    <button
                      type="submit"
                      disabled={!draft.trim() && !pendingAttachment}
                      aria-label="Enviar"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0F766E] text-white transition-colors hover:bg-[#115E59] disabled:bg-transparent disabled:text-[#949BA4]"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </div>
                </form>
              )}
            </div>
          </>
        )}
      </main>

      {/* 4. Right Server Member List (Discord-style!) */}
      {activeServer && showMembersList && (
        <aside className="vc-members chat-scroll hidden lg:flex h-full w-[228px] shrink-0 flex-col overflow-y-auto border-l hilo-sidebar p-3">
          {onlineMembers.length > 0 && (
            <div className="mb-4">
              <p className="mb-2 px-1 text-[11px] font-bold text-[#6B7280] dark:text-[#949BA4]">
                En línea — {onlineMembers.length}
              </p>
              <ul className="space-y-0.5">
                {onlineMembers.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() =>
                        setProfileCard({ ...m.user, role: m.role })
                      }
                      className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-[#F3F4F6] dark:hover:bg-[#35373C]"
                    >
                      <Avatar
                        src={m.user.avatarUrl}
                        name={m.user.displayName || m.user.username}
                        size="sm"
                        online
                        showPresence
                      />
                      <span className="truncate text-sm font-medium">
                        {m.user.displayName || m.user.username}
                      </span>
                      {m.role === 'owner' && <Crown className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />}
                      {m.role === 'admin' && <Shield className="h-3.5 w-3.5 shrink-0 text-[#14B8A6]" />}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {offlineMembers.length > 0 && (
            <div>
              <p className="mb-2 px-1 text-[11px] font-bold text-[#6B7280] dark:text-[#949BA4]">
                Desconectados — {offlineMembers.length}
              </p>
              <ul className="space-y-0.5 opacity-60">
                {offlineMembers.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() =>
                        setProfileCard({ ...m.user, role: m.role })
                      }
                      className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-[#F3F4F6] dark:hover:bg-[#35373C]"
                    >
                      <Avatar
                        src={m.user.avatarUrl}
                        name={m.user.displayName || m.user.username}
                        size="sm"
                      />
                      <span className="truncate text-sm font-medium">
                        {m.user.displayName || m.user.username}
                      </span>
                      {m.role === 'owner' && <Crown className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />}
                      {m.role === 'admin' && <Shield className="h-3.5 w-3.5 shrink-0 text-[#14B8A6]" />}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      )}

      {/* Modals & Overlays */}
      {showNewDm && currentUser.username && (
        <NewChatModal
          currentUsername={currentUser.username}
          onClose={() => setShowNewDm(false)}
          onSelectUser={(peer) => handleStartDmByUserId(peer.id)}
        />
      )}

      {groupModalMode && (
        <GroupModal
          existingGroup={groupModalMode === 'manage' ? activeConversation : null}
          onClose={() => setGroupModalMode(null)}
          onDone={(conv) => {
            setConversations((prev) => {
              const exists = prev.some((c) => c.id === conv.id);
              return exists
                ? prev.map((c) => (c.id === conv.id ? conv : c))
                : [conv, ...prev];
            });
            setActiveServerId(null);
            setActiveConversationId(conv.id);
            setGroupModalMode(null);
          }}
        />
      )}

      {serverModalMode && (
        <ServerModal
          mode={serverModalMode}
          server={activeServer}
          discordBotTokenConfigured={discordBotTokenConfigured}
          onClose={() => setServerModalMode(null)}
          onServerReady={(srv) => {
            void loadServers();
            setActiveServer(srv);
            setActiveServerId(srv.id);
          }}
          onChannelCreated={(ch) => {
            if (activeServerId) void loadServerDetail(activeServerId);
            if (ch.type !== 'voice') setActiveChannelId(ch.id);
          }}
          onRefreshServer={loadServerDetail}
        />
      )}

      {showPollModal && (
        <PollModal
          onClose={() => setShowPollModal(false)}
          onCreate={handleCreatePoll}
        />
      )}

      {themeModalTab && (
        <ThemePickerModal
          currentThemeId={themeId}
          initialTab={themeModalTab}
          onSelectTheme={onChangeTheme}
          onClose={() => setThemeModalTab(null)}
        />
      )}

      {showSendIdea && (
        <SendIdeaModal
          onClose={() => setShowSendIdea(false)}
          onOpenDm={(conversationId) => {
            setActiveServerId(null);
            setActiveConversationId(conversationId);
            void loadConversations();
          }}
        />
      )}

      {incomingCall && (
        <div className="fixed right-4 top-4 z-50 w-72 overflow-hidden rounded-2xl border border-[#22C55E]/40 bg-[#1E1F22] p-4 text-white shadow-2xl">
          <div className="flex items-center gap-3">
            <Avatar
              src={incomingCall.fromUser.avatarUrl}
              name={incomingCall.fromUser.displayName || incomingCall.fromUser.username}
              size="md"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{incomingCall.chatName}</p>
              <p className="text-xs text-[#4ADE80]">
                {incomingCall.withVideo ? 'Videollamada entrante…' : 'Llamada de voz entrante…'}
              </p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setIncomingCall(null)}
              className="h-9 rounded-xl bg-red-500/20 text-xs font-semibold text-red-300 hover:bg-red-500/30"
            >
              Rechazar
            </button>
            <button
              type="button"
              onClick={() => void handleAcceptIncomingCall(incomingCall)}
              className="h-9 rounded-xl bg-[#22C55E] text-xs font-semibold text-white hover:bg-[#16A34A]"
            >
              Aceptar
            </button>
          </div>
        </div>
      )}

      {showEditProfile && (
        <ProfileSetupView
          user={currentUser}
          isEditing
          onSaved={(updated) => {
            onUserUpdated(updated);
            setShowEditProfile(false);
            if (activeServerId) void loadServerDetail(activeServerId);
          }}
          onCancel={() => setShowEditProfile(false)}
        />
      )}

      {profileCard && (
        <ProfilePopover
          profile={profileCard}
          isMe={profileCard.id === currentUser.id}
          onClose={() => setProfileCard(null)}
          onEditProfile={() => setShowEditProfile(true)}
          onStartDm={(uid) => void handleStartDmByUserId(uid)}
        />
      )}

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="Cerrar imagen"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Vista ampliada"
            referrerPolicy="no-referrer"
            className="max-h-[90vh] max-w-[92vw] rounded-xl object-contain"
          />
        </div>
      )}
    </div>
  );
}
