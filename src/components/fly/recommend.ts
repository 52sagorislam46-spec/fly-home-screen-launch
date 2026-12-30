import type { Post } from "./types";

/**
 * High-quality "For You" recommendations + trending/viral detection.
 * Tracks watch time, replays, completions, quick skips, likes, comments,
 * shares, hashtags, caption keywords, and creator affinity on this device.
 */

const KEY = "fly_interest_v1";
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const STOP_WORDS = new Set([
  "the", "and", "for", "that", "this", "with", "you", "your", "are", "was",
  "have", "has", "from", "not", "but", "all", "can", "will", "just", "one",
  "out", "day", "get", "like", "what", "when", "how", "who", "our", "his",
  "her", "its", "they", "them", "been", "were", "more", "very", "too", "now",
  "new", "video", "reel", "reels", "fly", "post", "watch", "follow",
]);

interface Interest {
  tags: Record<string, number>;
  authors: Record<string, number>;
  words: Record<string, number>;
  watch: Record<string, number>;   // postId -> total ms watched
  replays: Record<string, number>; // postId -> replay count
  skips: Record<string, number>;   // postId -> quick skip count
  updatedAt?: number;
}

let cache: Interest | null = null;

function applyDecay(data: Interest, now = Date.now()) {
  const last = data.updatedAt ?? now;
  const days = Math.floor((now - last) / DAY);
  if (days < 1) return;
  const factor = Math.pow(0.92, Math.min(days, 30));
  for (const map of [data.tags, data.authors, data.words]) {
    for (const k of Object.keys(map)) {
      const next = (map[k] ?? 0) * factor;
      if (next < 0.1) delete map[k];
      else map[k] = next;
    }
  }
  data.updatedAt = now;
}

function load(): Interest {
  if (cache) return cache;
  cache = { tags: {}, authors: {}, words: {}, watch: {}, replays: {}, skips: {}, updatedAt: Date.now() };
  if (typeof window === "undefined") return cache;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Interest>;
      cache = {
        tags: parsed.tags ?? {},
        authors: parsed.authors ?? {},
        words: parsed.words ?? {},
        watch: parsed.watch ?? {},
        replays: parsed.replays ?? {},
        skips: parsed.skips ?? {},
        updatedAt: parsed.updatedAt ?? Date.now(),
      };
      applyDecay(cache);
    }
  } catch {
    /* ignore */
  }
  return cache;
}

function pruneMap(map: Record<string, number>, maxEntries: number): Record<string, number> {
  const entries = Object.entries(map);
  if (entries.length <= maxEntries) return map;
  return Object.fromEntries(entries.slice(-maxEntries));
}

function save() {
  if (typeof window === "undefined" || !cache) return;
  try {
    cache.watch = pruneMap(cache.watch, 600);
    cache.replays = pruneMap(cache.replays, 400);
    cache.skips = pruneMap(cache.skips, 400);
    cache.words = pruneMap(cache.words, 200);
    cache.tags = pruneMap(cache.tags, 150);
    cache.authors = pruneMap(cache.authors, 200);
    cache.updatedAt = Date.now();
    window.localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* ignore */
  }
}

function extractKeywords(text?: string): string[] {
  if (!text) return [];
  const raw = text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/#[\p{L}\p{N}_]+/gu, " ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  return [...new Set(raw)].slice(0, 8);
}

function bump(post: Post, weight: number) {
  const s = load();
  (post.tags ?? []).forEach((t) => {
    const key = t.toLowerCase();
    s.tags[key] = Math.max(-20, Math.min((s.tags[key] ?? 0) + weight, 120));
  });
  extractKeywords(post.text).forEach((w) => {
    s.words[w] = Math.max(-10, Math.min((s.words[w] ?? 0) + weight * 0.45, 80));
  });
  if (post.authorId) {
    s.authors[post.authorId] = Math.max(-20, Math.min((s.authors[post.authorId] ?? 0) + weight, 120));
  }
}

