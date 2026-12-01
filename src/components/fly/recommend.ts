import type { Post } from "./types";

/**
 * "For You" recommendations + trending/viral detection.
 * Interest signals (watch time, likes, tags, authors) are kept on this device only;
 * no existing data in the database is changed.
 */

const KEY = "fly_interest_v1";
const HOUR = 3_600_000;

interface Interest {
  tags: Record<string, number>;
  authors: Record<string, number>;
  watch: Record<string, number>; // postId -> ms watched
}

let cache: Interest | null = null;

function load(): Interest {
  if (cache) return cache;
  cache = { tags: {}, authors: {}, watch: {} };
  if (typeof window === "undefined") return cache;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) cache = { ...cache, ...(JSON.parse(raw) as Interest) };
  } catch {
    /* ignore */
  }
  return cache;
}

function save() {
  if (typeof window === "undefined" || !cache) return;
  try {
    // keep the watch map bounded
    const w = Object.entries(cache.watch);
    if (w.length > 500) cache.watch = Object.fromEntries(w.slice(-500));
    window.localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* ignore */
  }
}

function bump(post: Post, weight: number) {
  const s = load();
  (post.tags ?? []).forEach((t) => {
    s.tags[t] = Math.min((s.tags[t] ?? 0) + weight, 100);
  });
  if (post.authorId) s.authors[post.authorId] = Math.min((s.authors[post.authorId] ?? 0) + weight, 100);
}

/** Call when a reel/video stops being watched. durationMs enables a completion bonus. */
export function recordWatch(post: Post, ms: number, durationMs?: number) {
  if (!post?.id || ms < 500) return;
  const s = load();
  s.watch[post.id] = (s.watch[post.id] ?? 0) + ms;
  let weight = Math.min(ms / 5000, 3); // up to +3 per watch
  if (durationMs && durationMs > 0) {
    const ratio = ms / durationMs;
    if (ratio >= 0.8) weight += 3; // watched (almost) fully: strong interest
    else if (ms < 2000) weight -= 1; // quick skip: weak negative signal
  }
  bump(post, weight);
  save();
}

/** Call when the user likes a post/reel. */
export function recordLike(post: Post, liked: boolean) {
  if (!post?.id) return;
  bump(post, liked ? 3 : -2);
  save();
}

/** Call when the user comments on a post/reel. */
export function recordComment(post: Post) {
  if (!post?.id) return;
  bump(post, 4);
  save();
}

/** Call when the user shares a post/reel. */
export function recordShare(post: Post) {
  if (!post?.id) return;
  bump(post, 5);
  save();
}

/** Raw engagement score with time decay (Hacker-News style gravity). */
export function engagementScore(p: Post, now = Date.now()): number {
  const interactions =
    (p.likes?.length ?? 0) * 2 +
    (p.comments?.length ?? 0) * 3 +
    (p.shares ?? 0) * 4 +
    (p.views ?? 0) * 0.1;
  const ageH = Math.max(0, (now - p.createdAt) / HOUR);
  return (interactions + 1) / Math.pow(ageH + 2, 1.5);
}

/** Personalised "For You" score. */
export function forYouScore(p: Post, uid?: string, following: string[] = [], now = Date.now()): number {
  const s = load();
  const tagAffinity = (p.tags ?? []).reduce((sum, t) => sum + (s.tags[t] ?? 0), 0);
  const authorAffinity = s.authors[p.authorId] ?? 0;
  const followBoost = following.includes(p.authorId) ? 1.5 : 1;
  const alreadyWatched = s.watch[p.id] ?? 0;
  const seenPenalty = alreadyWatched > 0 ? 0.5 : 1;
  const ownPenalty = uid && p.authorId === uid ? 0.7 : 1;
  const ageH = Math.max(0, (now - p.createdAt) / HOUR);
  const freshness = 1 / Math.pow(ageH + 2, 0.8);
  return (
    (engagementScore(p, now) * 10 + tagAffinity * 0.5 + authorAffinity * 0.3 + freshness * 5) *
    followBoost *
    seenPenalty *
    ownPenalty
  );
}

export function rankForYou(posts: Post[], uid?: string, following: string[] = []): Post[] {
  const now = Date.now();
  const viral = viralIds(posts);
  const sorted = [...posts]
    .map((p) => ({ p, s: forYouScore(p, uid, following, now) * (viral.has(p.id) ? 1.8 : 1) }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.p);
  return diversify(sorted);
}

/** Avoid more than 3 reels in a row sharing the same main tag (Instagram-style mixing). */
export function diversify(posts: Post[], maxRun = 3): Post[] {
  const pending = [...posts];
  const out: Post[] = [];
  const main = (p: Post) => p.tags?.[0] ?? "";
  while (pending.length) {
    const last = out.slice(-maxRun);
    const blocked = last.length === maxRun && last.every((p) => main(p) && main(p) === main(last[0]!));
    let idx = 0;
    if (blocked) {
      const alt = pending.findIndex((p) => main(p) !== main(last[0]!));
      if (alt >= 0) idx = alt;
    }
    out.push(pending.splice(idx, 1)[0]!);
  }
  return out;
}

/**
 * Trending hashtags: tags weighted by recent engagement, decayed by age.
 * Only looks at the last 7 days.
 */
export function trendingTags(posts: Post[], max = 8): string[] {
  const now = Date.now();
  const scores = new Map<string, number>();
  posts.forEach((p) => {
    if (now - p.createdAt > 7 * 24 * HOUR) return;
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
  const scored = posts.map((p) => ({ id: p.id, s: engagementScore(p, now), n: (p.likes?.length ?? 0) + (p.comments?.length ?? 0) + (p.shares ?? 0) }));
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
