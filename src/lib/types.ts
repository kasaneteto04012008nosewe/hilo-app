export type UserStatus = 'online' | 'idle' | 'dnd' | 'invisible';

export interface SocialLink {
  platform: string;
  label: string;
  url: string;
}

export interface ProfileDecor {
  cardColor1?: string;
  cardColor2?: string;
  avatarFrame?: string;
  cardEffect?: string;
  stickers?: string[];
  badges?: string[];
  activityTitle?: string;
  activitySubtitle?: string;
  activityUrl?: string;
  activityLabel?: string;
}

export interface UserProfile {
  id: number;
  email: string;
  authProvider: 'email' | 'google' | 'github' | 'discord';
  emailVerified: boolean;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  bannerUrl: string | null;
  bannerColor: string;
  bio: string | null;
  status: UserStatus;
  customStatus: string | null;
  customTypingText: string | null;
  socialLinks: SocialLink[];
  profileDecor: ProfileDecor;
  notificationSounds: boolean;
  profileCompleted: boolean;
  online?: boolean;
  lastSeenAt: string;
  createdAt: string;
}

export interface PublicPeer {
  id: number;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bannerUrl: string | null;
  bannerColor: string;
  bio: string | null;
  status: UserStatus;
  customStatus: string | null;
  customTypingText: string | null;
  socialLinks: SocialLink[];
  profileDecor: ProfileDecor;
  online: boolean;
  lastSeenAt: string;
}

export interface CustomEmoji {
  id: number;
  creatorId: number;
  creatorUsername: string;
  name: string;
  shortcode: string; // ":name:" or ":creatorUsername_name:" when colliding
  altShortcode: string; // always ":creatorUsername_name:"
  hasCollision: boolean;
  imageUrl: string;
  animated: boolean;
  createdAt: string;
}

export interface FavoriteGif {
  id: number;
  url: string;
  previewUrl: string | null;
  title: string;
  createdAt: string;
}

export interface GifItem {
  id: string;
  url: string;
  previewUrl: string;
  title: string;
}

export interface ReactionSummary {
  emoji: string; // unicode emoji OR "custom:<id>"
  count: number;
  userIds: number[];
}

export interface PollOptionSummary {
  id: number;
  text: string;
  position: number;
  votes: number;
  userIds: number[];
}

export interface PollSummary {
  id: number;
  question: string;
  allowMultiple: boolean;
  expiresAt: string | null;
  totalVotes: number;
  options: PollOptionSummary[];
  closed: boolean;
}

export interface MessageSender {
  id: number;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bannerUrl: string | null;
  bannerColor: string;
  bio: string | null;
  status?: UserStatus;
  customStatus?: string | null;
  socialLinks?: SocialLink[];
  profileDecor?: ProfileDecor;
}

export interface MessageReplyPreview {
  id: number;
  senderId: number;
  senderName: string;
  senderAvatarUrl: string | null;
  body: string;
  attachmentType: 'image' | 'gif' | 'video' | 'audio' | null;
  deleted?: boolean;
}

export type AttachmentType = 'image' | 'gif' | 'video' | 'audio';

export interface ChatMessage {
  id: number;
  conversationId: number | null;
  channelId: number | null;
  senderId: number;
  sender: MessageSender;
  body: string;
  replyToId: number | null;
  replyTo: MessageReplyPreview | null;
  attachmentUrl: string | null;
  attachmentType: AttachmentType | null;
  attachmentName: string | null;
  pollId: number | null;
  poll: PollSummary | null;
  botName: string | null;
  botColor: string | null;
  botAvatar: string | null;
  clientMessageId: string | null;
  readAt: string | null;
  reactions: ReactionSummary[];
  createdAt: string;
  pending?: boolean;
  failed?: boolean;
}

export interface ConversationSummary {
  id: number;
  isGroup: boolean;
  name: string | null;
  iconUrl: string | null;
  ownerId: number | null;
  peer: PublicPeer | null; // null for groups
  memberCount: number;
  members: PublicPeer[];
  lastMessagePreview: string | null;
  lastMessageAt: string;
  lastMessageSenderId: number | null;
  unreadCount: number;
}

export type ChannelType = 'text' | 'info' | 'announcement' | 'voice';

export interface ChannelPermissionOverride {
  roleId: number;
  roleName?: string;
  roleColor?: string;
  allow: string[];
  deny: string[];
}

