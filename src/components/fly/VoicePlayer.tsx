import { useRef, useState } from "react";
import { FileText, Loader2 } from "lucide-react";

const SPEEDS = [1, 1.5, 2];

/** Voice message player with speed toggle and speech-to-text button. */
export function VoicePlayer({ src }: { src: string }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [i, setI] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const next = () => {
    const n = (i + 1) % SPEEDS.length;
    setI(n);
    if (ref.current) ref.current.playbackRate = SPEEDS[n] ?? 1;
  };

  const transcribe = async () => {
    if (busy || text) return;
    setBusy(true);
    setErr("");
    try {
      const blob = await fetch(src).then((r) => r.blob());
      const fd = new FormData();
      fd.append("file", new File([blob], "voice.webm", { type: blob.type || "audio/webm" }));
      const res = await fetch("/api/stt", { method: "POST", body: fd });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !data.text) throw new Error(data.error || "Could not transcribe");
      setText(data.text);
    } catch {
      setErr("Could not convert voice to text.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="flex flex-col gap-1 my-1">
      <span className="flex items-center gap-1.5">
        <audio
          ref={ref}
          src={src}
          controls
          className="w-48 max-w-full"
          onPlay={(e) => (e.currentTarget.playbackRate = SPEEDS[i] ?? 1)}
        />
        <button
          type="button"
          onClick={next}
          className="shrink-0 min-w-9 h-7 px-2 rounded-full bg-black/10 text-xs font-bold"
        >
          {SPEEDS[i]}x
        </button>
      </span>
      <button
        type="button"
        onClick={transcribe}
        disabled={busy}
        className="self-start flex items-center gap-1 text-[11px] font-medium opacity-80 hover:opacity-100"
      >
        {busy ? <Loader2 size={12} className="animate-spin" /> : <FileText size={12} />}
        {busy ? "Converting..." : text ? "Transcribed" : "Show text"}
      </button>
      {text && <span className="text-xs leading-snug bg-black/5 rounded-lg px-2 py-1">{text}</span>}
      {err && <span className="text-[11px] text-rose-500">{err}</span>}
    </span>
  );
}
