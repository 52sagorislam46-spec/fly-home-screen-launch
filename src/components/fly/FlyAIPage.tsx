import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { collection, getDocs, limit, query, where } from "firebase/firestore";
import { ArrowLeft, Bot, Camera, Copy, Download, FileAudio, ImagePlus, Images, Loader2, Mail, MessageCircle, Mic, Pencil, Send, Square, Trash2, Volume2, X } from "lucide-react";
import { saveMedia } from "./saveMedia";
import { db } from "../../lib/firebase";
import { fetchProfile, sendMessage } from "./chat";
import type { UserProfile } from "./types";
import { ImageLightbox } from "./ImageLightbox";
import { useAuth } from "./AuthContext";
import { aiHistoryKey, AI_WELCOME } from "./flyAiHistory";

type Item =
  | { role: "user" | "assistant"; content: string; image?: string; images?: string[] }
  | { role: "error"; content: string };

const ADMIN_EMAIL = "52sagorislam46@gmail.com";
const ADMIN_USERNAMES = ["52sagorislam46", "52sagorislam46-spec"];

async function compressImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = url; });
  const s = Math.min(1, 2048 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * s);
  c.height = Math.round(img.height * s);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  return c.toDataURL("image/jpeg", 0.92);
}

async function findAdmin(): Promise<UserProfile | null> {
  for (const u of ADMIN_USERNAMES) {
    const snap = await getDocs(query(collection(db, "users"), where("username", "==", u), limit(1)));
    const d = snap.docs[0];
    if (d) return fetchProfile(d.id);
  }
  const snap = await getDocs(query(collection(db, "users"), where("email", "==", ADMIN_EMAIL), limit(1)));
  const d = snap.docs[0];
  return d ? fetchProfile(d.id) : null;
}

