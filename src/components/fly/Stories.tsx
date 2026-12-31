import { useBackClose } from "@/hooks/useBackClose";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  Eye,
  BellOff,
  Share2,
  Flag,
  Heart,
  Camera,
  CopyCheck,
  ImagePlus,
  Music,
  Link2,
  Loader2,
  MoreVertical,
  Plus,
  Send,
  SmilePlus,
  Trash2,
  X,
} from "lucide-react";
import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";

import { db, isVideoFile, secureUrl, uploadToCloudinary } from "../../lib/firebase";
import { useAuth } from "./AuthContext";
import { fetchProfile, sendMessage } from "./chat";
import { notifyUpload } from "../../lib/appNotifications";
import { Avatar } from "./Avatar";
import type { Story } from "./types";
import { AddToHighlightSheet } from "./Highlights";
import {
  NOTE_MAX,
  deleteNote,
  saveNote,
  subscribeNotes,
  type UserNote,
} from "./notes";



const STORY_TTL = 24 * 60 * 60 * 1000; // 24 hours
const STORY_DURATION = 15000; // 15s per image story

function toMillis(value: unknown): number {
  if (value && typeof value === "object" && "toMillis" in (value as object)) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return typeof value === "number" ? value : Date.now();
}

function timeAgo(ts: number): string {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h`;
}

function useStories() {
  const [stories, setStories] = useState<Story[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = query(collection(db, "stories"), orderBy("createdAt", "desc"));
    return onSnapshot(
      q,
      (snap) => {
        const now = Date.now();
        setStories(
          snap.docs
            .map((d) => {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const data: any = d.data();
              return {
                id: d.id,
                authorId: data.authorId ?? "",
                authorName: data.authorName ?? "Anonymous",
                authorUsername: data.authorUsername ?? "user",
                authorPhoto: data.authorPhoto ?? "",
                mediaUrl: data.mediaUrl ?? "",
                mediaType: data.mediaType ?? "image",
                musicUrl: data.musicUrl ?? "",
                musicName: data.musicName ?? "",
                createdAt: toMillis(data.createdAt),
                reactions: (data.reactions as Record<string, string>) ?? {},
                views: (data.views as Record<string, number>) ?? {},
                audience: data.audience === "followers" ? "followers" : "public",
                allowedIds: (data.allowedIds as string[]) ?? [],
                hiddenFrom: (data.hiddenFrom as string[]) ?? [],
                                poll: data.poll ?? null,
              } as Story;
            })
            .filter((s) => s.mediaUrl && now - s.createdAt < STORY_TTL),
        );
        setLoading(false);
      },
      () => setLoading(false),
    );
  }, []);

  return { stories, loading };
}

interface StoryGroup {
  authorId: string;
  authorName: string;
  authorPhoto: string;
  stories: Story[];
}

const TEXT_BGS = [
  "linear-gradient(135deg,#f97316,#ec4899)",
  "linear-gradient(135deg,#0ea5e9,#6366f1)",
  "linear-gradient(135deg,#a855f7,#ec4899)",
  "linear-gradient(135deg,#059669,#84cc16)",
  "linear-gradient(135deg,#111827,#4b5563)",
  "linear-gradient(135deg,#f43f5e,#fbbf24)",
];
const TEXT_BG_STOPS: [string, string][] = [
  ["#f97316", "#ec4899"],
  ["#0ea5e9", "#6366f1"],
  ["#a855f7", "#ec4899"],
  ["#059669", "#84cc16"],
  ["#111827", "#4b5563"],
  ["#f43f5e", "#fbbf24"],
];

function wrapLines(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const w of para.split(" ")) {
      const t = line ? `${line} ${w}` : w;
      if (ctx.measureText(t).width > max && line) {
        out.push(line);
        line = w;
      } else line = t;
    }
    out.push(line);
  }
  return out;
}

export const STORY_FILTERS = [
  { n: "Normal", f: "none" },
  { n: "Warm", f: "sepia(0.35) saturate(1.4)" },
  { n: "B&W", f: "grayscale(1)" },
  { n: "Vivid", f: "saturate(1.8) contrast(1.1)" },
  { n: "Cool", f: "hue-rotate(20deg) saturate(1.2)" },
  { n: "Fade", f: "contrast(0.85) brightness(1.1)" },
];
const STICKERS = ["😍", "😂", "🔥", "❤️", "👍", "🎉", "🌸", "⭐", "😎", "🥳", "💯", "🙏", "🌙", "☀️", "🌾", "🎂"];
type StickerItem = { e: string; x: number; y: number };

/** Renders a text story (or a photo with a caption) into a 1080x1920 JPEG. */
async function renderStoryImage(
  text: string,
  bgIdx: number,
  photo?: File,
  extra?: { filter?: string; stickers?: StickerItem[] },
): Promise<File> {
  const W = 1080, H = 1920;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  if (photo) {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    const img = new Image();
    img.src = URL.createObjectURL(photo);
    await img.decode();
    const s = Math.min(W / img.width, H / img.height);
    const w = img.width * s, h = img.height * s;
    if (extra?.filter && extra.filter !== "none") ctx.filter = extra.filter;
    ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
    ctx.filter = "none";
  } else {
    const [a, b] = TEXT_BG_STOPS[bgIdx]!;
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  if (text.trim()) {
    const size = photo ? 64 : text.length > 120 ? 70 : 96;
    ctx.font = `bold ${size}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const lines = wrapLines(ctx, text.trim(), W - 160);
    const lh = size * 1.3;
    const startY = (photo ? H * 0.78 : H / 2) - ((lines.length - 1) * lh) / 2;
    lines.forEach((l, i) => {
      const y = startY + i * lh;
      if (photo) {
        const tw = ctx.measureText(l).width;
        ctx.fillStyle = "rgba(0,0,0,0.55)";
        ctx.fillRect(W / 2 - tw / 2 - 24, y - lh / 2, tw + 48, lh);
      }
      ctx.fillStyle = "#fff";
      ctx.fillText(l, W / 2, y);
    });
  }
  for (const st of extra?.stickers ?? []) {
    ctx.font = "160px system-ui, 'Apple Color Emoji', 'Noto Color Emoji', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(st.e, st.x * W, st.y * H);
  }
  const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.9));
  return new File([blob], "story.jpg", { type: "image/jpeg" });
}

const SONG_TAGS = ["Bangla", "Romantic", "Birthday", "Sad", "Party", "Islamic", "Hindi", "Lofi"];

