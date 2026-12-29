import type { CustomEmoji } from './types.ts';

export function computeCustomEmojiShortcodes(
  rows: Array<{
    id: number;
    creatorId: number;
    creatorUsername: string;
    name: string;
    imageUrl: string;
    animated: boolean;
    createdAt: Date | string;
  }>,
): CustomEmoji[] {
  const nameCounts = new Map<string, number>();
  for (const row of rows) {
    nameCounts.set(row.name, (nameCounts.get(row.name) ?? 0) + 1);
  }

  return rows.map((row) => {
    const hasCollision = (nameCounts.get(row.name) ?? 0) > 1;
    const safeCreator = row.creatorUsername
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_');
    const altShortcode = `:${safeCreator}_${row.name}:`;
    const shortcode = hasCollision ? altShortcode : `:${row.name}:`;

    return {
      id: row.id,
      creatorId: row.creatorId,
      creatorUsername: row.creatorUsername,
      name: row.name,
      shortcode,
      altShortcode,
      hasCollision,
      imageUrl: row.imageUrl,
      animated: row.animated,
      createdAt:
        typeof row.createdAt === 'string'
          ? row.createdAt
          : row.createdAt.toISOString(),
    };
  });
}

export function buildEmojiLookup(emojis: CustomEmoji[]): {
  byId: Map<number, CustomEmoji>;
  byShortcode: Map<string, CustomEmoji>;
} {
  const byId = new Map<number, CustomEmoji>();
  const byShortcode = new Map<string, CustomEmoji>();
  for (const e of emojis) {
    byId.set(e.id, e);
    byShortcode.set(e.shortcode.toLowerCase(), e);
    byShortcode.set(e.altShortcode.toLowerCase(), e);
    if (!e.hasCollision) {
      byShortcode.set(`:${e.name.toLowerCase()}:`, e);
    }
  }
  return { byId, byShortcode };
}

export function isCustomEmojiToken(token: string): boolean {
  return token.startsWith('custom:') && /^\d+$/.test(token.slice(7));
}

export function parseCustomEmojiId(token: string): number | null {
  if (!isCustomEmojiToken(token)) return null;
  const id = Number.parseInt(token.slice(7), 10);
  return Number.isNaN(id) ? null : id;
}