/** Call when a reel/video stops being watched. durationMs enables completion bonus. */
export function recordWatch(post: Post, ms: number, durationMs?: number) {
  if (!post?.id || ms < 400) return;
  const s = load();
  s.watch[post.id] = (s.watch[post.id] ?? 0) + ms;
  let weight = Math.min(ms / 4000, 4);
  if (durationMs && durationMs > 0) {
    const ratio = ms / durationMs;
    if (ratio >= 0.85) weight += 4;      // almost fully watched
    else if (ratio >= 0.5) weight += 2;  // half watched
    else if (ms < 2000 && ratio < 0.25) {
      weight = -1.5;                     // quick skip penalty
      s.skips[post.id] = (s.skips[post.id] ?? 0) + 1;
    }
  } else if (ms < 1800) {
    weight = -1;
    s.skips[post.id] = (s.skips[post.id] ?? 0) + 1;
  }
  bump(post, weight);
  save();
}

/** Call when a video loops/replays while the user stays on it. */
export function recordReplay(post: Post) {
  if (!post?.id) return;
  const s = load();
  s.replays[post.id] = Math.min((s.replays[post.id] ?? 0) + 1, 10);
  bump(post, 5);
  save();
}

/** Call when the user likes a post/reel. */
export function recordLike(post: Post, liked: boolean) {
  if (!post?.id) return;
  bump(post, liked ? 4 : -2);
  save();
}

/** Call when the user comments on a post/reel. */
export function recordComment(post: Post) {
  if (!post?.id) return;
  bump(post, 5);
  save();
}

/** Call when the user shares a post/reel. */
export function recordShare(post: Post) {
  if (!post?.id) return;
  bump(post, 6);
  save();
}

/** Raw engagement score with time decay. */
export function engagementScore(p: Post, now = Date.now()): number {
  const likes = p.likes?.length ?? 0;
  const comments = p.comments?.length ?? 0;
  const shares = p.shares ?? 0;
  const views = Math.max(p.views ?? 0, 1);
  const interactions = likes * 2.5 + comments * 3.5 + shares * 5 + views * 0.12;
  const qualityRatio = Math.min((likes + comments * 1.5 + shares * 2) / views, 1.5);
  const ageH = Math.max(0, (now - p.createdAt) / HOUR);
  return (interactions + qualityRatio * 8 + 1) / Math.pow(ageH + 2, 1.35);
}

/** Personalised "For You" score. */
export function forYouScore(p: Post, uid?: string, following: string[] = [], now = Date.now()): number {
  const s = load();
  const tagAffinity = (p.tags ?? []).reduce((sum, t) => sum + (s.tags[t.toLowerCase()] ?? 0), 0);
  const wordAffinity = extractKeywords(p.text).reduce((sum, w) => sum + (s.words[w] ?? 0), 0);
  const authorAffinity = s.authors[p.authorId] ?? 0;
  const replayBoost = Math.min(s.replays[p.id] ?? 0, 5) * 1.2;
  const skipCount = s.skips[p.id] ?? 0;

  const followBoost = following.includes(p.authorId) ? 1.55 : 1;
  const alreadyWatched = s.watch[p.id] ?? 0;
  // Slightly penalize already-seen reels unless user loved/replayed them
  const seenPenalty = alreadyWatched > 0 ? (replayBoost > 0 ? 0.85 : 0.45) : 1.15;
  const skipPenalty = skipCount > 0 ? Math.max(0.25, 1 - skipCount * 0.25) : 1;
  const ownPenalty = uid && p.authorId === uid ? 0.65 : 1;

  const ageH = Math.max(0, (now - p.createdAt) / HOUR);
  const freshness = 1 / Math.pow(ageH + 2, 0.72);

  return (
    (engagementScore(p, now) * 11 +
      tagAffinity * 0.7 +
      wordAffinity * 0.45 +
      authorAffinity * 0.5 +
      replayBoost * 2.5 +
      freshness * 6) *
    followBoost *
    seenPenalty *
    skipPenalty *
    ownPenalty
  );
}

