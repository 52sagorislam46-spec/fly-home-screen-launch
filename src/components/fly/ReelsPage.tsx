import { StarGiftButton } from "./StarGift";
import { uploadToCloudinary } from "../../lib/firebase";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type MouseEvent } from "react";
import { onReelSeen } from "./ads";
import { Check, Copy, Download, Heart, ImagePlus, Loader2, MessageCircle, MoreHorizontal, Music2, Pause, Play, RotateCcw, RotateCw, Search, Send, Trash2, Volume2, VolumeX } from "lucide-react";
import { arrayRemove, arrayUnion, deleteDoc, doc, getDoc, increment, onSnapshot, updateDoc } from "firebase/firestore";
import { db, secureUrl } from "../../lib/firebase";
import { Avatar } from "./Avatar";
import { ReactionsSheet } from "./ReactionsSheet";
import { formatViews, registerView } from "./views";
import { useAuth } from "./AuthContext";
import { notifyPostDeleted, useReels } from "./usePosts";
import { isPreloadedReel } from "./preloadedReels";
import { TagFilterBar, collectTags, filterByTag } from "./TagFilterBar";
import { rankForYou, readSavedOrder, recordComment, recordLike, recordReplay, recordShare, recordWatch, refreshOrderIds, saveOrder, stableAppend, trendingTags } from "./recommend";
import { CommentItem } from "./PostCard";
import { fetchProfile, sendMessage } from "./chat";
import { timeAgo } from "../../lib/time";
import { SaveButton } from "./extras";
import type { Comment, Post, UserProfile } from "./types";
import { isVipOf, ReelVipLock } from "./vip";
import { isAdminVip, UserBadges } from "./badges";
import { ProductCard } from "./shop";
import { saveMedia } from "./saveMedia";

const REEL_SEEN_KEY = "fly_reels_seen_v1";
const REEL_BATCH_SIZE = 50;