/** Online song search (free iTunes preview clips, 30s). */
function SongPicker({ onClose, onPick }: { onClose: () => void; onPick: (s: { url: string; name: string }) => void }) {
  useBackClose(onClose);
  const [q, setQ] = useState("Bangla");
  const [list, setList] = useState<{ id: number; name: string; artist: string; art: string; url: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState("");
  const audioRef = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const term = q.trim();
    if (!term) return;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`https://itunes.apple.com/search?media=music&entity=song&limit=30&term=${encodeURIComponent(term)}`);
        const j = (await r.json()) as { results: { trackId: number; trackName: string; artistName: string; artworkUrl60: string; previewUrl?: string }[] };
        setList(j.results.filter((x) => x.previewUrl).map((x) => ({ id: x.trackId, name: x.trackName, artist: x.artistName, art: x.artworkUrl60, url: x.previewUrl! })));
      } catch {
        setList([]);
      } finally {
        setLoading(false);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [q]);
  const play = (url: string) => {
    const a = audioRef.current;
    if (!a) return;
    if (playing === url) { a.pause(); setPlaying(""); return; }
    a.src = url; void a.play(); setPlaying(url);
  };
  return (
    <div className="fixed inset-0 z-[70] bg-white flex flex-col">
      <audio ref={audioRef} onEnded={() => setPlaying("")} />
      <div className="flex items-center gap-2 px-3 h-14 border-b border-gray-100">
        <button onClick={onClose} aria-label="Close" className="text-gray-700"><X size={24} /></button>
        <h2 className="font-bold text-gray-900">Add a song to your story</h2>
      </div>
      <div className="p-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search music" className="w-full h-10 px-4 rounded-full bg-gray-100 text-gray-900 outline-none" />
        <div className="flex gap-2 overflow-x-auto mt-3">
          {SONG_TAGS.map((t) => (
            <button key={t} onClick={() => setQ(t)} className={`shrink-0 px-3 h-8 rounded-full text-xs font-semibold ${q === t ? "bg-sky-500 text-white" : "bg-gray-100 text-gray-800"}`}>{t}</button>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        {loading && <div className="flex justify-center py-6"><Loader2 className="animate-spin text-gray-500" /></div>}
        {!loading && list.length === 0 && <p className="text-center text-sm text-gray-500 py-6">No songs found</p>}
        {list.map((s) => (
          <div key={s.id} className="flex items-center gap-3 px-3 py-2">
            <button onClick={() => play(s.url)} className="relative shrink-0" aria-label="Preview">
              <img src={s.art} alt="" className="w-12 h-12 rounded-lg" />
              <span className="absolute inset-0 flex items-center justify-center text-white text-lg bg-black/30 rounded-lg">{playing === s.url ? "❚❚" : "▶"}</span>
            </button>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-gray-900 truncate">{s.name}</p>
              <p className="text-xs text-gray-500 truncate">{s.artist}</p>
            </div>
            <button onClick={() => { audioRef.current?.pause(); onPick({ url: s.url, name: `${s.name} · ${s.artist}` }); }} className="px-3 h-8 rounded-full bg-sky-500 text-white text-xs font-semibold">Use</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function StoryPrivacySheet({
  audience, hiddenFrom, onChange, onClose,
}: {
  audience: "public" | "followers";
  hiddenFrom: string[];
  onChange: (a: "public" | "followers", h: string[]) => void;
  onClose: () => void;
}) {
  useBackClose(onClose);
  const { profile } = useAuth();
  const [people, setPeople] = useState<{ uid: string; name: string; photo: string }[]>([]);
  useEffect(() => {
    const ids = [...new Set([...(profile?.followers ?? []), ...(profile?.following ?? [])])].slice(0, 60);
    void Promise.all(ids.map((id) => fetchProfile(id).catch(() => null))).then((list) =>
      setPeople(list.filter(Boolean).map((p) => ({ uid: p!.uid, name: p!.displayName || p!.username, photo: p!.photoURL }))),
    );
  }, [profile]);
  const toggle = (uid: string) =>
    onChange(audience, hiddenFrom.includes(uid) ? hiddenFrom.filter((x) => x !== uid) : [...hiddenFrom, uid]);
  return (
    <div className="fixed inset-0 z-[80] bg-black/50 flex items-end" onClick={onClose}>
      <div className="w-full max-h-[80vh] overflow-y-auto bg-white rounded-t-3xl p-4 pb-8" onClick={(e) => e.stopPropagation()}>
        <div className="w-10 h-1 rounded-full bg-gray-300 mx-auto mb-3" />
        <h3 className="text-base font-bold text-gray-900">Who can see your story?</h3>
        {([
          ["public", "🌐 Public", "Anyone on Fly"],
          ["followers", "👥 Followers", "Only people who follow you"],
        ] as const).map(([v, label, sub]) => (
          <button key={v} onClick={() => onChange(v, hiddenFrom)}
            className="w-full flex items-center justify-between py-3 border-b border-gray-100 text-left">
            <span><span className="block text-sm font-semibold text-gray-900">{label}</span>
              <span className="block text-xs text-gray-500">{sub}</span></span>
            <span className={`w-5 h-5 rounded-full border-2 ${audience === v ? "border-sky-500 bg-sky-500" : "border-gray-300"}`} />
          </button>
        ))}
        <h4 className="mt-4 text-sm font-bold text-gray-900">Hide story from</h4>
        {people.length === 0 && <p className="text-xs text-gray-500 mt-1">No followers yet</p>}
        {people.map((p) => (
          <button key={p.uid} onClick={() => toggle(p.uid)} className="w-full flex items-center gap-3 py-2">
            <Avatar src={p.photo} alt={p.name} size={36} />
            <span className="flex-1 text-left text-sm text-gray-900">{p.name}</span>
            <span className={`w-5 h-5 rounded border-2 ${hiddenFrom.includes(p.uid) ? "border-red-500 bg-red-500" : "border-gray-300"}`} />
          </button>
        ))}
        <button onClick={onClose} className="mt-4 w-full h-11 rounded-2xl bg-sky-500 text-white font-semibold">Done</button>
      </div>
    </div>
  );
}

function AddStoryModal({ onClose }: { onClose: () => void }) {
  useBackClose(onClose);
      // Create story খোলার সময় চলমান ভিডিও ও অডিও পজ হবে, আর ব্যাক করলে আবার চালু হবে
  useEffect(() => {
    const pausedVideos: HTMLVideoElement[] = [];
    const pausedAudios: HTMLAudioElement[] = [];
    document.querySelectorAll<HTMLVideoElement>("video").forEach((v) => {
      if (!v.paused) {
        v.pause();
        pausedVideos.push(v);
      }
    });
    document.querySelectorAll<HTMLAudioElement>("audio").forEach((a) => {
      if (!a.paused) {
        a.pause();
        pausedAudios.push(a);
      }
    });
    return () => {
      pausedVideos.forEach((v) => {
        if (v.isConnected) v.play().catch(() => {});
      });
      pausedAudios.forEach((a) => {
        if (a.isConnected) a.play().catch(() => {});
      });
    };
  }, []);
  const { ensureUserProfile } = useAuth();
  const [mode, setMode] = useState<"pick" | "text" | "media">("pick");
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [idx, setIdx] = useState(0);
  const [text, setText] = useState("");
  const [bg, setBg] = useState(0);
  const [music, setMusic] = useState<File | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [gallery, setGallery] = useState<{ file: File; url: string }[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [multi, setMulti] = useState(false);
  const [durations, setDurations] = useState<Record<number, number>>({});
  const [song, setSong] = useState<{ url: string; name: string } | null>(null);
  const [showSongs, setShowSongs] = useState(false);
  const [stickers, setStickers] = useState<StickerItem[]>([]);
  const [filterIdx, setFilterIdx] = useState(0);
  const [audience, setAudience] = useState<"public" | "followers">("public");
  const [hiddenFrom, setHiddenFrom] = useState<string[]>([]);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQ, setPollQ] = useState("");
  const [pollOpt1, setPollOpt1] = useState("");
  const [pollOpt2, setPollOpt2] = useState("");
  
  const loadGallery = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!list.length) return;
    const items = list.map((file) => ({ file, url: URL.createObjectURL(file) }));
    if (!multi && items.length === 1) {
      useFiles(items.map((i) => i.file));
      return;
    }
    setGallery((g) => [...items, ...g]);
    setMulti(true);
  };

  const useFiles = (list: File[]) => {
    setFiles(list);
    setPreviews(list.map((f) => URL.createObjectURL(f)));
    setIdx(0);
    setMode("media");
  };

  const toggleSel = (i: number) => {
    if (!multi) {
      useFiles([gallery[i]!.file]);
      return;
    }
    setSelected((s) => (s.includes(i) ? s.filter((x) => x !== i) : [...s, i]));
  };

  const submit = async () => {
    setBusy("Uploading…");
    setError("");
    try {
      const profile = await ensureUserProfile();
      let musicUrl = "";
      if (music) {
        setBusy("Uploading music…");
        musicUrl = (await uploadToCloudinary(music)).url;
      } else if (song) {
        musicUrl = song.url;
      }
      const extra = { filter: STORY_FILTERS[filterIdx]!.f, stickers };
      const decorated = !!text.trim() || stickers.length > 0 || filterIdx !== 0;
      const toUpload: File[] =
        mode === "text"
          ? [await renderStoryImage(text, bg, undefined, extra)]
          : await Promise.all(
              files.map((f, i) =>
                i === 0 && decorated && !isVideoFile(f)
                  ? renderStoryImage(text, bg, f, extra)
                  : Promise.resolve(f),
              ),
            );
      for (let i = 0; i < toUpload.length; i++) {
        const f = toUpload[i]!;
        setBusy(`Uploading ${i + 1}/${toUpload.length}…`);
        const uploaded = await uploadToCloudinary(f);
        const storyMediaType =
          uploaded.resourceType || (isVideoFile(f) ? "video" : "image");
        await addDoc(collection(db, "stories"), {
          authorId: profile.uid,
          authorName: profile.displayName,
          authorUsername: profile.username,
          authorPhoto: profile.photoURL,
          mediaUrl: uploaded.url,
          mediaType: storyMediaType,
          musicUrl,
          musicName: music?.name ?? song?.name ?? "",
          audience,
          allowedIds: audience === "followers" ? (profile.followers ?? []) : [],
          hiddenFrom,
                    poll:
            pollQ.trim() && pollOpt1.trim() && pollOpt2.trim()
              ? {
                  question: pollQ.trim(),
                  options: [
                    { text: pollOpt1.trim(), votes: [] },
                    { text: pollOpt2.trim(), votes: [] },
                  ],
                }
              : null,
          createdAt: serverTimestamp(),
        });
        if (i === 0)
          void notifyUpload({
            type: "story",
            actorId: profile.uid,
            actorName: profile.displayName,
            actorPhoto: profile.photoURL,
            followers: profile.followers,
            mediaUrl: storyMediaType === "image" ? uploaded.url : "",
          });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add story");
    } finally {
      setBusy("");
    }
  };

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

  const musicInput = (
    <label className="flex items-center gap-2 px-3 h-9 rounded-full bg-white/20 text-white text-xs font-semibold cursor-pointer">
      <Music size={16} />
      <span className="max-w-[140px] truncate">{music ? music.name : "File"}</span>
      <input
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => {
          setMusic(e.target.files?.[0] ?? null);
          setSong(null);
        }}
      />
    </label>
  );
  const songButton = (
    <button
      onClick={() => setShowSongs(true)}
      className="flex items-center gap-2 px-3 h-9 rounded-full bg-white/20 text-white text-xs font-semibold"
    >
      <Music size={16} />
      <span className="max-w-[120px] truncate">{song ? song.name : "Songs"}</span>
    </button>
  );

  if (mode === "text" || mode === "media") {
    const cur = files[idx];
    return (
      <div className="fixed inset-0 z-[60] bg-black flex flex-col">
        <div className="flex items-center justify-between p-3">
          <button
            onClick={() => (mode === "text" ? setMode("pick") : setMode("pick"))}
            className="text-white"
            aria-label="Back"
          >
            <X size={26} />
          </button>
          <div className="flex gap-2">
            {songButton}
            {musicInput}
            {(music || song) && (
              <button onClick={() => { setMusic(null); setSong(null); }} className="text-white/70 text-xs">
                Remove
              </button>
            )}
          </div>
        </div>
                <div
          ref={stageRef}
          onClick={(e) => {
            if (e.target === stageRef.current) textareaRef.current?.focus();
          }}
          className="flex-1 mx-3 rounded-2xl overflow-hidden relative flex items-center justify-center cursor-text"
          style={{ background: mode === "text" ? TEXT_BGS[bg] : "#000" }}
        >
          {mode === "media" && cur &&
            (isVideoFile(cur) ? (
              <video src={previews[idx]} controls className="max-h-full max-w-full" />
            ) : (
              <img
                src={previews[idx]}
                alt="preview"
                className="max-h-full max-w-full object-contain"
                style={{ filter: idx === 0 ? STORY_FILTERS[filterIdx]!.f : "none" }}
              />
            ))}
          {(mode === "text" || (cur && !isVideoFile(cur) && idx === 0)) &&
            stickers.map((st, si) => (
              <div
                key={si}
                className="absolute z-20 select-none touch-none cursor-move -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
                style={{ left: `${st.x * 100}%`, top: `${st.y * 100}%` }}
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).closest("button")) return;
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (!(e.buttons & 1) && e.pointerType === "mouse") return;
                  if (!(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) return;
                  const r = stageRef.current?.getBoundingClientRect();
                  if (!r) return;
                  const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
                  const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
                  setStickers((s) => s.map((o, j) => (j === si ? { ...o, x, y } : o)));
                }}
              >
                <span className="text-6xl">{st.e}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setStickers((s) => s.filter((_, j) => j !== si));
                  }}
                  className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-red-500 text-white text-xs font-bold flex items-center justify-center shadow-lg active:scale-90 border border-white"
                  aria-label="Delete sticker"
                >
                  ✕
                </button>
              </div>
            ))}
          {(mode === "text" || (cur && !isVideoFile(cur) && idx === 0)) && (
            <>
              <textarea
                ref={textareaRef}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={mode === "text" ? "Start typing" : "Add text…"}
                className={`absolute inset-x-4 bg-transparent text-white text-center font-bold outline-none resize-none placeholder:text-white/60 z-10 ${
                  mode === "text" ? "top-1/3 text-3xl h-1/3" : "bottom-6 text-xl h-24 [text-shadow:0_1px_4px_rgba(0,0,0,.8)]"
                }`}
              />
              {text.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => setText("")}
                  className="absolute top-3 right-3 z-30 px-3 py-1 rounded-full bg-black/60 text-white text-xs font-semibold backdrop-blur-md flex items-center gap-1 active:scale-95 shadow-md border border-white/20"
                >
                  ✕ Clear text
                </button>
              )}
            </>
          )}

          {files.length > 1 && (
            <div className="absolute top-2 inset-x-0 flex justify-center gap-1">
              {files.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setIdx(i)}
                  className={`w-2 h-2 rounded-full ${i === idx ? "bg-white" : "bg-white/40"}`}
                />
              ))}
            </div>
          )}
        </div>
        {mode === "text" && (
          <div className="flex gap-2 justify-center py-3">
            {TEXT_BGS.map((b, i) => (
              <button
                key={i}
                onClick={() => setBg(i)}
                className={`w-8 h-8 rounded-full ${bg === i ? "ring-2 ring-white" : ""}`}
                style={{ background: b }}
              />
            ))}
          </div>
        )}
        {mode === "media" && cur && !isVideoFile(cur) && idx === 0 && (
          <div className="flex gap-2 overflow-x-auto px-3 pt-3">
            {STORY_FILTERS.map((f, i) => (
              <button
                key={f.n}
                onClick={() => setFilterIdx(i)}
                className={`shrink-0 px-3 h-8 rounded-full text-xs font-semibold ${filterIdx === i ? "bg-white text-black" : "bg-white/20 text-white"}`}
              >
                {f.n}
              </button>
            ))}
          </div>
        )}
        {(mode === "text" || (cur && !isVideoFile(cur) && idx === 0)) && (
          <div className="flex gap-1 overflow-x-auto px-3 pt-2">
            {STICKERS.map((e) => (
              <button
                key={e}
                onClick={() => setStickers((s) => [...s, { e, x: 0.5, y: 0.4 }])}
                className="shrink-0 w-10 h-10 text-2xl"
                aria-label={`Add sticker ${e}`}
              >
                {e}
              </button>
            ))}
          </div>
        )}
                <div className="px-3 pt-2">
          <button
            type="button"
            onClick={() => setPollOpen((v) => !v)}
            className={`px-3 h-8 rounded-full text-xs font-semibold ${pollOpen ? "bg-white text-black" : "bg-white/20 text-white"}`}
          >
            {pollQ.trim() && pollOpt1.trim() && pollOpt2.trim() ? "✓ Poll added" : "📊 Add Poll"}
          </button>
          {pollOpen && (
            <div className="mt-2 p-3 rounded-2xl bg-black/50 backdrop-blur-md space-y-2 border border-white/15">
              <input
                value={pollQ}
                onChange={(e) => setPollQ(e.target.value)}
                placeholder="Ask a question..."
                className="w-full h-9 px-3 rounded-xl bg-white/15 text-white text-sm placeholder:text-white/60 outline-none"
              />
              <input
                value={pollOpt1}
                onChange={(e) => setPollOpt1(e.target.value)}
                placeholder="Option 1"
                className="w-full h-9 px-3 rounded-xl bg-white/15 text-white text-sm placeholder:text-white/60 outline-none"
              />
              <input
                value={pollOpt2}
                onChange={(e) => setPollOpt2(e.target.value)}
                placeholder="Option 2"
                className="w-full h-9 px-3 rounded-xl bg-white/15 text-white text-sm placeholder:text-white/60 outline-none"
              />
            </div>
          )}
        </div>
        {showSongs && (
          <SongPicker
            onClose={() => setShowSongs(false)}
            onPick={(s) => {
              setSong(s);
              setMusic(null);
              setShowSongs(false);
            }}
          />
        )}
        {error && <p className="text-sm text-red-300 text-center px-4">{error}</p>}
        {privacyOpen && (
          <StoryPrivacySheet
            audience={audience}
            hiddenFrom={hiddenFrom}
            onChange={(a, h) => { setAudience(a); setHiddenFrom(h); }}
            onClose={() => setPrivacyOpen(false)}
          />
        )}
        <div className="p-3 flex justify-between items-center gap-2">
          <button
            onClick={() => setPrivacyOpen(true)}
            className="h-11 px-4 rounded-2xl bg-white/15 text-white text-sm font-semibold"
          >
            {audience === "public" ? "🌐 Public" : "👥 Followers"}
            {hiddenFrom.length ? ` · Hidden ${hiddenFrom.length}` : ""}
          </button>
                    <button
            onClick={submit}
            disabled={
              !!busy ||
              (mode === "text"
                ? !text.trim() && !song && !music && stickers.length === 0
                : files.length === 0)
            }
            className="h-11 px-6 rounded-2xl bg-gradient-to-r from-sky-500 to-cyan-500 text-white font-semibold flex items-center gap-2 disabled:opacity-50"
          >

            {busy && <Loader2 size={16} className="animate-spin" />}
            {busy || (files.length > 1 ? `Share ${files.length} stories` : "Share to story")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[60] bg-white flex flex-col">
      <div className="flex items-center justify-between px-4 h-14 border-b border-gray-100">
        <button onClick={onClose} className="text-gray-700" aria-label="Close">
          <X size={24} />
        </button>
        <h2 className="text-base font-bold text-gray-900">Create story</h2>
        <span className="w-6" />
      </div>
      <div className="grid grid-cols-3 gap-2 p-3">
        <button
          onClick={() => setMode("text")}
          className="h-32 rounded-2xl bg-gradient-to-br from-sky-400 to-blue-600 text-white flex flex-col items-center justify-center gap-2"
        >
          <span className="w-10 h-10 rounded-full bg-white/25 flex items-center justify-center font-bold">Aa</span>
          <span className="text-sm font-semibold">Text</span>
        </button>
        <label className="h-32 rounded-2xl bg-gradient-to-br from-pink-500 to-orange-400 text-white flex flex-col items-center justify-center gap-2 cursor-pointer">
          <span className="w-10 h-10 rounded-full bg-white/25 flex items-center justify-center"><Music size={20} /></span>
          <span className="text-sm font-semibold">Music</span>
          <input
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                setMusic(f);
                setMode("text");
              }
            }}
          />
        </label>
        <label className="h-32 rounded-2xl bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white flex flex-col items-center justify-center gap-2 cursor-pointer">
          <span className="w-10 h-10 rounded-full bg-white/25 flex items-center justify-center"><Camera size={20} /></span>
          <span className="text-sm font-semibold">Camera</span>
          <input
            type="file"
            accept="image/*,video/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) useFiles([f]);
            }}
          />
        </label>
      </div>
      <div className="flex items-center justify-between px-4 py-2">
        <span className="font-semibold text-gray-900">Gallery</span>
        <button
          onClick={() => {
            setMulti((m) => !m);
            setSelected([]);
          }}
          className={`flex items-center gap-1 text-sm font-semibold px-3 h-8 rounded-full ${multi ? "bg-sky-500 text-white" : "bg-gray-100 text-gray-700"}`}
        >
          <CopyCheck size={16} /> Select multiple
        </button>
      </div>
      <div className="flex-1 overflow-y-auto grid grid-cols-3 gap-0.5 content-start">
        <label className="aspect-[3/4] bg-gray-100 flex flex-col items-center justify-center gap-1 text-gray-500 cursor-pointer">
          <ImagePlus size={28} />
          <span className="text-xs">Open gallery</span>
          <input type="file" accept="image/*,video/*" multiple className="hidden" onChange={loadGallery} />
        </label>
        {gallery.map((g, i) => {
          const pos = selected.indexOf(i);
          return (
            <button key={g.url} onClick={() => toggleSel(i)} className="relative aspect-[3/4] bg-black overflow-hidden">
              {isVideoFile(g.file) ? (
                <video
                  src={g.url}
                  muted
                  preload="metadata"
                  className="w-full h-full object-cover"
                  onLoadedMetadata={(e) => {
                    const d = e.currentTarget.duration;
                    setDurations((p) => ({ ...p, [i]: d }));
                  }}
                />
              ) : (
                <img src={g.url} alt="" className="w-full h-full object-cover" />
              )}
              {isVideoFile(g.file) && durations[i] != null && (
                <span className="absolute bottom-1 right-1 text-[10px] font-semibold text-white bg-black/50 rounded px-1">
                  {fmt(durations[i]!)}
                </span>
              )}
              {multi && (
                <span className={`absolute top-1 right-1 w-6 h-6 rounded-full border-2 border-white text-xs font-bold flex items-center justify-center ${pos >= 0 ? "bg-sky-500 text-white" : "bg-black/30"}`}>
                  {pos >= 0 ? pos + 1 : ""}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {multi && selected.length > 0 && (
        <div className="p-3 border-t border-gray-100">
          <button
            onClick={() => useFiles(selected.map((i) => gallery[i]!.file))}
            className="w-full h-11 rounded-2xl bg-gradient-to-r from-sky-500 to-cyan-500 text-white font-semibold"
          >
            Next ({selected.length})
          </button>
        </div>
      )}
    </div>
  );
}

const VIEWED_KEY = "fly_viewed_story_ids";

function readViewedIds(): string[] {
  try {
    const raw = localStorage.getItem(VIEWED_KEY);
    const parsed = raw ? (JSON.parse(raw) as string[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const MUTED_KEY = "fly_muted_story_authors";
function readMuted(): string[] {
  try {
    const raw = localStorage.getItem(MUTED_KEY);
    const parsed = raw ? (JSON.parse(raw) as string[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
function writeMuted(ids: string[]) {
  try {
    localStorage.setItem(MUTED_KEY, JSON.stringify(ids));
  } catch {
    /* ignore */
  }
}

const REACTION_EMOJIS = ["Love", "Laugh", "Surprised", "Sad", "Like", "Fire"];

// Stored reaction values stay the same words (backward compatible), but the UI
// always renders the matching emoji glyph instead of the plain text.
const REACTION_GLYPHS: Record<string, string> = {
  Love: "❤️",
  Laugh: "😂",
  Surprised: "😮",
  Sad: "😢",
  Like: "👍",
  Fire: "🔥",
};

const reactionGlyph = (value?: string) =>
  (value && REACTION_GLYPHS[value]) || value || "";

// Tapping the same emoji again removes the reaction (undo); tapping a
// different one switches it, since each user only ever has one reaction.
async function reactToStory(
  storyId: string,
  uid: string,
  emoji: string,
  current?: string,
) {
  const remove = current === emoji;
  await setDoc(
    doc(db, "stories", storyId),
    { reactions: { [uid]: remove ? deleteField() : emoji } },
    { merge: true },
  );
}

function StoryViewer({
  groups,
  startGroup,
  onClose,
  onStoryViewed,
  onAddMore,
  onMute,
}: {
  groups: StoryGroup[];
  startGroup: number;
  onClose: () => void;
  onStoryViewed: (storyId: string) => void;
  onAddMore?: () => void;
  onMute?: (authorId: string) => void;
}) {
  const { user } = useAuth();
  const [gi, setGi] = useState(startGroup);
  const [si, setSi] = useState(0);
  const [progress, setProgress] = useState(0);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [highlightOpen, setHighlightOpen] = useState(false);
  const [menuNote, setMenuNote] = useState("");

  const [replySent, setReplySent] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const musicRef = useRef<HTMLAudioElement | null>(null);
  const musicStoryId = groups[gi]?.stories[si]?.id;
  
    // Play the story song; stop it when story changes, viewer closes, or app is minimized.
  useEffect(() => {
    const a = musicRef.current;
    if (!a) return;
    let alive = true;
    const tryPlay = () => {
      if (alive && !document.hidden) a.play().catch(() => {});
    };
    tryPlay();
    const once = () => {
      tryPlay();
      window.removeEventListener("pointerdown", once);
    };
    window.addEventListener("pointerdown", once);

    // Pause audio & video when app is minimized / sent to background, resume when back
    const handleVisibility = () => {
      if (document.hidden) {
        a.pause();
        videoRef.current?.pause();
      } else if (alive) {
        a.play().catch(() => {});
        videoRef.current?.play().catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handleVisibility);
    window.addEventListener("blur", handleVisibility);
    window.addEventListener("focus", handleVisibility);

    return () => {
      alive = false;
      window.removeEventListener("pointerdown", once);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handleVisibility);
      window.removeEventListener("blur", handleVisibility);
      window.removeEventListener("focus", handleVisibility);
      a.pause();
    };
  }, [musicStoryId]);

      // স্টোরি ওপেন হলে ব্যাকগ্রাউন্ড ভিডিও ও অডিও পজ হবে, আর ব্যাক করলে আবার চালু হবে
  useEffect(() => {
    const pausedVideos: HTMLVideoElement[] = [];
    const pausedAudios: HTMLAudioElement[] = [];
    document.querySelectorAll<HTMLVideoElement>("video").forEach((v) => {
      if (v !== videoRef.current && !v.paused) {
        v.pause();
        pausedVideos.push(v);
      }
    });
    document.querySelectorAll<HTMLAudioElement>("audio").forEach((a) => {
      if (a !== musicRef.current && !a.paused) {
        a.pause();
        pausedAudios.push(a);
      }
    });
    return () => {
      pausedVideos.forEach((v) => {
        if (v.isConnected) v.play().catch(() => {});
      });
      pausedAudios.forEach((a) => {
        if (a.isConnected) a.play().catch(() => {});
      });
    };
  }, []);

  const group = groups[gi];
  const story = group?.stories[si];

  const myReaction = user ? story?.reactions?.[user.uid] : undefined;

  const reactionCounts = useMemo<[string, number][]>(() => {
    const counts = new Map<string, number>();
    Object.values(story?.reactions ?? {}).forEach((emoji) => {
      if (!emoji) return;
      counts.set(emoji, (counts.get(emoji) ?? 0) + 1);
    });
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [story?.reactions]);

  const totalReactions = reactionCounts.reduce((sum, [, c]) => sum + c, 0);

  // "Who reacted" list (Facebook-style)
  const [reactorsOpen, setReactorsOpen] = useState(false);
  const [reactors, setReactors] = useState<
    { uid: string; name: string; photo: string; emoji: string }[]
  >([]);
  const [reactorsLoading, setReactorsLoading] = useState(false);

  const reactorsOpenRef = useRef(false);
  reactorsOpenRef.current = reactorsOpen;

  useEffect(() => {
    if (!reactorsOpen || !story) return;
    const reacts = story.reactions ?? {};
    const views = story.views ?? {};
    const uids = [...new Set([...Object.keys(views), ...Object.keys(reacts)])]
      .filter((uid) => uid !== story.authorId)
      .sort((a, b) => (views[b] ?? 0) - (views[a] ?? 0));
    let cancelled = false;
    setReactorsLoading(true);
    void Promise.all(
      uids.map(async (uid) => {
        const profile = await fetchProfile(uid).catch(() => null);
        return {
          uid,
          emoji: (reacts[uid] as string) ?? "",
          name: profile?.displayName ?? "Anonymous",
          photo: profile?.photoURL ?? "",
        };
      }),
    ).then((list) => {
      if (cancelled) return;
      setReactors(list);
      setReactorsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [reactorsOpen, story?.id, story?.reactions, story?.views]);


  const sendReply = async () => {
    if (!user || !story || !reply.trim()) return;
    setSending(true);
    try {
      // Story comments land in the author's inbox together with the story
      // media itself, so they see what the comment is about.
      const media = secureUrl(story.mediaUrl)
        ? {
            url: secureUrl(story.mediaUrl),
            type: story.mediaType === "video" ? "video" : "image",
            name: "Story",
          }
        : undefined;
      await sendMessage(user.uid, story.authorId, reply.trim(), media);
      setReply("");
      setReplySent(true);
      setTimeout(() => setReplySent(false), 2000);
    } catch {
      /* ignore */
    } finally {
      setSending(false);
    }
  };

  const next = () => {
    if (!group) return;
    if (si < group.stories.length - 1) {
      setSi(si + 1);
    } else if (gi < groups.length - 1) {
      setGi(gi + 1);
      setSi(0);
    } else {
      onClose();
    }
  };

  const prev = () => {
    if (si > 0) {
      setSi(si - 1);
    } else if (gi > 0) {
      const pg = groups[gi - 1];
      setGi(gi - 1);
      setSi(Math.max(0, (pg?.stories.length ?? 1) - 1));
    }
  };

  const menuOpenRef = useRef(false);
  menuOpenRef.current = menuOpen;

  // Press-and-hold pauses the story; swipe left/right jumps between people.
  const [held, setHeld] = useState(false);
  const heldRef = useRef(false);
  heldRef.current = held;
  const pressRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingRef = useRef(false);
  typingRef.current = reply.length > 0;

  const nextGroup = () => {
    if (gi < groups.length - 1) {
      setGi(gi + 1);
      setSi(0);
    } else onClose();
  };
  const prevGroup = () => {
    if (gi > 0) {
      setGi(gi - 1);
      setSi(0);
    }
  };
    const onPressStart = (e: React.PointerEvent) => {
    pressRef.current = { x: e.clientX, y: e.clientY, t: Date.now() };
    if (holdTimer.current) clearTimeout(holdTimer.current);
    // ২৮০ মিলিসেকেন্ড ধরে রাখলে পজ হবে (ফেসবুক স্টাইল)
    holdTimer.current = setTimeout(() => setHeld(true), 280);
  };

  const onPressEnd = (e: React.PointerEvent, side: "left" | "right") => {
    if (holdTimer.current) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    const start = pressRef.current;
    pressRef.current = null;
    const wasHeld = heldRef.current;
    setHeld(false);
    if (!start) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    // সোয়াইপ করলে অন্য জনের স্টোরি আসবে
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) nextGroup();
      else prevGroup();
      return;
    }
    if (dy < -80 && story && user?.uid === story.authorId) {
      setReactorsOpen(true);
      return;
    }
    if (dy > 100) {
      onClose();
      return;
    }

    // যদি চেপে ধরে রাখা হয়েছিল, আঙুল ছাড়লে শুধু প্লে চলবে (স্টোরি বদলাবে না)
    if (wasHeld) return;

    // আলতো ট্যাপ: বামে আগের স্টোরি, ডানে পরের স্টোরি/পরের ব্যক্তি
    if (side === "left") prev();
    else next();
  };

  const onPressCancel = () => {
    if (holdTimer.current) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    pressRef.current = null;
    setHeld(false);
  };


  // Pause playback while the options sheet is open (like Facebook).
  useEffect(() => {
    const v = videoRef.current;
    const a = musicRef.current;
    if (menuOpen || reactorsOpen || held) {
      v?.pause();
      a?.pause();
    } else {
      v?.play().catch(() => {});
      a?.play().catch(() => {});
    }
  }, [menuOpen, reactorsOpen, held]);


  useEffect(() => {
    if (!story) return;
    onStoryViewed(story.id);
    if (user && user.uid !== story.authorId && !story.views?.[user.uid]) {
      setDoc(
        doc(db, "stories", story.id),
        { views: { [user.uid]: Date.now() } },
        { merge: true },
      ).catch(() => {});
    }
    setProgress(0);
    if (story.mediaType === "video") {
      const v = videoRef.current;
      v?.play().catch(() => {});
      return;
    }
    let last = Date.now();
    let elapsed = 0;
    const timer = setInterval(() => {
      const now = Date.now();
      const delta = now - last;
      last = now;
      if (menuOpenRef.current || reactorsOpenRef.current || heldRef.current || typingRef.current || document.hidden) return;
      elapsed += delta;
      const p = elapsed / STORY_DURATION;
      if (p >= 1) {
        clearInterval(timer);
        next();
      } else {
        setProgress(p);
      }
    }, 50);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gi, si, story?.id]);


  if (!group || !story) return null;

  return (
    <div className="fixed inset-0 z-[70] bg-black flex items-center justify-center">
      <div className="relative w-full max-w-md h-full sm:h-[90vh] bg-black sm:rounded-2xl overflow-hidden">
        {/* progress bars */}
        <div className="absolute top-3 left-3 right-3 z-20 flex gap-1">
          {group.stories.map((s, i) => (
            <div key={s.id} className="flex-1 h-0.5 rounded bg-white/30 overflow-hidden">
              <div
                className="h-full bg-white"
                style={{
                  width: i < si ? "100%" : i === si ? `${progress * 100}%` : "0%",
                }}
              />
            </div>
          ))}
        </div>

        {/* header */}
        <div className={`absolute top-6 left-3 right-3 z-20 flex items-center gap-2 transition-opacity duration-150 ${held ? "opacity-0 pointer-events-none" : "opacity-100"}`}>
          <Avatar uid={group.authorId} src={group.authorPhoto} alt={group.authorName} size={32} />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-white truncate">
              {group.authorName}
            </p>
            <p className="text-[11px] text-white/70">{timeAgo(story.createdAt)}</p>
          </div>
          <button
            onClick={() => { setMenuNote(""); setMenuOpen(true); }}
            aria-label="Story options"
            className="text-white/90 p-1"
          >
            <MoreVertical size={22} />
          </button>
          <button
            onClick={onClose}
            aria-label="Close stories"
            className="text-white/90 p-1"
          >
            <X size={24} />
          </button>
        </div>

        {/* Facebook-style story options sheet */}
        {menuOpen && (
          <div
            className="absolute inset-0 z-40 bg-black/50 flex items-end"
            onClick={() => setMenuOpen(false)}
          >
            <div
              className="w-full bg-white rounded-t-3xl p-2 pb-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto my-2 h-1 w-10 rounded-full bg-gray-300" />
              {menuNote && (
                <p className="px-4 py-2 text-sm text-sky-600">{menuNote}</p>
              )}
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(secureUrl(story.mediaUrl));
                    setMenuNote("Link copied");
                  } catch {
                    setMenuNote("Could not copy link");
                  }
                }}
                className="w-full flex items-center gap-3 px-4 py-3 text-gray-900 active:bg-gray-50 rounded-2xl"
              >
                <Link2 size={20} />
                <span className="text-sm font-medium">Copy link</span>
              </button>
              <button
                onClick={async () => {
                  const url = secureUrl(story.mediaUrl);
                  try {
                    if (navigator.share) {
                      await navigator.share({ title: `${group.authorName}'s story`, url });
                    } else {
                      await navigator.clipboard.writeText(url);
                      setMenuNote("Link copied, paste it to share");
                    }
                  } catch {
                    /* cancelled */
                  }
                }}
                className="w-full flex items-center gap-3 px-4 py-3 text-gray-900 active:bg-gray-50 rounded-2xl"
              >
                <Share2 size={20} />
                <span className="text-sm font-medium">Share story</span>
              </button>
              {user?.uid === story.authorId && (
                <>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      setReactorsOpen(true);
                    }}
                    className="w-full flex items-center gap-3 px-4 py-3 text-gray-900 active:bg-gray-50 rounded-2xl"
                  >
                    <Eye size={20} />
                    <span className="text-sm font-medium">
                      Viewers ({Object.keys(story.views ?? {}).length})
                    </span>
                  </button>
                  {onAddMore && (
                    <button
                      onClick={() => {
                        setMenuOpen(false);
                        onAddMore();
                      }}
                      className="w-full flex items-center gap-3 px-4 py-3 text-gray-900 active:bg-gray-50 rounded-2xl"
                    >
                      <Plus size={20} />
                      <span className="text-sm font-medium">Add to story</span>
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      setHighlightOpen(true);
                    }}
                    className="w-full flex items-center gap-3 px-4 py-3 text-gray-900 active:bg-gray-50 rounded-2xl"
                  >
                    <Heart size={20} />
                    <span className="text-sm font-medium">Add to highlight</span>
                  </button>
                </>
              )}
              {user && user.uid !== story.authorId && onMute && (
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    onMute(story.authorId);
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 text-gray-900 active:bg-gray-50 rounded-2xl"
                >
                  <BellOff size={20} />
                  <span className="text-sm font-medium">Mute {group.authorName}'s stories</span>
                </button>
              )}
              <a
                href={secureUrl(story.mediaUrl)}
                target="_blank"
                rel="noreferrer"
                download
                className="w-full flex items-center gap-3 px-4 py-3 text-gray-900 active:bg-gray-50 rounded-2xl"
              >
                <Download size={20} />
                <span className="text-sm font-medium">
                  Save {story.mediaType === "video" ? "video" : "photo"}
                </span>
              </a>
              {user?.uid === story.authorId ? (
                <button
                  onClick={async () => {
                    try {
                      await deleteDoc(doc(db, "stories", story.id));
                      setMenuOpen(false);
                      next();
                    } catch {
                      setMenuNote("Could not delete story");
                    }
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 text-red-600 active:bg-red-50 rounded-2xl"
                >
                  <Trash2 size={20} />
                  <span className="text-sm font-medium">Delete story</span>
                </button>
              ) : (
                <button
                  onClick={() => setMenuNote("Thanks, we received your report")}
                  className="w-full flex items-center gap-3 px-4 py-3 text-gray-900 active:bg-gray-50 rounded-2xl"
                >
                  <Flag size={20} />
                  <span className="text-sm font-medium">Report story</span>
                </button>
              )}
            </div>
          </div>
        )}

        {highlightOpen && user && (
          <AddToHighlightSheet
            uid={user.uid}
            item={{ mediaUrl: story.mediaUrl, mediaType: story.mediaType, storyId: story.id }}
            onClose={() => setHighlightOpen(false)}
          />
        )}

        {/* Who reacted sheet */}
        {reactorsOpen && (
          <div
            className="absolute inset-0 z-40 bg-black/50 flex items-end"
            onClick={() => setReactorsOpen(false)}
          >
            <div
              className="w-full max-h-[60%] overflow-y-auto bg-white rounded-t-3xl p-2 pb-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto my-2 h-1 w-10 rounded-full bg-gray-300" />
              <p className="px-4 pb-2 text-sm font-semibold text-gray-900">
                Viewers ({Object.keys(story.views ?? {}).length}) · Reactions ({totalReactions})
              </p>
              {reactorsLoading ? (
                <div className="flex justify-center py-6 text-gray-400">
                  <Loader2 size={20} className="animate-spin" />
                </div>
              ) : reactors.length === 0 ? (
                <p className="px-4 py-4 text-sm text-gray-500">No viewers yet</p>
              ) : (
                reactors.map((r) => (
                  <div
                    key={r.uid}
                    className="flex items-center gap-3 px-4 py-2.5"
                  >
                    <Avatar src={r.photo} alt={r.name} size={36} />
                    <div className="flex-1 min-w-0">
                      <p className="truncate text-sm font-medium text-gray-900">{r.name}</p>
                      {story.views?.[r.uid] ? (
                        <p className="text-[11px] text-gray-500">Seen {timeAgo(story.views[r.uid]!)} ago</p>
                      ) : null}
                    </div>
                    <span className="text-lg">{reactionGlyph(r.emoji)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}




        {/* media */}
        {story.musicUrl && (
          <audio
            key={story.id}
            src={secureUrl(story.musicUrl)}
            autoPlay
            loop
            playsInline
            className="hidden"
            ref={musicRef}
          />
        )}
        {story.musicUrl && (
          <div className="absolute top-16 left-3 z-20 flex items-center gap-1 text-white text-xs bg-black/40 rounded-full px-2 py-1 max-w-[70%]">
            <Music size={12} /> <span className="truncate">{story.musicName || "Music"}</span>
          </div>
        )}
        {story.mediaType === "video" ? (
          <video
            ref={videoRef}
            src={secureUrl(story.mediaUrl)}
            className="w-full h-full object-contain"
            playsInline
            onEnded={next}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (v.duration) setProgress(v.currentTime / v.duration);
            }}
          />
        ) : (
          <img
            src={secureUrl(story.mediaUrl)}
            alt={`${group.authorName}'s story`}
            className="w-full h-full object-contain"
          />
        )}
        {story.poll && story.poll.options.length > 0 && (() => {
          const totalVotes = story.poll.options.reduce((sum, o) => sum + (o.votes?.length ?? 0), 0);
          const myVoteIdx = user ? story.poll.options.findIndex((o) => o.votes?.includes(user.uid)) : -1;
          const vote = async (optIdx: number) => {
            if (!user || !story.poll) return;
            const nextOptions = story.poll.options.map((o, idx) => {
              const filtered = (o.votes ?? []).filter((id) => id !== user.uid);
              return idx === optIdx ? { ...o, votes: [...filtered, user.uid] } : { ...o, votes: filtered };
            });
            await setDoc(doc(db, "stories", story.id), { poll: { ...story.poll, options: nextOptions } }, { merge: true });
          };
          return (
            <div className={`absolute inset-x-6 top-1/2 -translate-y-1/2 z-20 transition-opacity duration-150 ${held ? "opacity-0 pointer-events-none" : "opacity-100"}`}>
              <div className="bg-black/60 backdrop-blur-md border border-white/20 rounded-2xl p-4 shadow-xl space-y-2.5">
                <p className="text-white font-bold text-sm text-center">{story.poll.question}</p>
                {story.poll.options.map((opt, oi) => {
                  const count = opt.votes?.length ?? 0;
                  const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                  const picked = myVoteIdx === oi;
                  return (
                    <button
                      key={oi}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void vote(oi);
                      }}
                      className={`relative w-full overflow-hidden rounded-xl border text-left px-3 py-2.5 text-sm font-semibold transition ${picked ? "border-sky-400 text-white" : "border-white/25 text-white"}`}
                    >
                      <div
                        className={`absolute inset-y-0 left-0 transition-all ${picked ? "bg-sky-500/50" : "bg-white/20"}`}
                        style={{ width: `${myVoteIdx >= 0 ? pct : 0}%` }}
                      />
                      <span className="relative flex justify-between items-center gap-2">
                        <span className="truncate">{opt.text}</span>
                        {myVoteIdx >= 0 && <span className="text-xs opacity-90 shrink-0">{pct}% ({count})</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}
        
                {/* tap zones */}
        <button
          aria-label="Previous story"
          onPointerDown={onPressStart}
          onPointerUp={(e) => onPressEnd(e, "left")}
          onPointerCancel={onPressCancel}
          onPointerLeave={onPressCancel}
          onContextMenu={(e) => e.preventDefault()}
          className="absolute left-0 top-0 bottom-0 w-1/3 z-10 touch-none select-none"
        />
        <button
          aria-label="Next story"
          onPointerDown={onPressStart}
          onPointerUp={(e) => onPressEnd(e, "right")}
          onPointerCancel={onPressCancel}
          onPointerLeave={onPressCancel}
          onContextMenu={(e) => e.preventDefault()}
          className="absolute right-0 top-0 bottom-0 w-2/3 z-10 touch-none select-none"
        />

        {/* top & bottom gradients (Instagram-style readability) */}
        <div className="absolute top-0 left-0 right-0 h-28 z-10 bg-gradient-to-b from-black/60 to-transparent pointer-events-none" />
        <div className="absolute bottom-0 left-0 right-0 h-32 z-10 bg-gradient-to-t from-black/60 to-transparent pointer-events-none" />

               {/* reactions + reply bar (Facebook style lifted above navigation bar) */}
        <div className={`absolute bottom-8 sm:bottom-6 left-4 right-4 z-20 space-y-2.5 pb-[env(safe-area-inset-bottom,0px)] transition-opacity duration-150 ${held ? "opacity-0 pointer-events-none" : "opacity-100"}`}>
          {reactionCounts.length > 0 && (
            <button
              onClick={() => {
                if (user?.uid === story.authorId) setReactorsOpen(true);
              }}
              aria-label={
                user?.uid === story.authorId ? "See who reacted" : "Reactions"
              }
              className="flex gap-1.5 flex-wrap items-center text-left"
            >
              {reactionCounts.map(([emoji, count]) => (
                <span
                  key={emoji}
                  className="bg-black/40 backdrop-blur-md border border-white/20 rounded-full px-2.5 py-0.5 text-base text-white flex items-center gap-1 shadow-md"
                >
                  {reactionGlyph(emoji)}
                  <span className="text-xs font-semibold">{count}</span>
                </span>
              ))}
              {user?.uid === story.authorId && (
                <span className="text-[11px] text-white/80 ml-1 underline drop-shadow">
                  {totalReactions} reaction{totalReactions === 1 ? "" : "s"}
                </span>
              )}
            </button>
          )}

          {showReactions && (
            <div className="flex items-center justify-between bg-black/40 backdrop-blur-md border border-white/20 rounded-full px-3.5 py-2 shadow-lg">
              {REACTION_EMOJIS.map((emoji) => {
                const mine = myReaction === emoji;
                return (
                  <button
                    key={emoji}
                    aria-label={mine ? `Remove ${emoji} reaction` : `React ${emoji}`}
                    onClick={() => {
                      if (!user) return;
                      reactToStory(story.id, user.uid, emoji, myReaction).catch(
                        () => {},
                      );
                    }}
                    className={`text-2xl leading-none transition-transform active:scale-125 ${
                      mine ? "scale-125 drop-shadow" : "opacity-85"
                    }`}
                  >
                    {reactionGlyph(emoji)}
                  </button>
                );
              })}
            </div>
          )}

          {/* Facebook-style bottom bar */}
          <div className="flex items-center gap-2.5">
            {user && user.uid !== story.authorId ? (
              <>
                <div className="relative flex-1 min-w-0">
                  <input
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") sendReply();
                    }}
                    placeholder="Send a message..."
                    className="w-full h-11 px-4 rounded-full bg-black/30 backdrop-blur-md border border-white/40 text-sm text-white placeholder-white/70 outline-none focus:border-white shadow-md"
                  />
                </div>
                <button
                  onClick={() => {
                    if (!user) return;
                    reactToStory(story.id, user.uid, "Love", myReaction).catch(
                      () => {},
                    );
                  }}
                  aria-label={myReaction === "Love" ? "Remove like" : "Like story"}
                  className="h-11 w-11 flex items-center justify-center rounded-full bg-black/30 backdrop-blur-md border border-white/30 text-white active:scale-90 transition-transform shadow-md"
                >
                  <Heart
                    size={22}
                    fill={myReaction === "Love" ? "#ef4444" : "none"}
                    className={myReaction === "Love" ? "text-red-500" : "text-white"}
                  />
                </button>
                <button
                  onClick={() => setShowReactions((v) => !v)}
                  aria-label="More reactions"
                  className="h-11 w-11 flex items-center justify-center rounded-full bg-black/30 backdrop-blur-md border border-white/30 text-white active:scale-90 transition-transform shadow-md"
                >
                  <SmilePlus size={22} />
                </button>
                {reply.trim() && (
                  <button
                    onClick={sendReply}
                    disabled={sending || !reply.trim()}
                    aria-label="Send reply"
                    className="h-11 w-11 flex items-center justify-center rounded-full bg-sky-500 text-white disabled:opacity-40 active:scale-90 transition-transform shadow-md"
                  >
                    {sending ? (
                      <Loader2 size={20} className="animate-spin" />
                    ) : (
                      <Send size={20} />
                    )}
                  </button>
                )}
              </>
            ) : user?.uid === story.authorId ? (
              <div className="flex items-center justify-between w-full">
                <button
                  onClick={() => setReactorsOpen(true)}
                  aria-label="See viewers"
                  className="flex items-center gap-2 text-white text-sm font-semibold active:scale-95 bg-black/40 backdrop-blur-md px-4 py-2 rounded-full border border-white/20 shadow-md"
                >
                  <Eye size={18} />
                  <span>{Object.keys(story.views ?? {}).length}</span>
                  <span className="text-xs font-normal text-white/80">Viewers</span>
                </button>
                {onAddMore && (
                  <button
                    onClick={onAddMore}
                    aria-label="Add to story"
                    className="flex items-center gap-1.5 h-10 px-4 rounded-full bg-white/20 hover:bg-white/30 backdrop-blur-md text-white text-xs font-semibold active:scale-95 border border-white/20 shadow-md"
                  >
                    <Plus size={16} /> Add more
                  </button>
                )}
              </div>
            ) : (

          
              <button
                onClick={() => setShowReactions((v) => !v)}
                aria-label="Reactions"
                className="ml-auto text-white active:scale-90 transition-transform"
              >
                <SmilePlus size={24} />
              </button>
            )}
          </div>
          {replySent && (
            <p className="text-[11px] text-white/80 text-center">Comment sent ✓</p>
          )}
        </div>

      </div>
    </div>
  );
}

export function StoriesBar() {
  const { user, profile, ensureUserProfile } = useAuth();
  const { stories, loading } = useStories();
  const [adding, setAdding] = useState(false);
  const [viewer, setViewer] = useState<number | null>(null);
  const [viewedIds, setViewedIds] = useState<Set<string>>(new Set());
  const [muted, setMuted] = useState<string[]>([]);
  useEffect(() => setMuted(readMuted()), []);
  const [notes, setNotes] = useState<UserNote[]>([]);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteView, setNoteView] = useState<UserNote | null>(null);

  useEffect(() => subscribeNotes(setNotes), []);


  // Seen status is stored on the user profile in Firestore so it stays
  // correct across devices; localStorage is only an instant local cache.
  useEffect(() => {
    setViewedIds(new Set(readViewedIds()));
  }, []);

  useEffect(() => {
    if (!user) return;
    return onSnapshot(doc(db, "users", user.uid), (snap) => {
      if (!snap.exists()) return;
      const ids = (snap.data()["viewedStoryIds"] as string[] | undefined) ?? [];
      const mutedIds = (snap.data()["mutedStoryAuthors"] as string[] | undefined) ?? [];
      if (mutedIds.length) {
        setMuted((prev) => {
          const m = [...new Set([...prev, ...mutedIds])];
          writeMuted(m);
          return m;
        });
      }
      setViewedIds((prev) => {
        const merged = new Set(prev);
        ids.forEach((id) => merged.add(id));
        return merged;
      });
    });
  }, [user]);

  const markViewed = (storyId: string) => {
    setViewedIds((prev) => {
      if (prev.has(storyId)) return prev;
      const nextSet = new Set(prev);
      nextSet.add(storyId);
      try {
        localStorage.setItem(
          VIEWED_KEY,
          JSON.stringify([...readViewedIds(), storyId].slice(-500)),
        );
      } catch {
        /* ignore */
      }
      return nextSet;
    });
    if (user) {
      setDoc(
        doc(db, "users", user.uid),
        { viewedStoryIds: arrayUnion(storyId) },
        { merge: true },
      ).catch(() => {});
    }
  };


  const groups = useMemo<StoryGroup[]>(() => {
    const map = new Map<string, StoryGroup>();
    for (const s of stories) {
      if (muted.includes(s.authorId)) continue;
      if (s.authorId !== user?.uid) {
        if (!user) { if (s.audience === "followers") continue; }
        else {
          if (s.hiddenFrom?.includes(user.uid)) continue;
          if (s.audience === "followers" && !s.allowedIds?.includes(user.uid)) continue;
        }
      }
      const g = map.get(s.authorId);
      if (g) {
        g.stories.push(s);
      } else {
        map.set(s.authorId, {
          authorId: s.authorId,
          authorName: s.authorName,
          authorPhoto: s.authorPhoto,
          stories: [s],
        });
      }
    }
    // oldest first inside each group so viewing starts at the first story
    const arr = [...map.values()];
    arr.forEach((g) => g.stories.sort((a, b) => a.createdAt - b.createdAt));
    // Your own story comes first, like Facebook/Instagram.
    arr.sort((a, b) => (a.authorId === user?.uid ? -1 : b.authorId === user?.uid ? 1 : 0));
    return arr;
  }, [stories, muted, user?.uid]);

  const myNote = notes.find((n) => n.uid === user?.uid) ?? null;
  const noteFor = (uid: string) => notes.find((n) => n.uid === uid) ?? null;
  const noteOnly = notes.filter(
    (n) => n.uid !== user?.uid && !groups.some((g) => g.authorId === n.uid),
  );

  return (
    <>
      <div className="flex gap-3 overflow-x-auto px-4 py-3 border-b border-gray-100">
        {/* your story */}
        <div className="flex flex-col items-center gap-1 shrink-0">
          <button
            onClick={() => {
              setNoteDraft(myNote?.text ?? "");
              setNoteOpen(true);
            }}
            className="max-w-[92px] rounded-2xl rounded-bl-sm bg-gray-100 px-2.5 py-1 text-[10px] leading-tight text-gray-600 line-clamp-2 text-left"
          >
            {myNote?.text || "Post a note..."}
          </button>
          <button
            onClick={() => setAdding(true)}
            className="flex flex-col items-center gap-1"
          >
            <div className="relative">
              <div className="p-[2px] rounded-full bg-gray-200">
                <Avatar
                  uid={user?.uid}
                  src={profile?.photoURL ?? ""}
                  alt="Your story"
                  size={56}
                  className="ring-2 ring-white"
                />
              </div>
              <div className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-sky-500 border-2 border-white flex items-center justify-center text-white">
                <Plus size={12} strokeWidth={3} />
              </div>
            </div>
            <span className="text-[11px] text-gray-600 w-16 truncate text-center">
              Your story
            </span>
          </button>
        </div>

        {loading ? (
          <div className="flex items-center px-4">
            <Loader2 size={18} className="animate-spin text-sky-400" />
          </div>
        ) : (
          groups.map((g, i) => {
            const hasUnviewed = g.stories.some((s) => !viewedIds.has(s.id));
            const note = noteFor(g.authorId);
            return (
              <div
                key={g.authorId}
                className="flex flex-col items-center gap-1 shrink-0"
              >
                {note && g.authorId !== user?.uid ? (
                  <button
                    onClick={() => setNoteView(note)}
                    className="max-w-[92px] rounded-2xl rounded-bl-sm bg-gray-100 px-2.5 py-1 text-[10px] leading-tight text-gray-600 line-clamp-2 text-left"
                  >
                    {note.text}
                  </button>
                ) : (
                  <span className="h-[26px]" />
                )}
                <button
                  onClick={() => setViewer(i)}
                  className="flex flex-col items-center gap-1"
                >
                  {(() => {
                    const latest = g.stories[g.stories.length - 1]!;
                    const src = secureUrl(latest.mediaUrl);
                    return (
                      <div
                        className={`relative p-[2.5px] rounded-2xl shadow-md ${
                          hasUnviewed
                            ? "bg-gradient-to-tr from-sky-400 via-cyan-400 to-fuchsia-400"
                            : "bg-gray-300"
                        }`}
                      >
                        <div className="relative w-[68px] h-[100px] rounded-[14px] overflow-hidden bg-gray-900 ring-2 ring-white">
                          {latest.mediaType === "video" ? (
                            <video
                              src={`${src}#t=0.1`}
                              muted
                              playsInline
                              preload="metadata"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <img
                              src={src}
                              alt={`${g.authorName}'s story`}
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                          )}
                          <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/50" />
                          <div className="absolute top-1 left-1 rounded-full ring-2 ring-sky-400">
                            <Avatar
                              uid={g.authorId}
                              src={g.authorPhoto}
                              alt={g.authorName}
                              size={24}
                            />
                          </div>
                          {g.stories.length > 1 && (
                            <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-black/60 text-white text-[10px] font-bold flex items-center justify-center">
                              {g.stories.length}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                  <span className="text-[11px] font-medium text-gray-700 w-[72px] truncate text-center">
                    {g.authorId === user?.uid ? "You" : g.authorName}
                  </span>
                </button>
              </div>
            );
          })
        )}

        {noteOnly.map((n) => (
          <div key={n.uid} className="flex flex-col items-center gap-1 shrink-0">
            <button
              onClick={() => setNoteView(n)}
              className="max-w-[92px] rounded-2xl rounded-bl-sm bg-gray-100 px-2.5 py-1 text-[10px] leading-tight text-gray-600 line-clamp-2 text-left"
            >
              {n.text}
            </button>
            <button
              onClick={() => setNoteView(n)}
              className="flex flex-col items-center gap-1"
            >
              <div className="p-[2px] rounded-full bg-gray-200">
                <Avatar
                  uid={n.uid}
                  src={n.authorPhoto}
                  alt={n.authorName}
                  size={56}
                  className="ring-2 ring-white"
                />
              </div>
              <span className="text-[11px] text-gray-600 w-16 truncate text-center">
                {n.authorName}
              </span>
            </button>
          </div>
        ))}
      </div>

      {noteOpen && (
        <div className="fixed inset-0 z-[60] bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center">
          <div className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-gray-900">New note</h2>
              <button
                onClick={() => setNoteOpen(false)}
                className="text-gray-400"
                aria-label="Close"
              >
                <X size={22} />
              </button>
            </div>
            <p className="text-xs text-gray-500 mb-2">
              Share what's on your mind — it disappears after 24 hours.
            </p>
            <textarea
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value.slice(0, NOTE_MAX))}
              rows={3}
              autoFocus
              placeholder="Post a note..."
              className="w-full rounded-2xl bg-gray-100 px-3 py-2 text-sm text-gray-800 outline-none"
            />
            <div className="mt-1 text-right text-[11px] text-gray-400">
              {noteDraft.length}/{NOTE_MAX}
            </div>
            <div className="mt-3 flex gap-2">
              {myNote && (
                <button
                  onClick={async () => {
                    if (!user) return;
                    setNoteBusy(true);
                    try {
                      await deleteNote(user.uid);
                      setNoteOpen(false);
                    } finally {
                      setNoteBusy(false);
                    }
                  }}
                  disabled={noteBusy}
                  className="rounded-full border border-gray-200 px-4 py-2 text-sm font-medium text-red-500 disabled:opacity-50"
                >
                  Delete
                </button>
              )}
              <button
                onClick={async () => {
                  if (!user || !noteDraft.trim()) return;
                  setNoteBusy(true);
                  try {
                    const profile = await ensureUserProfile();
                    await saveNote(
                      profile.uid,
                      noteDraft,
                      profile.displayName,
                      profile.photoURL,
                    );
                    setNoteOpen(false);
                  } finally {
                    setNoteBusy(false);
                  }
                }}
                disabled={noteBusy || !noteDraft.trim()}
                className="flex-1 rounded-full bg-sky-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                {noteBusy ? "Sharing..." : "Share"}
              </button>
            </div>
          </div>
        </div>
      )}

      {noteView && (
        <div
          className="fixed inset-0 z-[60] bg-black/40 backdrop-blur-sm flex items-center justify-center px-6"
          onClick={() => setNoteView(null)}
        >
          <div
            className="w-full max-w-xs rounded-3xl bg-white p-5 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <Avatar
              uid={noteView.uid}
              src={noteView.authorPhoto}
              alt={noteView.authorName}
              size={56}
              className="mx-auto"
            />
            <p className="mt-3 text-sm font-semibold text-gray-900">
              {noteView.authorName}
            </p>
            <p className="mt-2 rounded-2xl bg-gray-100 px-3 py-2 text-sm text-gray-700">
              {noteView.text}
            </p>
            <p className="mt-2 text-[11px] text-gray-400">
              {timeAgo(noteView.createdAt)} ago
            </p>
          </div>
        </div>
      )}

      {adding && <AddStoryModal onClose={() => setAdding(false)} />}
      {viewer !== null && (
        <StoryViewer
          groups={groups}
          startGroup={viewer}
          onClose={() => setViewer(null)}
          onStoryViewed={markViewed}
          onAddMore={() => {
            setViewer(null);
            setAdding(true);
          }}
          onMute={(authorId) => {
            const nextMuted = [...new Set([...muted, authorId])];
            setMuted(nextMuted);
            writeMuted(nextMuted);
            if (user) {
              setDoc(
                doc(db, "users", user.uid),
                { mutedStoryAuthors: arrayUnion(authorId) },
                { merge: true },
              ).catch(() => {});
            }
            setViewer(null);
          }}
        />
      )}
    </>
  );
}