export function FlyAIPage({
  onBack,
  onOpenChat,
}: {
  onBack: () => void;
  onOpenChat: (p: UserProfile) => void;
}) {
  const { user } = useAuth();
  const storeKey = aiHistoryKey(user?.uid);
  const [items, setItems] = useState<Item[]>([{ role: "assistant", content: AI_WELCOME }]);
  const [loaded, setLoaded] = useState(false);

  // নিরাপদভাবে চ্যাট হিস্টোরি সেভ করার ফাংশন (মেমরি কোটা ফুল না করে)
  const saveHistory = (key: string, currentItems: Item[]) => {
    try {
      if (!currentItems || currentItems.length === 0) return;
      const valid = currentItems.filter((m) => m.role !== "error");
      if (valid.length <= 1 && valid[0]?.content === AI_WELCOME) return;

      try {
        localStorage.setItem(key, JSON.stringify(valid));
      } catch {
        // মেমরির লিমিট পার হলে বড় ছবিগুলো বাদ দিয়ে টেক্সট নিরাপদ রাখা
        const stripped = valid.map((m) => {
          if ("image" in m || "images" in m) {
            const copy = { ...m };
            delete (copy as any).image;
            delete (copy as any).images;
            return copy;
          }
          return m;
        });
        localStorage.setItem(key, JSON.stringify(stripped));
      }
      window.dispatchEvent(new Event("storage"));
    } catch { /* ignore */ }
  };

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storeKey);
      const saved = raw ? (JSON.parse(raw) as Item[]) : null;
      if (Array.isArray(saved) && saved.length > 0) setItems(saved);
    } catch { /* ignore */ }
    setLoaded(true);
  }, [storeKey]);

  useEffect(() => {
    if (!loaded) return;
    saveHistory(storeKey, items);
  }, [items, loaded, storeKey]);

  const itemsRef = useRef(items);
  itemsRef.current = items;
  useEffect(() => {
    return () => {
      saveHistory(storeKey, itemsRef.current);
    };
  }, [storeKey]);

  const clearChat = () => {
    if (!window.confirm("পুরো Fly AI চ্যাট হিস্টোরি মুছে ফেলবেন?")) return;
    localStorage.removeItem(storeKey);
    setItems([{ role: "assistant", content: AI_WELCOME }]);
    window.dispatchEvent(new Event("storage"));
  };

  const [text, setText] = useState("");
  const [imageMode, setImageMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [adminBusy, setAdminBusy] = useState(false);
  const [attaches, setAttaches] = useState<string[]>([]);
  const attach = attaches[0] ?? null;
  const setAttach = (v: string | null) => setAttaches(v ? [v] : []);
  const [listening, setListening] = useState(false);
  const [voiceSend, setVoiceSend] = useState(false);
  const [menu, setMenu] = useState<number | null>(null);
  const [toast, setToast] = useState("");
  const [viewImg, setViewImg] = useState<string | null>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<{ stop: () => void } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const flash = (t: string) => { setToast(t); setTimeout(() => setToast(""), 1600); };

  // Voice (owner's cloned voice) for AI replies: play + download.
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const voiceCache = useRef(new Map<string, string>());
  const [voiceBusy, setVoiceBusy] = useState<number | null>(null);
  const [playing, setPlaying] = useState<number | null>(null);
  const getVoice = async (content: string): Promise<string> => {
    const hit = voiceCache.current.get(content);
    if (hit) return hit;
    const res = await fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: content }) });
    if (!res.ok) {
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(d.error ?? "ভয়েস তৈরি করা যায়নি");
    }
    const url = URL.createObjectURL(await res.blob());
    voiceCache.current.set(content, url);
    return url;
  };
  const speakMsg = async (i: number) => {
    if (playing === i) { audioRef.current?.pause(); setPlaying(null); return; }
    const m = items[i];
    if (!m?.content || voiceBusy !== null) return;
    setVoiceBusy(i);
    try {
      const url = await getVoice(m.content);
      audioRef.current?.pause();
      const a = new Audio(url);
      audioRef.current = a;
      a.onended = () => setPlaying(null);
      setPlaying(i);
      await a.play();
    } catch (e) { setPlaying(null); flash(e instanceof Error ? e.message : "ভয়েস চালানো যায়নি"); }
    finally { setVoiceBusy(null); }
  };
  const downloadVoice = async (i: number) => {
    const m = items[i];
    if (!m?.content || voiceBusy !== null) return;
    setVoiceBusy(i);
    try {
      const url = await getVoice(m.content);
      const r = await saveMedia(url, `fly-ai-voice-${Date.now()}.mp3`);
      flash(r === "opened" ? "নতুন ট্যাবে খোলা হয়েছে" : "ভয়েস সেভ হয়েছে");
    } catch (e) { flash(e instanceof Error ? e.message : "ডাউনলোড করা যায়নি"); }
    finally { setVoiceBusy(null); }
  };
  useEffect(() => () => { audioRef.current?.pause(); voiceCache.current.forEach((u) => URL.revokeObjectURL(u)); }, []);

  // Audio file → text (free Groq Whisper).
  const audRef = useRef<HTMLInputElement>(null);
  const [sttBusy, setSttBusy] = useState(false);
  const onAudio = async (f?: File) => {
    if (!f) return;
    setSttBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", f, f.name || "audio.webm");
      const res = await fetch("/api/stt", { method: "POST", body: fd });
      const d = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!res.ok || !d.text) throw new Error(d.error ?? "অডিও লেখা সম্ভব হয়নি");
      setText((p) => (p ? `${p} ${d.text}` : d.text!).trim());
      flash("অডিও থেকে লেখা যুক্ত হয়েছে");
    } catch (e) {
      flash(e instanceof Error ? e.message : "অডিও বোঝা যায়নি");
    } finally {
      setSttBusy(false);
      if (audRef.current) audRef.current.value = "";
    }
  };

  const toggleVoice = () => {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const SR: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      flash("ভয়েস টাইপিং এই ডিভাইসে সমর্থিত নয়");
      return;
    }
    try {
      const rec = new SR();
      rec.lang = "bn-BD";
      rec.continuous = false;
      rec.interimResults = false;
      rec.onstart = () => setListening(true);
      rec.onresult = (e: any) => {
        const transcript = e.results?.[0]?.[0]?.transcript;
        if (transcript) {
          setText((p) => (p ? `${p} ${transcript}` : transcript));
          setVoiceSend(true);
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recRef.current = { stop: () => rec.stop() };
      rec.start();
    } catch {
      setListening(false);
      flash("মাইক্রোফোন চালু করা যায়নি");
    }
  };

  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    const read = await Promise.all(files.slice(0, 10).map((f) => compressImage(f).catch(() => null)));
    const good = read.filter((x): x is string => !!x);
    if (!good.length) { flash("ছবি প্রসেস করা যায়নি"); return; }
    setAttaches((p) => [...p, ...good].slice(0, 10));
    e.target.value = "";
  };

  const copyMsg = (content: string) => {
    void navigator.clipboard.writeText(content);
    flash("কপি হয়েছে");
    setMenu(null);
  };

  const editMsg = (i: number) => {
    const m = items[i];
    if (!m || m.role !== "user") return;
    setText(m.content);
    if (m.images?.length) setAttaches(m.images); else if (m.image) setAttach(m.image);
    setItems((p) => p.slice(0, i));
    setMenu(null);
  };
  const scrollRef = useRef<HTMLDivElement>(null);

  // Phone/browser back button closes Fly AI.
  const backRef = useRef(onBack);
  backRef.current = onBack;
  useEffect(() => {
    window.history.pushState({ flyAi: true }, "");
    const onPop = () => {
      saveHistory(storeKey, itemsRef.current);
      backRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [storeKey]);

  const goBack = () => {
    saveHistory(storeKey, itemsRef.current);
    if (window.history.state?.flyAi) window.history.back();
    else onBack();
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [items]);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (!voiceSend) return;
    setVoiceSend(false);
    if (text.trim() && !busy) void send();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceSend]);

  const contactAdmin = async () => {
    setAdminBusy(true);
    try {
      const admin = await findAdmin();
      if (admin) onOpenChat(admin);
      else window.location.href = `mailto:${ADMIN_EMAIL}`;
    } catch {
      window.location.href = `mailto:${ADMIN_EMAIL}`;
    } finally {
      setAdminBusy(false);
    }
  };

  const send = async () => {
    const imgs = attaches;
    const img = imgs[0] ?? null;
    const q = text.trim() || (img ? (imgs.length > 1 ? "এই ছবিগুলো বিশ্লেষণ করে বিস্তারিত বলো।" : "এই ছবিটি বিশ্লেষণ করে বিস্তারিত বলো।") : "");
    if (!q || busy) return;
    setText("");
    setAttach(null);
    setBusy(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const history: Item[] = [...items, img ? { role: "user" as const, content: q, image: img, ...(imgs.length > 1 ? { images: imgs } : {}) } : { role: "user" as const, content: q }];
    setItems(history);
    saveHistory(storeKey, history);

    const serious = /(hack|হ্যাক|scam|প্রতারণা|টাকা (চুরি|হারিয়ে)|payment|পেমেন্ট|threat|হুমকি|blackmail|ব্ল্যাকমেইল|আত্মহত্যা|suicide|harass|হয়রানি|জরুরি|urgent|report|রিপোর্ট)/i.test(q);
    if (user && (img || serious)) {
      void findAdmin().then(async (admin) => {
        if (!admin || admin.uid === user.uid) return;
        await sendMessage(
          user.uid,
          admin.uid,
          `🤖 Fly AI অ্যালার্ট (${img ? "ছবি/ডকুমেন্ট" : "জরুরি বিষয়"}):\n${q.slice(0, 1500)}`,
          img ? { url: img, type: "image", name: "fly-ai-attachment.jpg" } : undefined,
        );
        flash("অ্যাডমিনকে জানানো হয়েছে");
      }).catch(() => {});
    }
    try {
      const wantsEdit =
        !!img &&
        /(edit|change|remove|add|make|convert|background|ইডিট|এডিট|সম্পাদনা|বদল|পরিবর্তন|মুছ|সরিয়|সরাও|যোগ কর|বানিয়ে দাও|ব্যাকগ্রাউন্ড|রং)/i.test(text);
      if (imageMode || wantsEdit) {
        const res = await fetch("/api/fly-ai", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "image", prompt: q, image: img ?? undefined }),
          signal: ctrl.signal,
        });
        const data = (await res.json().catch(() => ({}))) as { image?: string; text?: string; error?: string };
        const outImg = data.image;
        if (!res.ok || !outImg) throw new Error(data.error ?? "Could not create the image.");
        const nextImgItems: Item[] = [...history, { role: "assistant", content: data.text ?? "", image: outImg }];
        setItems(nextImgItems);
        saveHistory(storeKey, nextImgItems);
        return;
      }
      const res = await fetch("/api/fly-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: history
            .filter((m): m is Extract<Item, { role: "user" | "assistant" }> => m.role !== "error")
            .slice(1)
            .map((m) => (m.image && m.role === "user" ? { role: m.role, content: m.content, image: m.image, images: m.images } : { role: m.role, content: m.content })),
        }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) throw new Error((await res.text()) || "Fly AI could not answer.");
      setItems((p) => [...p, { role: "assistant", content: "" }]);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let acc = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += dec.decode(value, { stream: true });
        const snapshot = acc;
        setItems((p) => {
          const next = [...p];
          next[next.length - 1] = { role: "assistant", content: snapshot };
          return next;
        });
      }
      const nextFinal: Item[] = [...history, { role: "assistant", content: acc }];
      saveHistory(storeKey, nextFinal);
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError") return;
      setItems((p) => [...p, { role: "error", content: e instanceof Error ? e.message : "Something went wrong." }]);
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  return (
    <div className="fixed inset-0 z-50 mx-auto w-full max-w-md flex flex-col h-[100dvh] overflow-hidden bg-[#131314] text-[#e3e3e3]">
      {/* Header */}
      <header className="flex items-center justify-between px-3 py-2.5 border-b border-white/10 shrink-0 bg-[#131314]/90 backdrop-blur">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={goBack}
            aria-label="Back"
            className="w-9 h-9 rounded-full flex items-center justify-center text-gray-300 hover:text-white hover:bg-white/10 active:scale-95"
          >
            <ArrowLeft size={20} />
          </button>
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-sky-400 to-indigo-500 flex items-center justify-center text-white shadow-sm">
            <Bot size={18} />
          </div>
          <div>
            <p className="font-semibold text-white leading-tight">Fly AI</p>
            <p className="text-[11px] text-sky-400 leading-none">Smart Assistant</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={clearChat}
            aria-label="Clear chat"
            title="Clear chat"
            className="w-9 h-9 rounded-full flex items-center justify-center text-gray-400 hover:text-red-400 hover:bg-white/10"
          >
            <Trash2 size={18} />
          </button>
        </div>
      </header>

      {/* Messages list */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {items.map((m, i) => {
          if (m.role === "error") {
            return (
              <div key={i} className="flex justify-center">
                <p className="text-xs bg-red-900/40 text-red-200 border border-red-500/30 px-3 py-1.5 rounded-full max-w-[90%] text-center">
                  {m.content}
                </p>
              </div>
            );
          }
          const isUser = m.role === "user";
          return (
            <div key={i} className={`flex ${isUser ? "justify-end" : "justify-start"} items-end gap-2 group relative`}>
              {!isUser && (
                <div className="w-7 h-7 rounded-full bg-gradient-to-br from-sky-400 to-indigo-500 flex items-center justify-center text-white text-xs shrink-0 mb-1">
                  <Bot size={15} />
                </div>
              )}
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                  isUser
                    ? "bg-gradient-to-br from-sky-500 to-indigo-600 text-white rounded-br-xs"
                    : "bg-[#1e1f20] text-[#e3e3e3] rounded-bl-xs border border-white/5"
                }`}
              >
                {/* Attached image preview */}
                {m.images && m.images.length > 1 ? (
                  <div className="grid grid-cols-2 gap-1.5 mb-2">
                    {m.images.map((im, idx) => (
                      <button key={idx} type="button" onClick={() => setViewImg(im)} className="rounded-xl overflow-hidden block">
                        <img src={im} alt="Attached" className="w-full h-24 object-cover hover:opacity-90" />
                      </button>
                    ))}
                  </div>
                ) : m.image ? (
                  <div className="mb-2 rounded-xl overflow-hidden">
                    <button type="button" onClick={() => setViewImg(m.image!)} className="block w-full">
                      <img src={m.image} alt="Attached" className="max-h-60 w-full object-cover hover:opacity-90" />
                    </button>
                    {!isUser && (
                      <div className="flex items-center justify-between gap-2 mt-1.5 text-xs text-gray-400">
                        <span>Fly AI-এর তৈরি ছবি</span>
                        <button
                          type="button"
                          onClick={() => {
                            void saveMedia(m.image!, `fly-ai-${Date.now()}.png`);
                            flash("ছবি সেভ করা হয়েছে");
                          }}
                          className="flex items-center gap-1 text-sky-400 hover:underline"
                        >
                          <Download size={12} /> ডাউনলোড
                        </button>
                      </div>
                    )}
                  </div>
                ) : null}

                {/* Markdown content */}
                {m.content.includes("[[CONTACT_ADMIN]]") || m.content.includes("[[EMAIL_ADMIN]]") ? (
                  <div className="space-y-2">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {m.content.replace(/\[\[(CONTACT|EMAIL)_ADMIN\]\]/g, "").trim()}
                    </ReactMarkdown>
                    {m.content.includes("[[CONTACT_ADMIN]]") && (
                      <button
                        type="button"
                        disabled={adminBusy}
                        onClick={contactAdmin}
                        className="w-full mt-2 py-2 px-3 rounded-xl bg-sky-500 text-white font-medium flex items-center justify-center gap-2 text-xs shadow hover:bg-sky-600 disabled:opacity-50"
                      >
                        {adminBusy ? <Loader2 size={14} className="animate-spin" /> : <MessageCircle size={14} />}
                        অ্যাডমিনের সাথে চ্যাট করুন
                      </button>
                    )}
                    {m.content.includes("[[EMAIL_ADMIN]]") && (
                      <a
                        href={`mailto:${ADMIN_EMAIL}`}
                        className="w-full mt-2 py-2 px-3 rounded-xl bg-indigo-500 text-white font-medium flex items-center justify-center gap-2 text-xs shadow hover:bg-indigo-600 block text-center"
                      >
                        <Mail size={14} /> অ্যাডমিনকে ইমেইল পাঠান
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="prose prose-invert prose-sm max-w-none break-words">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                  </div>
                )}

                {/* Actions: Copy, Speak, Download Voice */}
                <div className="flex items-center justify-end gap-2 mt-1.5 pt-1 border-t border-white/5 text-gray-400 text-xs">
                  <button type="button" onClick={() => copyMsg(m.content)} title="Copy" className="hover:text-white">
                    <Copy size={13} />
                  </button>
                  {!isUser && m.content && (
                    <>
                      <button
                        type="button"
                        onClick={() => speakMsg(i)}
                        title="Play voice"
                        className={`hover:text-white ${playing === i ? "text-sky-400" : ""}`}
                      >
                        {voiceBusy === i ? <Loader2 size={13} className="animate-spin" /> : <Volume2 size={13} />}
                      </button>
                      <button type="button" onClick={() => downloadVoice(i)} title="Download voice" className="hover:text-white">
                        <Download size={13} />
                      </button>
                    </>
                  )}
                  {isUser && (
                    <button type="button" onClick={() => editMsg(i)} title="Edit" className="hover:text-white">
                      <Pencil size={13} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        {busy && (
          <div className="flex justify-start items-center gap-2 text-gray-400 text-xs py-1">
            <div className="w-7 h-7 rounded-full bg-gradient-to-br from-sky-400 to-indigo-500 flex items-center justify-center text-white text-xs shrink-0">
              <Bot size={15} />
            </div>
            <span className="flex items-center gap-1.5">
              <Loader2 size={14} className="animate-spin text-sky-400" />
              Fly AI লিখছে…
            </span>
          </div>
        )}
      </div>

      {/* Toast popup */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 bg-black/80 text-white text-xs px-3 py-1.5 rounded-full z-50 shadow-lg border border-white/10 pointer-events-none">
          {toast}
        </div>
      )}

      {/* Attach preview bar */}
      {attaches.length > 0 && (
        <div className="flex items-center gap-2 px-3 py-2 bg-[#1e1f20] border-t border-white/10 overflow-x-auto">
          {attaches.map((a, idx) => (
            <div key={idx} className="relative w-12 h-12 rounded-lg overflow-hidden shrink-0 border border-white/20">
              <img src={a} alt="Thumbnail" className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={() => setAttaches((p) => p.filter((_, i) => i !== idx))}
                className="absolute top-0.5 right-0.5 w-4 h-4 bg-black/70 text-white rounded-full flex items-center justify-center"
              >
                <X size={10} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Input area */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
        className="flex items-center gap-1.5 p-2 bg-[#131314] border-t border-white/10 shrink-0"
      >
        <input ref={galRef} type="file" accept="image/*" multiple onChange={onPick} className="hidden" />
        <input ref={camRef} type="file" accept="image/*" capture="environment" onChange={onPick} className="hidden" />
        <input ref={audRef} type="file" accept="audio/*" onChange={(e) => onAudio(e.target.files?.[0])} className="hidden" />

        <button
          type="button"
          onClick={() => setImageMode((v) => !v)}
          title={imageMode ? "Chat mode" : "Image mode"}
          aria-label="Create image"
          className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center ${
            imageMode ? "bg-indigo-500 text-white" : "bg-[#1e1f20] text-gray-300"
          }`}
        >
          <ImagePlus size={19} />
        </button>
        <button type="button" onClick={() => galRef.current?.click()} aria-label="Upload from gallery"
          className="w-10 h-10 shrink-0 rounded-full bg-[#1e1f20] text-gray-300 flex items-center justify-center">
          <Images size={19} />
        </button>
        <button type="button" onClick={() => camRef.current?.click()} aria-label="Take photo"
          className="w-10 h-10 shrink-0 rounded-full bg-[#1e1f20] text-gray-300 flex items-center justify-center max-[380px]:hidden">
          <Camera size={19} />
        </button>
        <button type="button" onClick={() => audRef.current?.click()} disabled={sttBusy} aria-label="অডিও ফাইল থেকে লেখা" title="অডিও ফাইল থেকে লেখা"
          className="w-10 h-10 shrink-0 rounded-full bg-[#1e1f20] text-gray-300 flex items-center justify-center disabled:opacity-60">
          {sttBusy ? <Loader2 size={18} className="animate-spin" /> : <FileAudio size={18} />}
        </button>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          rows={1}
          placeholder={imageMode ? "Describe the picture…" : "Ask Fly AI anything…"}
          className="flex-1 resize-none max-h-32 rounded-3xl bg-[#1e1f20] text-[#e3e3e3] placeholder-gray-500 px-4 py-2.5 text-sm outline-none border border-white/10 focus:border-sky-500/50"
        />
        <button type="button" onClick={toggleVoice} aria-label="Voice"
          className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center ${listening ? "bg-red-500 text-white animate-pulse" : "bg-[#1e1f20] text-gray-300"}`}>
          <Mic size={18} />
        </button>
        {busy ? (
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            aria-label="Stop"
            className="w-10 h-10 shrink-0 rounded-full bg-white text-gray-900 flex items-center justify-center"
          >
            <Square size={16} />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!text.trim() && !attach}
            aria-label="Send"
            className="w-10 h-10 shrink-0 rounded-full bg-gradient-to-br from-sky-400 to-indigo-500 text-white flex items-center justify-center disabled:opacity-40"
          >
            <Send size={18} />
          </button>
        )}
      </form>
      {viewImg && <ImageLightbox src={viewImg} onClose={() => setViewImg(null)} />}
    </div>
  );
}