function Reel({
  post,
  muted,
  onToggleMute,
  onOpenProfile,
}: {
  post: Post;
  muted: boolean;
  onToggleMute: () => void;
  onOpenProfile: (uid: string) => void;
}) {
  const { user, profile } = useAuth();
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [showComments, setShowComments] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [commentImg, setCommentImg] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [heartBurst, setHeartBurst] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [shareTargets, setShareTargets] = useState<UserProfile[]>([]);
  const [shareTerm, setShareTerm] = useState("");
  const [shareLoading, setShareLoading] = useState(false);
  const [sentTo, setSentTo] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [shareCount, setShareCount] = useState(() => {
    // Offline fallback: start from the last known cached value if available
    try {
      const cached = window.localStorage.getItem(`fly-share-count-${post.id}`);
      if (cached != null) {
        const n = Number(cached);
        if (!Number.isNaN(n)) return n;
      }
    } catch {
      /* ignore */
    }
    return post.shares ?? 0;
  });
  const lastTapRef = useRef(0);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [paused, setPaused] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const controlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isLong = duration > 15;

  const fmtTime = (s: number) => {
    if (!Number.isFinite(s) || s < 0) s = 0;
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, "0")}`;
  };

  const revealControls = () => {
    setShowControls(true);
    if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
    controlsTimerRef.current = setTimeout(() => setShowControls(false), 2500);
  };

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
    revealControls();
  };

  const seekBy = (delta: number) => {
    const el = videoRef.current;
    if (!el) return;
    const d = el.duration || 0;
    el.currentTime = Math.min(Math.max(el.currentTime + delta, 0), d || el.currentTime);
    revealControls();
  };

  const onScrub = (e: ChangeEvent<HTMLInputElement>) => {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = Number(e.target.value);
    setCurrentTime(Number(e.target.value));
    revealControls();
  };

  const preloaded = isPreloadedReel(post.id);
  const [localLiked, setLocalLiked] = useState(false);
  const liked = preloaded ? localLiked : !!user && post.likes.includes(user.uid);
  const likeCount = preloaded
    ? Math.floor((post.views ?? 0) / 12) + (localLiked ? 1 : 0)
    : post.likes.length;
  const ref = doc(db, "posts", post.id);
  const vipLocked =
    !!post.exclusive && user?.uid !== post.authorId && !isVipOf(profile, post.authorId) && !isAdminVip(profile);
  const media = vipLocked ? undefined : secureUrl(post.mediaUrl);

  const applyShareCount = (n: number) => {
    setShareCount(n);
    try {
      window.localStorage.setItem(`fly-share-count-${post.id}`, String(n));
    } catch {
      /* ignore */
    }
  };

  const loadCachedShareCount = () => {
    try {
      const cached = window.localStorage.getItem(`fly-share-count-${post.id}`);
      if (cached != null) {
        const n = Number(cached);
        if (!Number.isNaN(n)) setShareCount(n);
      }
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    setShareCount(post.shares ?? 0);
  }, [post.shares]);

  // Realtime listener: keeps share count in sync across all devices instantly;
  // falls back to the last known cached value when Firestore is unavailable
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, "posts", post.id),
      (snap) => {
        if (snap.exists()) {
          applyShareCount((snap.data() as { shares?: number }).shares ?? 0);
        }
      },
      () => {
        loadCachedShareCount();
      },
    );
    return () => unsub();
  }, [post.id]);

  const refreshShareCount = async () => {
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        applyShareCount((snap.data() as { shares?: number }).shares ?? 0);
      }
    } catch {
      // Firestore unreachable — show the last known cached value
      loadCachedShareCount();
    }
  };

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    let watchStart: number | null = null;
    const flushWatch = () => {
      if (watchStart != null) {
        recordWatch(post, Date.now() - watchStart, Number.isFinite(el.duration) ? el.duration * 1000 : undefined);
        watchStart = null;
      }
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry && entry.isIntersecting && entry.intersectionRatio > 0.6) {
          el.play().catch(() => {
            // Autoplay with sound blocked: play muted so the reel never stays stuck.
            el.muted = true;
            el.play().catch(() => {});
            // Restore sound on the very next touch (browser rule).
            document.addEventListener(
              "pointerdown",
              () => { el.muted = mutedRef.current; },
              { once: true, capture: true },
            );
          });
          registerView(post.id);
          onReelSeen();
          if (watchStart == null) watchStart = Date.now();
        } else {
          el.pause();
          flushWatch();
          // Scrolled fully away: restart from the beginning next time.
          {
            try {
              el.currentTime = 0;
            } catch {
              /* ignore */
            }
          }
        }
      },
      { threshold: [0, 0.6, 1] },
    );
    observer.observe(el);
    // Pause this reel the moment a full-screen ad opens (no click needed),
    // keeping currentTime so it resumes from the exact same spot later.
    let wasPlayingBeforeAd = false;
    const onAdOpened = () => {
      const r = el.getBoundingClientRect();
      const visible = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
      wasPlayingBeforeAd = r.height > 0 && visible / r.height > 0.6 && !el.paused;
      if (wasPlayingBeforeAd) el.pause();
    };
    // Resume this reel after a full-screen ad closes, if it's on screen and was
    // playing before the ad. A reel the member had paused on purpose stays put.
    const onAdClosed = () => {
      if (!wasPlayingBeforeAd) return;
      const r = el.getBoundingClientRect();
      const visible = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
      if (!(r.height > 0 && visible / r.height > 0.6)) return;
      el.play().catch(() => {
        // Autoplay with sound blocked: play muted so the reel never stays stuck.
        el.muted = true;
        el.play().catch(() => {});
        document.addEventListener(
          "pointerdown",
          () => { el.muted = mutedRef.current; },
          { once: true, capture: true },
        );
      });
    };
    window.addEventListener("fly-ad-opened", onAdOpened);
    window.addEventListener("fly-ad-closed", onAdClosed);
    return () => {
      observer.disconnect();
      window.removeEventListener("fly-ad-opened", onAdOpened);
      window.removeEventListener("fly-ad-closed", onAdClosed);
      flushWatch();
    };
  }, [post.id]);

  const toggleLike = async () => {
    if (!user) return;
    recordLike(post, !liked);
    if (preloaded) {
      setLocalLiked(!liked);
      return;
    }
    await updateDoc(ref, {
      likes: liked ? arrayRemove(user.uid) : arrayUnion(user.uid),
    });
  };

  const likeFromDoubleTap = () => {
    setHeartBurst(true);
    setTimeout(() => setHeartBurst(false), 800);
    if (user && !liked && preloaded) {
      setLocalLiked(true);
    } else if (user && !liked) {
      updateDoc(ref, { likes: arrayUnion(user.uid) }).catch(() => {});
    }
  };

  const handleVideoTap = (e: MouseEvent<HTMLVideoElement>) => {
    const el = e.currentTarget;
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      lastTapRef.current = 0;
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      likeFromDoubleTap();
      return;
    }
    lastTapRef.current = now;
    tapTimerRef.current = setTimeout(() => {
      if (el.paused) el.play().catch(() => {});
      else el.pause();
      revealControls();
    }, 260);
  };

  const addComment = async () => {
    if (!user || !profile || (!commentText.trim() && !commentImg)) return;
    recordComment(post);
    setBusy(true);
    let imageUrl = "";
    try {
      if (commentImg) imageUrl = (await uploadToCloudinary(commentImg)).url;
    } catch {
      setBusy(false);
      alert("Photo upload failed");
      return;
    }
    const comment: Comment = {
      id: `${Date.now()}-${user.uid}`,
      authorId: user.uid,
      authorName: profile.displayName,
      authorPhoto: profile.photoURL,
      text: commentText.trim(),
      createdAt: Date.now(),
      likes: [],
      replies: [],
      ...(imageUrl ? { imageUrl } : {}),
      ...(isVipOf(profile, post.authorId) ? { vip: true } : {}),
    };
    try {
      if (preloaded) {
        post.comments.push(comment);
        setCommentText("");
        setCommentImg(null);
        return;
      }
      await updateDoc(ref, { comments: arrayUnion(comment) });
      setCommentText("");
      setCommentImg(null);
    } finally {
      setBusy(false);
    }
  };

  const reelUrl = () => `${window.location.origin}/?post=${post.id}`;

  const share = async () => {
    setShowShare(true);
    setSentTo(new Set());
    if (!user || !profile) return;
    setShareLoading(true);
    try {
      const ids = Array.from(new Set([...profile.following, ...profile.followers])).filter(
        (id) => id !== user.uid,
      );
      const profiles = await Promise.all(ids.map((id) => fetchProfile(id)));
      setShareTargets(profiles.filter((p): p is UserProfile => !!p));
    } finally {
      setShareLoading(false);
    }
  };

  const sendToFriend = async (target: UserProfile) => {
    if (!user || sentTo.has(target.uid)) return;
    recordShare(post);
    const url = reelUrl();
    updateDoc(ref, { shares: increment(1) })
      .catch(() => {})
      .then(() => refreshShareCount());
    await sendMessage(
      user.uid,
      target.uid,
      `Reel: ${post.text ? `${post.text.slice(0, 80)} ` : ""}${url}`,
      { url: secureUrl(post.mediaUrl), type: "video" },
      "text",
      post.id,
    ).catch(() => {});
    setSentTo((s) => new Set(s).add(target.uid));
    refreshShareCount();
  };

  const copyLink = async () => {
    recordShare(post);
    const url = reelUrl();
    try {
      await navigator.clipboard?.writeText(url);
    } catch {
      /* ignore */
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    updateDoc(ref, { shares: increment(1) })
      .catch(() => {})
      .then(() => refreshShareCount());
  };

    const saveVideo = async () => {
    if (saving || !media) return;
    setSaving(true);
    try {
      await saveMedia(media, `fly-reel-${post.id}.mp4`);
      setShowMore(false);
    } catch {
      window.open(media, "_blank");
    } finally {
      setSaving(false);
    }
  };


  const deleteReel = async () => {
    if (!user || user.uid !== post.authorId || deleting) return;
    setDeleting(true);
    try {
      await deleteDoc(ref);
      notifyPostDeleted(post.id);
      setShowMore(false);
    } catch {
      setDeleteFailed(true);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="relative h-full w-full snap-start snap-always bg-black overflow-hidden">
      <video
        ref={videoRef}
        src={media}
        loop
        playsInline
        muted={muted}
        onClick={handleVideoTap}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onDurationChange={(e) => setDuration(e.currentTarget.duration || 0)}
                onTimeUpdate={(e) => {
          const cur = e.currentTarget.currentTime;
          const dur = e.currentTarget.duration || 0;
          if (dur > 2 && currentTime > dur * 0.85 && cur < 1.5) {
            recordReplay(post);
          }
          setCurrentTime(cur);
        }}
        onPlay={() => setPaused(false)}
        onPause={() => setPaused(true)}
        className={`absolute inset-0 h-full w-full object-contain ${vipLocked ? "blur-2xl" : ""}`}
      />
      {vipLocked && <ReelVipLock creatorId={post.authorId} creatorName={post.authorName} />}

      {/* Player controls: center play/pause (+ 10s skip for videos longer than 15s) */}
      <div
        className={`pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 transition-opacity duration-200 ${
          showControls || paused ? "opacity-100" : "opacity-0"
        }`}
      >
        <button
          onClick={() => {
            const el = videoRef.current;
            if (el) el.muted = !muted;
            onToggleMute();
            revealControls();
          }}
          aria-label={muted ? "Unmute" : "Mute"}
          className={`${showControls || paused ? "pointer-events-auto" : ""} w-10 h-10 rounded-full bg-black/55 text-white flex items-center justify-center active:scale-90 transition-transform`}
        >
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
        <div className="flex items-center justify-center gap-8">
      <div
        className={`contents ${
          showControls || paused ? "opacity-100" : "opacity-0"
        }`}
      >
        {false && isLong && (
          <button
            onClick={() => seekBy(-10)}
            aria-label="Rewind 10 seconds"
            className="pointer-events-auto w-12 h-12 rounded-full bg-black/55 text-white flex items-center justify-center active:scale-90 transition-transform"
          >
            <RotateCcw size={22} />
          </button>
        )}
        <button
          onClick={togglePlay}
          aria-label={paused ? "Play" : "Pause"}
          className="pointer-events-auto w-16 h-16 rounded-full bg-black/55 text-white flex items-center justify-center active:scale-90 transition-transform"
        >
          {paused ? (
            <Play size={28} className="fill-white ml-0.5" />
          ) : (
            <Pause size={28} className="fill-white" />
          )}
        </button>
        {false && isLong && (
          <button
            onClick={() => seekBy(10)}
            aria-label="Forward 10 seconds"
            className="pointer-events-auto w-12 h-12 rounded-full bg-black/55 text-white flex items-center justify-center active:scale-90 transition-transform"
          >
            <RotateCw size={22} />
          </button>
        )}
      </div>
        </div>
      </div>

      {/* Time, mute and scrub bar */}
      <div className="absolute left-0 right-0 bottom-0 z-10 px-3 pb-2">
        <div className="flex items-center gap-3 text-white">
          <span className="text-xs font-medium tabular-nums">
            {fmtTime(currentTime)} / {fmtTime(duration)}
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={Math.min(currentTime, duration || 0)}
          onChange={onScrub}
          aria-label="Seek"
          className="mt-1 w-full h-1.5 appearance-none rounded-full bg-white/30 accent-white [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white"
        />
      </div>


      {showReactions && (
        <ReactionsSheet
          userIds={post.likes}
          onClose={() => setShowReactions(false)}
          onOpenProfile={onOpenProfile}
        />
      )}

      {heartBurst && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <Heart
            size={96}
            className="text-rose-500 fill-rose-500 drop-shadow-lg animate-in zoom-in fade-in duration-300"
          />
        </div>
      )}

      <div className="absolute right-2 bottom-8 z-10 flex flex-col items-center gap-4 text-white [&_svg]:drop-shadow-[0_1px_3px_rgba(0,0,0,0.6)] [&_span]:drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)] [&_svg]:[stroke-width:1.75] [&_button]:min-w-11">
        <button onClick={toggleLike} className="flex flex-col items-center gap-1 active:scale-90 transition-transform">
          <Heart size={28} className={liked ? "text-rose-500 fill-rose-500" : ""} />
        </button>
        <button
          onClick={() => post.likes.length > 0 && setShowReactions(true)}
          className="-mt-4 text-[13px] font-semibold drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)]"
          aria-label="See who reacted"
        >
          {formatViews(likeCount)}
        </button>
        <button
          onClick={() => setShowComments(true)}
          className="flex flex-col items-center gap-1 active:scale-90 transition-transform"
        >
          <MessageCircle size={27} className="-scale-x-100" />
          <span className="text-[13px] font-semibold">{formatViews(post.comments.length)}</span>
        </button>
        <button onClick={share} className="flex flex-col items-center gap-1 active:scale-90 transition-transform">
          <Send size={26} />
          <span className="text-[13px] font-semibold">{formatViews(shareCount)}</span>
        </button>
        <SaveButton postId={post.id} size={26} className="flex flex-col items-center" />
                <StarGiftButton creatorId={post.authorId} creatorName={post.authorName} postId={post.id} variant="reel" />
        <button
          onClick={saveVideo}
          disabled={saving}
          aria-label="Download reel"
          className="flex flex-col items-center gap-1 active:scale-90 transition-transform disabled:opacity-60"
        >
          {saving ? <Loader2 size={27} className="animate-spin" /> : <Download size={26} />}
        </button>
      </div>

      <div className="absolute left-0 right-16 bottom-20 px-4 text-white">
        <button
          onClick={() => !preloaded && onOpenProfile(post.authorId)}
          className="flex items-center gap-2"
        >
          <Avatar uid={post.authorId} src={post.authorPhoto} alt={post.authorName} size={36} />
          <span className="text-sm font-semibold">{post.authorName}</span>
          <UserBadges uid={post.authorId} />
          <span className="text-xs text-white/70">@{post.authorUsername}</span>
          <span className="text-xs text-white/60">· {timeAgo(post.createdAt)}</span>

        </button>
        {post.text && post.text.replace(/#[\p{L}\p{N}_]+/gu, "").trim() && (
          <p className="select-text mt-2 text-sm text-white/90 line-clamp-3 whitespace-pre-wrap break-words">
            {post.text.replace(/#[\p{L}\p{N}_]+/gu, "").trim()}
          </p>
        )}
        {post.product?.title && !vipLocked && (
          <div className="max-w-[280px]">
            <ProductCard product={post.product} dark />
          </div>
        )}
        <div className="mt-2 flex items-center gap-2 text-white/80">
          <Music2 size={14} className="shrink-0" />
          <div className="overflow-hidden max-w-[220px]">
            <p className="text-xs whitespace-nowrap animate-[marquee_8s_linear_infinite]">
              Original audio · {post.authorName} · @{post.authorUsername}
            </p>
          </div>
        </div>
      </div>

      {showComments && (
        <div className="absolute inset-0 z-20 flex flex-col justify-end">
          <button
            className="flex-1 bg-black/40"
            aria-label="Close comments"
            onClick={() => setShowComments(false)}
          />
          <div className="bg-white rounded-t-3xl max-h-[65%] flex flex-col">
            <div className="h-1.5 w-10 bg-gray-200 rounded-full mx-auto my-3" />
            <div className="flex-1 overflow-y-auto px-4 space-y-3 pb-3">
              {post.comments.length === 0 && (
                <p className="text-center text-sm text-gray-400 py-6">
                  No comments yet.
                </p>
              )}
              {post.comments
                .slice()
                .sort((a, b) => a.createdAt - b.createdAt)
                .map((c) => (
                  <CommentItem
                    key={c.id}
                    comment={c}
                    postRef={ref}
                    comments={post.comments}
                    onOpenProfile={onOpenProfile}
                    creatorId={post.authorId}
                  />
                ))}
            </div>
            {commentImg && (
              <div className="flex items-center gap-2 px-3 pt-2 text-xs text-gray-500">
                <img src={URL.createObjectURL(commentImg)} alt="" className="w-12 h-12 rounded-lg object-cover" />
                <button onClick={() => setCommentImg(null)} className="text-rose-500">Remove</button>
              </div>
            )}
            <div className="flex items-center gap-2 p-3 border-t border-gray-100">
              <label className="shrink-0 w-10 h-10 rounded-2xl bg-gray-50 border border-gray-100 flex items-center justify-center text-sky-500 cursor-pointer" aria-label="Add photo">
                <ImagePlus size={18} />
                <input type="file" accept="image/*" className="hidden" onChange={(e) => setCommentImg(e.target.files?.[0] ?? null)} />
              </label>
              <input
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Write a comment..."
                className="flex-1 h-10 px-3 rounded-2xl bg-gray-50 border border-gray-100 text-sm outline-none focus:border-sky-300"
              />
              <button
                onClick={addComment}
                disabled={busy || (!commentText.trim() && !commentImg)}
                className="h-10 px-4 rounded-2xl bg-sky-500 text-white text-sm font-semibold disabled:opacity-50"
              >
                Post
              </button>
            </div>
          </div>
        </div>
      )}

      {showShare && (
        <div className="absolute inset-0 z-20 flex flex-col justify-end">
          <button
            className="flex-1 bg-black/40"
            aria-label="Close share"
            onClick={() => setShowShare(false)}
          />
          <div className="bg-white rounded-t-3xl max-h-[65%] flex flex-col">
            <div className="h-1.5 w-10 bg-gray-200 rounded-full mx-auto my-3" />
            <div className="px-4 pb-2 flex items-center gap-2">
              <p className="text-sm font-semibold text-gray-800 shrink-0">Share reel to</p>
              <div className="ml-auto flex-1 max-w-[55%] h-9 px-3 rounded-full bg-gray-50 border border-gray-100 flex items-center gap-2">
                <Search size={15} className="text-gray-400 shrink-0" />
                <input
                  value={shareTerm}
                  onChange={(e) => setShareTerm(e.target.value)}
                  placeholder="Search"
                  aria-label="Search friends"
                  className="flex-1 min-w-0 bg-transparent text-sm outline-none"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-1">
              {shareLoading ? (
                <div className="flex justify-center py-6">
                  <Loader2 className="animate-spin text-sky-500" size={20} />
                </div>
              ) : shareTargets.length === 0 ? (
                <p className="text-center text-sm text-gray-400 py-6">
                  No friends yet. Follow someone to share reels with them.
                </p>
              ) : shareTargets.filter((t) =>
                  `${t.displayName} ${t.username}`
                    .toLowerCase()
                    .includes(shareTerm.trim().toLowerCase()),
                ).length === 0 ? (
                <p className="text-center text-sm text-gray-400 py-6">No matches found.</p>
              ) : (
                shareTargets
                  .filter((t) =>
                    `${t.displayName} ${t.username}`
                      .toLowerCase()
                      .includes(shareTerm.trim().toLowerCase()),
                  )
                  .map((t) => (
                  <div key={t.uid} className="flex items-center gap-3 py-2">
                    <Avatar src={t.photoURL} alt={t.displayName} size={40} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate">{t.displayName}</p>
                      <p className="text-xs text-gray-400 truncate">@{t.username}</p>
                    </div>
                    <button
                      onClick={() => sendToFriend(t)}
                      disabled={sentTo.has(t.uid)}
                      className={`h-9 px-4 rounded-full text-sm font-semibold transition-colors ${
                        sentTo.has(t.uid)
                          ? "bg-gray-100 text-gray-400"
                          : "bg-sky-500 text-white active:scale-95"
                      }`}
                    >
                      {sentTo.has(t.uid) ? (
                        <span className="flex items-center gap-1">
                          <Check size={14} /> Sent
                        </span>
                      ) : (
                        "Send"
                      )}
                    </button>
                  </div>
                ))
              )}
            </div>
            <div className="p-3 border-t border-gray-100">
              <button
                onClick={copyLink}
                className="w-full h-11 rounded-2xl bg-gray-50 border border-gray-100 flex items-center justify-center gap-2 text-sm font-semibold text-gray-700 active:scale-[0.98]"
              >
                {copied ? <Check size={16} className="text-emerald-500" /> : <Copy size={16} />}
                {copied ? "Link copied!" : "Copy link"}
              </button>
            </div>
          </div>
        </div>
      )}
      {showMore && (
        <div className="absolute inset-0 z-20 flex flex-col justify-end">
          <button
            className="flex-1 bg-black/40"
            aria-label="Close options"
            onClick={() => setShowMore(false)}
          />
          <div className="bg-white rounded-t-3xl p-4 space-y-2">
            <div className="h-1.5 w-10 bg-gray-200 rounded-full mx-auto mb-2" />
            <button
              onClick={saveVideo}
              disabled={saving}
              className="w-full h-12 rounded-2xl bg-gray-50 border border-gray-100 flex items-center gap-3 px-4 text-sm font-semibold text-gray-700 active:scale-[0.98] disabled:opacity-50"
            >
              {saving ? (
                <Loader2 size={18} className="animate-spin text-sky-500" />
              ) : (
                <Download size={18} className="text-sky-500" />
              )}
              {saving ? "Saving..." : "Save video"}
            </button>
            {user?.uid === post.authorId && (
              <button
                onClick={deleteReel}
                disabled={deleting}
                className="w-full h-12 rounded-2xl bg-red-50 border border-red-100 flex items-center gap-3 px-4 text-sm font-semibold text-red-600 active:scale-[0.98] disabled:opacity-50"
              >
                {deleting ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : (
                  <Trash2 size={18} />
                )}
                {deleting ? "Deleting..." : "Delete video"}
              </button>
            )}
            {deleteFailed && (
              <p className="text-xs text-red-600 text-center">
                Could not delete this video. Check your connection and try again.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export function ReelsPage({
  onOpenProfile,
  startPostId,
  onConsumedStart,
}: {
  onOpenProfile: (uid: string) => void;
  startPostId?: string | null;
  onConsumedStart?: () => void;
}) {
  const {
    reels: allReelsRaw,
    loading,
    loadingMore,
    hasMore,
    loadMore,
    refresh,
    refreshing,
  } = useReels(10);
  const { profile } = useAuth();
  const [muted, setMuted] = useState(false);
  // Sound on: browsers only allow audio after a touch, so unmute on the first tap
  // in the feed (unless the user explicitly muted) and keep it for every next reel.
  const userMutedRef = useRef(false);
  useEffect(() => {
    const el = document;
    const unmute = () => {
      if (!userMutedRef.current) setMuted(false);
    };
    el.addEventListener("pointerdown", unmute, { once: true, capture: true });
    return () => el.removeEventListener("pointerdown", unmute, { capture: true });
  }, []);
  const [tag, setTag] = useState<string | null>(null);
  const [tab, setTab] = useState<"reels" | "friends">("reels");
  const feedRef = useRef<HTMLDivElement | null>(null);
  // Pull-to-refresh (Facebook-style): drag down at the top of the feed.
  const [pull, setPull] = useState(0);
  const pullStartRef = useRef<number | null>(null);
  const [batchLimit, setBatchLimit] = useState(REEL_BATCH_SIZE);
  const [bottomPull, setBottomPull] = useState(0);
  const bottomPullStartRef = useRef<number | null>(null);
  const bottomHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);


  const allReels = useMemo(
    () => {
      return allReelsRaw.filter((p) => secureUrl(p.mediaUrl));
    },
    [allReelsRaw],
  );
  const reelOrderRef = useRef<string[]>([]);
  const seenReelIdsRef = useRef<string[] | null>(null);
  const [reelOrderReady, setReelOrderReady] = useState(false);

  useEffect(() => {
    if (reelOrderReady || allReels.length === 0) return;
    const savedSeen = readSavedOrder(REEL_SEEN_KEY);
    const seen = new Set(savedSeen ?? []);
    const newIds = allReels.filter((reel) => !seen.has(reel.id)).map((reel) => reel.id);
    reelOrderRef.current = refreshOrderIds(allReels, savedSeen ?? [], newIds);
    const nextSeen = [...new Set([...(savedSeen ?? []), ...allReels.map((reel) => reel.id)])];
    seenReelIdsRef.current = nextSeen;
    saveOrder(REEL_SEEN_KEY, nextSeen);
    setReelOrderReady(true);
  }, [allReels, reelOrderReady]);

  const tabReels = useMemo(() => {
    if (tab === "friends" && profile)
      return allReels.filter((p) => profile.following.includes(p.authorId));
    // "For You": rank by watch-time, likes & interests; never reshuffle reels already shown.
    const ranked = rankForYou(allReels, profile?.uid, profile?.following ?? []);
    if (!reelOrderReady) return ranked;
    const ordered = stableAppend(reelOrderRef.current, ranked);
    reelOrderRef.current = ordered.map((reel) => reel.id);
    return ordered;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allReels, tab, reelOrderReady]);
  const tags = useMemo(() => collectTags(tabReels), [tabReels]);
  const trending = useMemo(() => trendingTags(allReels), [allReels]);
  const reels = useMemo(() => filterByTag(tabReels, tag), [tabReels, tag]);
  const visibleReels = useMemo(() => reels.slice(0, batchLimit), [reels, batchLimit]);
  const hasMoreInBatch = reels.length > batchLimit || hasMore;

  // Jump to the reel that was clicked on the timeline.
  useEffect(() => {
    if (!startPostId) return;
    const idx = reels.findIndex((p) => p.id === startPostId);
    const el = feedRef.current;
    if (idx >= 0 && el) {
      el.scrollTo({ top: idx * el.clientHeight, behavior: "auto" });
      onConsumedStart?.();
    }
  }, [startPostId, reels, onConsumedStart]);

  // Keep fetching until enough reels are loaded for the current tab/tag filter,
  // so filtering never leaves the feed stuck on the first page.
  useEffect(() => {
    if (loading || loadingMore || !hasMore) return;
    if (reels.length < 8) void loadMore();
  }, [reels.length, loading, loadingMore, hasMore, loadMore]);

  // Tapping the Reels tab again jumps back to the very first reel.
  useEffect(() => {
    const onTop = () => {
      feedRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    };
    window.addEventListener("fly:reels-scroll-top", onTop);
    return () => window.removeEventListener("fly:reels-scroll-top", onTop);
  }, []);

  // Switching between Reels/Friends starts that tab's feed from the top again.
  useEffect(() => {
    feedRef.current?.scrollTo({ top: 0, behavior: "auto" });
  }, [tab]);

  // রিলস লোড শেষ হওয়া মাত্রই সরাসরি ১ম ভিডিওতে চলে যাবে
  useEffect(() => {
    if (!loading && feedRef.current && !startPostId) {
      feedRef.current.scrollTop = 0;
    }
  }, [loading, tab, startPostId]);


  // Infinite scroll: fetch the next batch when nearing the end of the feed.
  const handleFeedScroll = () => {
    const el = feedRef.current;
    if (!el || loadingMore || !hasMore) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - el.clientHeight * 2) {
      void loadMore();
    }
  };

  const PULL_THRESHOLD = 70;

  const refreshReels = async () => {
    const fresh = (await refresh()).filter((reel) => secureUrl(reel.mediaUrl));
    const seenIds = seenReelIdsRef.current ?? readSavedOrder(REEL_SEEN_KEY) ?? allReels.map((reel) => reel.id);
    const seen = new Set(seenIds);
    const itemsById = new Map([...allReels, ...fresh].map((reel) => [reel.id, reel]));
    const items = [...itemsById.values()];
    const newIds = fresh.filter((reel) => !seen.has(reel.id)).map((reel) => reel.id);
    reelOrderRef.current = refreshOrderIds(items, reelOrderRef.current, newIds);
    const nextSeen = [...new Set([...seenIds, ...items.map((reel) => reel.id)])];
    seenReelIdsRef.current = nextSeen;
    saveOrder(REEL_SEEN_KEY, nextSeen);
    setReelOrderReady(true);
    feedRef.current?.scrollTo({ top: 0, behavior: "auto" });
  };

  const onTouchStart = (e: React.TouchEvent) => {
    const el = feedRef.current;
    if (!el || el.scrollTop > 2 || refreshing) return;
    pullStartRef.current = e.touches[0]?.clientY ?? null;
  };

  const onTouchMove = (e: React.TouchEvent) => {
    const start = pullStartRef.current;
    const el = feedRef.current;

  const loadNextBatch = () => {
    setBatchLimit((prev) => prev + REEL_BATCH_SIZE);
    if (hasMore && !loadingMore) void loadMore();
  };

  // Tapping the Reels tab again refreshes from the top with fresh order & resets batch to 50.
  useEffect(() => {
    const onTop = () => {
      setBatchLimit(REEL_BATCH_SIZE);
      void refreshReels();
    };
    window.addEventListener("fly:reels-scroll-top", onTop);
    return () => window.removeEventListener("fly:reels-scroll-top", onTop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switching between Reels/Friends starts that tab's feed from the top again.
  useEffect(() => {
    setBatchLimit(REEL_BATCH_SIZE);
    feedRef.current?.scrollTo({ top: 0, behavior: "auto" });
  }, [tab]);

  // রিলস লোড শেষ হওয়া মাত্রই সরাসরি ১ম ভিডিওতে চলে যাবে
  useEffect(() => {
    if (!loading && feedRef.current && !startPostId) {
      feedRef.current.scrollTop = 0;
    }
  }, [loading, tab, startPostId]);

  // Infinite scroll only up to current batch limit (50 per batch).
  const handleFeedScroll = () => {
    const el = feedRef.current;
    if (!el || loadingMore || !hasMore) return;
    if (reels.length >= batchLimit) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - el.clientHeight * 2) {
      void loadMore();
    }
  };

  const PULL_THRESHOLD = 70;
  const BOTTOM_PULL_THRESHOLD = 55;

  const refreshReels = async () => {
    const fresh = (await refresh()).filter((reel) => secureUrl(reel.mediaUrl));
    const seenIds = seenReelIdsRef.current ?? readSavedOrder(REEL_SEEN_KEY) ?? allReels.map((reel) => reel.id);
    const seen = new Set(seenIds);
    const itemsById = new Map([...allReels, ...fresh].map((reel) => [reel.id, reel]));
    const items = [...itemsById.values()];
    const newIds = fresh.filter((reel) => !seen.has(reel.id)).map((reel) => reel.id);
    reelOrderRef.current = refreshOrderIds(items, reelOrderRef.current, newIds);
    const nextSeen = [...new Set([...seenIds, ...items.map((reel) => reel.id)])];
    seenReelIdsRef.current = nextSeen;
    saveOrder(REEL_SEEN_KEY, nextSeen);
    setBatchLimit(REEL_BATCH_SIZE);
    setReelOrderReady(true);
    feedRef.current?.scrollTo({ top: 0, behavior: "auto" });
  };

  const clearBottomTimer = () => {
    if (bottomHoldTimerRef.current) {
      clearTimeout(bottomHoldTimerRef.current);
      bottomHoldTimerRef.current = null;
    }
  };

  const onTouchStart = (e: React.TouchEvent) => {
    const el = feedRef.current;
    if (!el || refreshing) return;
    const y = e.touches[0]?.clientY ?? null;
    if (y == null) return;
    if (el.scrollTop <= 2) {
      pullStartRef.current = y;
    }
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 8;
    if (atBottom && hasMoreInBatch && visibleReels.length >= REEL_BATCH_SIZE) {
      bottomPullStartRef.current = y;
    }
  };

  const onTouchMove = (e: React.TouchEvent) => {
    const el = feedRef.current;
    if (!el) return;
    const curY = e.touches[0]?.clientY;
    if (curY == null) return;

    // Top pull-to-refresh
    if (pullStartRef.current != null) {
      if (el.scrollTop > 2) {
        pullStartRef.current = null;
        setPull(0);
      } else {
        const delta = curY - pullStartRef.current;
        if (delta > 0) setPull(Math.min(delta * 0.5, 100));
      }
    }

    // Bottom pull-up & hold to load next 50 reels (no button)
    if (bottomPullStartRef.current != null) {
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 12;
      if (!atBottom) {
        bottomPullStartRef.current = null;
        setBottomPull(0);
        clearBottomTimer();
        return;
      }
      const upDelta = bottomPullStartRef.current - curY;
      if (upDelta > 0) {
        const nextPull = Math.min(upDelta * 0.5, 90);
        setBottomPull(nextPull);
        if (nextPull >= BOTTOM_PULL_THRESHOLD && !bottomHoldTimerRef.current) {
          bottomHoldTimerRef.current = setTimeout(() => {
            bottomPullStartRef.current = null;
            setBottomPull(0);
            clearBottomTimer();
            loadNextBatch();
          }, 350);
        }
      }
    }
  };

  const onTouchEnd = () => {
    if (pullStartRef.current != null && pull >= PULL_THRESHOLD) {
      void refreshReels();
    }
    if (bottomPullStartRef.current != null && bottomPull >= BOTTOM_PULL_THRESHOLD) {
      loadNextBatch();
    }
    pullStartRef.current = null;
    bottomPullStartRef.current = null;
    clearBottomTimer();
    setPull(0);
    setBottomPull(0);
  };


  return (
    <div className="fixed inset-0 mx-auto w-full max-w-md bg-black">
      <header className="absolute top-0 left-0 right-0 h-14 flex items-center justify-center gap-6 px-5 z-10 bg-gradient-to-b from-black/60 to-transparent">
        <button
          onClick={() => setTab("reels")}
          className={`text-xl transition-colors ${tab === "reels" ? "font-bold text-white" : "font-semibold text-white/50"}`}
        >
          Reels
        </button>
        <button
          onClick={() => setTab("friends")}
          className={`text-xl transition-colors ${tab === "friends" ? "font-bold text-white" : "font-semibold text-white/50"}`}
        >
          Friends
        </button>
      </header>

      {/* Tag filter bar hidden on Reels per owner request */}
      <div className="hidden">
        <TagFilterBar tags={tags} active={tag} onChange={setTag} dark trending={trending} />
      </div>

      {(pull > 0 || refreshing) && (
        <div
          className="pointer-events-none absolute left-0 right-0 top-24 z-20 flex justify-center"
          style={{ transform: `translateY(${refreshing ? 0 : Math.min(pull, 60) - 20}px)` }}
        >
          <div className="w-10 h-10 rounded-full bg-black/60 backdrop-blur flex items-center justify-center">
            <Loader2
              size={20}
              className={`text-sky-400 ${refreshing ? "animate-spin" : ""}`}
              style={refreshing ? undefined : { transform: `rotate(${pull * 3}deg)` }}
            />
          </div>
        </div>
      )}


      {loading ? (
        <div className="h-full flex items-center justify-center">
          <Loader2 className="animate-spin text-sky-400" />
        </div>
      ) : reels.length === 0 ? (
        <p className="h-full flex items-center justify-center text-sm text-white/60 px-8 text-center">
          {tag ? `No reels tagged #${tag}.` : "No reels yet. Post a video to see it here!"}
        </p>
      ) : (
        <div
          key={tab}
          ref={feedRef}

          onScroll={handleFeedScroll}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          onTouchCancel={onTouchEnd}
          className="h-full overflow-y-auto snap-y snap-mandatory pb-16"
        >

                   {visibleReels.map((p) => (
            <div key={p.id} className="h-[calc(100dvh-4rem)]">
              <Reel
                post={p}
                muted={muted}
                onToggleMute={() => setMuted((m) => { userMutedRef.current = !m; return !m; })}
                onOpenProfile={onOpenProfile}
              />
            </div>
          ))}
          {(loadingMore || bottomPull > 10) && (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="animate-spin text-sky-400" size={22} />
            </div>
          )}
          {!hasMoreInBatch && !loadingMore && visibleReels.length > 0 && (
            <p className="py-6 text-center text-xs text-white/40">
              You're all caught up
            </p>
          )} 
        </div>
      )}
    </div>
  );
}