export function rankForYou(posts: Post[], uid?: string, following: string[] = []): Post[] {
  const now = Date.now();
  const viral = viralIds(posts);
  const sorted = [...posts]
    .map((p) => ({
      p,
      s: forYouScore(p, uid, following, now) * (viral.has(p.id) ? 1.8 : 1),
    }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.p);
  return diversify(sorted);
}

/** Avoid repeating the same creator (>2 in a row) or main hashtag (>3 in a row). */
export function diversify(posts: Post[], maxRun = 3): Post[] {
  const pending = [...posts];
  const out: Post[] = [];
  const main = (p: Post) => (p.tags?.[0] ?? "").toLowerCase();
  while (pending.length) {
    const lastTag = out.slice(-maxRun);
    const lastAuthor = out.slice(-2);
    const blockedTag =
      lastTag.length === maxRun && lastTag.every((p) => main(p) && main(p) === main(lastTag[0]!));
    const blockedAuthor =
      lastAuthor.length === 2 && lastAuthor.every((p) => p.authorId && p.authorId === lastAuthor[0]!.authorId);
    let idx = 0;
    if (blockedTag || blockedAuthor) {
      const alt = pending.findIndex((p) => {
        const tagOk = !blockedTag || main(p) !== main(lastTag[0]!);
        const authorOk = !blockedAuthor || p.authorId !== lastAuthor[0]!.authorId;
        return tagOk && authorOk;
      });
      if (alt >= 0) idx = alt;
    }
    out.push(pending.splice(idx, 1)[0]!);
  }
  return out;
}

/** Trending hashtags: tags weighted by recent engagement, decayed by age (last 7 days). */
export function trendingTags(posts: Post[], max = 8): string[] {
  const now = Date.now();
  const scores = new Map<string, number>();
  posts.forEach((p) => {
    if (now - p.createdAt > 7 * DAY) return;
    const w = engagementScore(p, now) + 0.05;
    (p.tags ?? []).forEach((t) => scores.set(t, (scores.get(t) ?? 0) + w));
  });
  return [...scores.entries()]
    .filter(([, s]) => s > 0.1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([t]) => t);
}

/** Viral = engagement velocity well above the median of the current set. */
export function viralIds(posts: Post[]): Set<string> {
  const now = Date.now();
  const scored = posts.map((p) => ({
    id: p.id,
    s: engagementScore(p, now),
    n: (p.likes?.length ?? 0) + (p.comments?.length ?? 0) + (p.shares ?? 0),
  }));
  if (scored.length < 3) return new Set();
  const sorted = scored.map((x) => x.s).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] || 0;
  return new Set(scored.filter((x) => x.n >= 5 && x.s >= Math.max(median * 3, 0.3)).map((x) => x.id));
}

/** Orders new items by score but never reshuffles items already shown. */
export function stableAppend(prevOrder: string[], ranked: Post[]): Post[] {
  const byId = new Map(ranked.map((p) => [p.id, p]));
  const kept = prevOrder.filter((id) => byId.has(id)).map((id) => byId.get(id)!);
  const keptIds = new Set(kept.map((p) => p.id));
  return [...kept, ...ranked.filter((p) => !keptIds.has(p.id))];
}

/** Keep newly published items first, or shuffle the existing order on refresh. */
export function refreshOrderIds<T extends { id: string }>(
  items: readonly T[],
  previousOrder: readonly string[],
  newIds: readonly string[],
  random: () => number = Math.random,
): string[] {
  const itemIds = [...new Set(items.map((item) => item.id))];
  const availableIds = new Set(itemIds);
  const previousIds = [...new Set(previousOrder)].filter((id) => availableIds.has(id));
  const previousSet = new Set(previousIds);
  const currentOrder = [
    ...previousIds,
    ...itemIds.filter((id) => !previousSet.has(id)),
  ];
  const freshIds = [...new Set(newIds)];

  if (freshIds.length > 0) {
    const freshSet = new Set(freshIds);
    return [...freshIds, ...currentOrder.filter((id) => !freshSet.has(id))];
  }

  const shuffled = [...currentOrder];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const target = Math.min(index, Math.max(0, Math.floor(random() * (index + 1))));
    const current = shuffled[index];
    const targetValue = shuffled[target];
    if (current === undefined || targetValue === undefined) continue;
    shuffled[index] = targetValue;
    shuffled[target] = current;
  }

  if (shuffled.length > 1 && shuffled.every((id, index) => id === currentOrder[index])) {
    const first = shuffled[0];
    if (first !== undefined) return [...shuffled.slice(1), first];
  }
  return shuffled;
}

/** Browser-only saved ordering; safe to call from shared SSR modules. */
export function readSavedOrder(key: string): string[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === "string")
      : null;
  } catch {
    return null;
  }
}

export function saveOrder(key: string, ids: readonly string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    // Keep the feed usable when browser storage is unavailable.
  }
}