export interface ChannelSummary {
  id: number;
  serverId: number;
  name: string;
  topic: string | null;
  category: string;
  type: ChannelType;
  position: number;
  overrides?: ChannelPermissionOverride[];
}

export interface ServerRole {
  id: number;
  serverId: number;
  name: string;
  color: string;
  position: number;
  isDefault: boolean;
  mentionable: boolean;
  permissions: Record<string, boolean>;
}

export interface ServerMember {
  id: number;
  userId: number;
  role: 'owner' | 'admin' | 'member';
  roleIds: number[];
  topRoleColor: string | null;
  joinedAt: string;
  user: PublicPeer;
}

export interface ServerBotSummary {
  id: number;
  serverId: number;
  botKey: string;
  name: string;
  description: string;
  avatarColor: string;
  enabled: boolean;
  channelId: number | null;
  prefix: string;
  config: Record<string, unknown>;
  hasToken: boolean;
  createdAt: string;
}

export interface ServerSummary {
  id: number;
  name: string;
  description: string | null;
  iconUrl: string | null;
  bannerUrl: string | null;
  ownerId: number;
  inviteCode: string;
  myRole: 'owner' | 'admin' | 'member';
  memberCount: number;
  createdAt: string;
}

export interface ServerDetail extends ServerSummary {
  channels: ChannelSummary[];
  members: ServerMember[];
  roles: ServerRole[];
  bots: ServerBotSummary[];
  myPermissions: Record<string, boolean>;
}

export interface VoiceParticipant {
  userId: number;
  roomKey: string; // "channel:<id>" or "conv:<id>"
  channelId: number | null;
  conversationId: number | null;
  serverId: number | null;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  muted: boolean;
  deafened: boolean;
  camOn: boolean;
  screenOn: boolean;
}

export interface IncomingCallEvent {
  roomKey: string;
  conversationId: number;
  fromUser: {
    id: number;
    username: string;
    displayName: string | null;
    avatarUrl: string | null;
  };
  isGroup: boolean;
  chatName: string;
  withVideo: boolean;
}

export interface AppConfig {
  maxAccountsPerEmail: number;
  emailDeliveryConfigured: boolean;
  gifProvider: string | null;
  discordBotTokenConfigured?: boolean;
  githubLoginConfigured?: boolean;
  discordLoginConfigured?: boolean;
}

export type WsServerEvent =
  | { type: 'auth:ok'; userId: number }
  | { type: 'auth:error'; error: string }
  | {
      type: 'message:created';
      message: ChatMessage;
      conversationId: number | null;
      channelId: number | null;
    }
  | {
      type: 'message:deleted';
      messageId: number;
      conversationId: number | null;
      channelId: number | null;
    }
  | {
      type: 'reaction:updated';
      messageId: number;
      conversationId: number | null;
      channelId: number | null;
      reactions: ReactionSummary[];
    }
  | {
      type: 'poll:updated';
      poll: PollSummary;
      conversationId: number | null;
      channelId: number | null;
    }
  | {
      type: 'messages:read';
      conversationId: number;
      readerId: number;
      readAt: string;
    }
  | {
      type: 'typing:start';
      conversationId: number | null;
      channelId: number | null;
      userId: number;
      username: string;
      typingText?: string | null;
    }
  | {
      type: 'typing:stop';
      conversationId: number | null;
      channelId: number | null;
      userId: number;
    }
  | {
      type: 'presence:update';
      userId: number;
      online: boolean;
      status?: UserStatus;
      customStatus?: string | null;
      lastSeenAt: string;
    }
  | { type: 'emoji:created'; emoji: CustomEmoji }
  | { type: 'emoji:deleted'; emojiId: number }
  | { type: 'conversation:updated'; conversationId: number }
  | { type: 'server:updated'; serverId: number }
  | {
      type: 'voice:state';
      roomKey: string;
      serverId: number | null;
      channelId: number | null;
      conversationId: number | null;
      participants: VoiceParticipant[];
    }
  | {
      type: 'voice:signal';
      roomKey: string;
      fromUserId: number;
      signal: Record<string, unknown>;
    }
  | {
      type: 'call:ring';
      call: IncomingCallEvent;
    }
  | {
      type: 'call:ended';
      roomKey: string;
    };

export type WsClientEvent =
  | { type: 'auth'; token: string }
  | {
      type: 'typing:start';
      conversationId?: number | null;
      channelId?: number | null;
    }
  | {
      type: 'typing:stop';
      conversationId?: number | null;
      channelId?: number | null;
    };
