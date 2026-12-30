import {
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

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

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    firebaseUid: text('firebase_uid').unique(),
    email: text('email').notNull(),
    passwordHash: text('password_hash'),
    authProvider: text('auth_provider').notNull().default('email'), // 'email' | 'google'
    emailVerified: boolean('email_verified').notNull().default(false),
    username: text('username').unique(),
    displayName: text('display_name'),
    avatarUrl: text('avatar_url'),
    bannerUrl: text('banner_url'),
    bannerColor: text('banner_color').notNull().default('#0F766E'),
    bio: text('bio'),
    status: text('status').notNull().default('online'), // 'online' | 'idle' | 'dnd' | 'invisible'
    customStatus: text('custom_status'),
    customTypingText: text('custom_typing_text'),
    socialLinks: jsonb('social_links').$type<SocialLink[]>().notNull().default([]),
    profileDecor: jsonb('profile_decor').$type<ProfileDecor>().notNull().default({}),
    notificationSounds: boolean('notification_sounds').notNull().default(true),
    profileCompleted: boolean('profile_completed').notNull().default(false),
    lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('users_email_idx').on(table.email)],
);

export const verificationCodes = pgTable(
  'verification_codes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    email: text('email').notNull(),
    codeHash: text('code_hash').notNull(),
    purpose: text('purpose').notNull().default('email_verify'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    expiresAt: timestamp('expires_at').notNull(),
    consumedAt: timestamp('consumed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('verification_codes_user_idx').on(table.userId)],
);

export const sessions = pgTable(
  'sessions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('sessions_user_idx').on(table.userId)],
);

export const customEmojis = pgTable(
  'custom_emojis',
  {
    id: serial('id').primaryKey(),
    creatorId: integer('creator_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    imageUrl: text('image_url').notNull(),
    animated: boolean('animated').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('custom_emojis_creator_name_unique_idx').on(
      table.creatorId,
      table.name,
    ),
    index('custom_emojis_name_idx').on(table.name),
  ],
);

export const favoriteGifs = pgTable(
  'favorite_gifs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    url: text('url').notNull(),
    previewUrl: text('preview_url'),
    title: text('title').notNull().default('GIF'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('favorite_gifs_user_url_unique_idx').on(table.userId, table.url),
  ],
);

export const conversations = pgTable(
  'conversations',
  {
    id: serial('id').primaryKey(),
    userOneId: integer('user_one_id').references(() => users.id, {
      onDelete: 'cascade',
    }),
    userTwoId: integer('user_two_id').references(() => users.id, {
      onDelete: 'cascade',
    }),
    isGroup: boolean('is_group').notNull().default(false),
    name: text('name'),
    iconUrl: text('icon_url'),
    ownerId: integer('owner_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
    lastMessagePreview: text('last_message_preview'),
    lastMessageSenderId: integer('last_message_sender_id').references(
      () => users.id,
      { onDelete: 'set null' },
    ),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('conversations_pair_unique_idx').on(
      table.userOneId,
      table.userTwoId,
    ),
    index('conversations_user_one_idx').on(table.userOneId),
    index('conversations_user_two_idx').on(table.userTwoId),
  ],
);

export const conversationMembers = pgTable(
  'conversation_members',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id')
      .references(() => conversations.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('member'), // 'owner' | 'member'
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('conversation_members_unique_idx').on(
      table.conversationId,
      table.userId,
    ),
    index('conversation_members_user_idx').on(table.userId),
  ],
);

export const servers = pgTable(
  'servers',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description'),
    iconUrl: text('icon_url'),
    bannerUrl: text('banner_url'),
    ownerId: integer('owner_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    inviteCode: text('invite_code').notNull().unique(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('servers_owner_idx').on(table.ownerId)],
);

export const serverMembers = pgTable(
  'server_members',
  {
    id: serial('id').primaryKey(),
    serverId: integer('server_id')
      .references(() => servers.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('member'), // 'owner' | 'admin' | 'member'
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('server_members_unique_idx').on(table.serverId, table.userId),
    index('server_members_user_idx').on(table.userId),
  ],
);

export const serverRoles = pgTable(
  'server_roles',
  {
    id: serial('id').primaryKey(),
    serverId: integer('server_id')
      .references(() => servers.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    color: text('color').notNull().default(''),
    position: integer('position').notNull().default(0),
    isDefault: boolean('is_default').notNull().default(false), // @everyone
    mentionable: boolean('mentionable').notNull().default(true),
    permissions: jsonb('permissions').$type<Record<string, boolean>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('server_roles_server_idx').on(table.serverId)],
);

export const serverMemberRoles = pgTable(
  'server_member_roles',
  {
    id: serial('id').primaryKey(),
    serverId: integer('server_id')
      .references(() => servers.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    roleId: integer('role_id')
      .references(() => serverRoles.id, { onDelete: 'cascade' })
      .notNull(),
  },
  (table) => [
    uniqueIndex('server_member_roles_unique_idx').on(
      table.serverId,
      table.userId,
      table.roleId,
    ),
    index('server_member_roles_user_idx').on(table.serverId, table.userId),
  ],
);

export const serverBans = pgTable(
  'server_bans',
  {
    id: serial('id').primaryKey(),
    serverId: integer('server_id')
      .references(() => servers.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    bannedBy: integer('banned_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    reason: text('reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('server_bans_unique_idx').on(table.serverId, table.userId)],
);

export const channels = pgTable(
  'channels',
  {
    id: serial('id').primaryKey(),
    serverId: integer('server_id')
      .references(() => servers.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    topic: text('topic'),
    category: text('category').notNull().default('Texto'),
    type: text('type').notNull().default('text'), // 'text' | 'info' | 'announcement' | 'voice'
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('channels_server_idx').on(table.serverId)],
);

export const channelPermissions = pgTable(
  'channel_permissions',
  {
    id: serial('id').primaryKey(),
    channelId: integer('channel_id')
      .references(() => channels.id, { onDelete: 'cascade' })
      .notNull(),
    roleId: integer('role_id')
      .references(() => serverRoles.id, { onDelete: 'cascade' })
      .notNull(),
    allow: jsonb('allow').$type<string[]>().notNull().default([]),
    deny: jsonb('deny').$type<string[]>().notNull().default([]),
  },
  (table) => [
    uniqueIndex('channel_permissions_unique_idx').on(table.channelId, table.roleId),
    index('channel_permissions_channel_idx').on(table.channelId),
  ],
);

export const polls = pgTable(
  'polls',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id').references(() => conversations.id, {
      onDelete: 'cascade',
    }),
    channelId: integer('channel_id').references(() => channels.id, {
      onDelete: 'cascade',
    }),
    creatorId: integer('creator_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    question: text('question').notNull(),
    allowMultiple: boolean('allow_multiple').notNull().default(false),
    expiresAt: timestamp('expires_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('polls_conv_idx').on(table.conversationId),
    index('polls_channel_idx').on(table.channelId),
  ],
);

export const pollOptions = pgTable(
  'poll_options',
  {
    id: serial('id').primaryKey(),
    pollId: integer('poll_id')
      .references(() => polls.id, { onDelete: 'cascade' })
      .notNull(),
    text: text('text').notNull(),
    position: integer('position').notNull().default(0),
  },
  (table) => [index('poll_options_poll_idx').on(table.pollId)],
);

export const pollVotes = pgTable(
  'poll_votes',
  {
    id: serial('id').primaryKey(),
    pollId: integer('poll_id')
      .references(() => polls.id, { onDelete: 'cascade' })
      .notNull(),
    optionId: integer('option_id')
      .references(() => pollOptions.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('poll_votes_unique_idx').on(table.pollId, table.optionId, table.userId),
    index('poll_votes_poll_idx').on(table.pollId),
  ],
);

export const messages = pgTable(
  'messages',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id').references(
      () => conversations.id,
      { onDelete: 'cascade' },
    ),
    channelId: integer('channel_id').references(() => channels.id, {
      onDelete: 'cascade',
    }),
    senderId: integer('sender_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    body: text('body').notNull().default(''),
    replyToId: integer('reply_to_id'),
    attachmentUrl: text('attachment_url'),
    attachmentType: text('attachment_type'), // 'image' | 'gif' | 'video' | 'audio'
    attachmentName: text('attachment_name'),
    pollId: integer('poll_id').references(() => polls.id, { onDelete: 'set null' }),
    botName: text('bot_name'),
    botColor: text('bot_color'),
    botAvatar: text('bot_avatar'),
    clientMessageId: text('client_message_id'),
    readAt: timestamp('read_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('messages_conversation_created_idx').on(
      table.conversationId,
      table.createdAt,
    ),
    index('messages_channel_created_idx').on(table.channelId, table.createdAt),
    uniqueIndex('messages_sender_client_id_unique_idx').on(
      table.senderId,
      table.clientMessageId,
    ),
  ],
);

export const messageReactions = pgTable(
  'message_reactions',
  {
    id: serial('id').primaryKey(),
    messageId: integer('message_id')
      .references(() => messages.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    emoji: text('emoji').notNull(), // unicode emoji OR "custom:<id>"
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('message_reactions_unique_idx').on(
      table.messageId,
      table.userId,
      table.emoji,
    ),
    index('message_reactions_message_idx').on(table.messageId),
  ],
);

export const serverBots = pgTable(
  'server_bots',
  {
    id: serial('id').primaryKey(),
    serverId: integer('server_id')
      .references(() => servers.id, { onDelete: 'cascade' })
      .notNull(),
    botKey: text('bot_key').notNull(), // 'centinela' | 'anfitrion' | 'chispas' | 'reloj' | 'cronica' | 'ritmo' | 'custom'
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    avatarColor: text('avatar_color').notNull().default('#14B8A6'),
    enabled: boolean('enabled').notNull().default(false),
    channelId: integer('channel_id').references(() => channels.id, {
      onDelete: 'set null',
    }),
    prefix: text('prefix').notNull().default('!'),
    config: jsonb('config').$type<Record<string, unknown>>().notNull().default({}),
    tokenHash: text('token_hash'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('server_bots_server_idx').on(table.serverId)],
);

export const serverBotScores = pgTable(
  'server_bot_scores',
  {
    id: serial('id').primaryKey(),
    serverId: integer('server_id')
      .references(() => servers.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    points: integer('points').notNull().default(0),
    warnings: integer('warnings').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('server_bot_scores_unique_idx').on(table.serverId, table.userId),
  ],
);

export const mediaFiles = pgTable('media_files', {
  filename: text('filename').primaryKey(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  data: bytea('data').notNull(),
  uploaderId: integer('uploader_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const gifCatalog = pgTable('gif_catalog', {
  id: serial('id').primaryKey(),
  url: text('url').notNull().unique(),
  previewUrl: text('preview_url'),
  title: text('title').notNull().default('GIF'),
  tags: text('tags').notNull().default(''),
  provider: text('provider').notNull().default('klipy'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
