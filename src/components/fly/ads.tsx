import { useEffect, useRef, useState } from "react";
import { doc, increment, setDoc } from "firebase/firestore";
import { Gift, Loader2, Megaphone, Volume2, X } from "lucide-react";
import { db } from "../../lib/firebase";
import adVideo from "../../assets/fly-promo-49s.mp4.asset.json";
import { useAuth } from "./AuthContext";
import { isPremium } from "./premium";

/** Temporarily disabled: watching ads no longer grants stars. Set true to re-enable. */
export const REWARDED_STARS_ENABLED = false;

/** Premium members browse ad-free. Set from the signed-in profile. */
let adFree = false;
export function setAdFree(v: boolean) {
  adFree = v;
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Ad configuration.
 * - Cooldown auto-randomizes between 5 and 10 minutes after each ad.
 * - Daily cap auto-randomizes between 10 and 15 ads per local day (midnight to midnight).
 * - Shows a 5-second top countdown before the full-screen ad starts.
 */
export const AD_CONFIG = {
  admob: { appId: "", bannerUnit: "", interstitialUnit: "", rewardedUnit: "" },
  meta: { placementBanner: "", placementInterstitial: "", placementRewarded: "" },
  rewardStars: 5,
  rewardSeconds: 10, // 5–15s
  skipSeconds: 5, // full-screen ad skip countdown
  preAdCountdownSeconds: 5, // countdown shown at top of Reels before ad opens
  reelsInterstitialEvery: 5,
  feedAdEvery: 6,
  chatAdEvery: 7,
  caps: {
    rewardedPerDay: 50,
    interstitialPerDayMin: 10,
    interstitialPerDayMax: 15,
    interstitialCooldownMinMs: 5 * 60_000, // 5 minutes
    interstitialCooldownMaxMs: 10 * 60_000, // 10 minutes
  },
};

type Kind = "rewarded" | "interstitial";
const KEY = "fly-ad-caps-v2";

interface AdCapsState {
  day: string;
  rewarded: number;
  interstitial: number;
  lastInterstitial: number;
  dailyInterstitialLimit: number;
  nextCooldownMs: number;
}

/** Local midnight-to-midnight day key (e.g. "2026-12-31"). */
function today(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function nextRandomCooldownMs(): number {
  const minMin = Math.round(AD_CONFIG.caps.interstitialCooldownMinMs / 60_000);
  const maxMin = Math.round(AD_CONFIG.caps.interstitialCooldownMaxMs / 60_000);
  return randomInt(minMin, maxMin) * 60_000;
}

function freshCaps(): AdCapsState {
  return {
    day: today(),
    rewarded: 0,
    interstitial: 0,
    lastInterstitial: 0,
    dailyInterstitialLimit: randomInt(
      AD_CONFIG.caps.interstitialPerDayMin,
      AD_CONFIG.caps.interstitialPerDayMax,
    ),
    nextCooldownMs: nextRandomCooldownMs(),
  };
}

function readCaps(): AdCapsState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<AdCapsState>;
      if (v && v.day === today()) {
        return {
          day: v.day,
          rewarded: typeof v.rewarded === "number" ? v.rewarded : 0,
          interstitial: typeof v.interstitial === "number" ? v.interstitial : 0,
          lastInterstitial: typeof v.lastInterstitial === "number" ? v.lastInterstitial : 0,
          dailyInterstitialLimit:
            typeof v.dailyInterstitialLimit === "number"
              ? v.dailyInterstitialLimit
              : randomInt(
                  AD_CONFIG.caps.interstitialPerDayMin,
                  AD_CONFIG.caps.interstitialPerDayMax,
                ),
          nextCooldownMs:
            typeof v.nextCooldownMs === "number" ? v.nextCooldownMs : nextRandomCooldownMs(),
        };
      }
    }
  } catch {
    /* ignore */
  }
  const created = freshCaps();
  writeCaps(created);
  return created;
}

function writeCaps(v: AdCapsState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* ignore */
  }
}

/** Frequency capping: can this ad type be shown right now? */
export function canShow(kind: Kind, now = Date.now()): boolean {
  const c = readCaps();
  if (kind === "rewarded") return c.rewarded < AD_CONFIG.caps.rewardedPerDay;
  if (c.interstitial >= c.dailyInterstitialLimit) return false;
  if (c.lastInterstitial === 0) return true; // first ad of the day after reel threshold
  return now - c.lastInterstitial >= c.nextCooldownMs;
}

function recordShown(kind: Kind) {
  const c = readCaps();
  if (kind === "rewarded") c.rewarded += 1;
  else {
    c.interstitial += 1;
    c.lastInterstitial = Date.now();
    c.nextCooldownMs = nextRandomCooldownMs(); // pick a new random 5–10 min gap
  }
  writeCaps(c);
}

export function rewardedLeftToday() {
  return Math.max(0, AD_CONFIG.caps.rewardedPerDay - readCaps().rewarded);
}

// ---- Reels interstitial trigger (with pre-ad countdown) ----
let reelsSinceLastAd = 0;
let countdownPending = false;
const listeners = new Set<() => void>();

/** Call whenever a new reel comes into view. */
export function onReelSeen() {
  if (adFree || countdownPending) return;
  reelsSinceLastAd += 1;
  if (reelsSinceLastAd >= AD_CONFIG.reelsInterstitialEvery && canShow("interstitial")) {
    reelsSinceLastAd = 0;
    countdownPending = true;
    listeners.forEach((l) => l());
  }
}

/** Full-screen video ad creative (your uploaded 49s ad video). */
function AdVideo({ onEnded }: { onEnded?: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    let cancelled = false;
    const tryPlay = async (withSound: boolean) => {
      try {
        v.muted = !withSound;
        setMuted(!withSound);
        await v.play();
        return true;
      } catch {
        return false;
      }
    };
    const start = async () => {
      if (await tryPlay(true)) return;
      if (cancelled) return;
      await tryPlay(false);
    };
    void start();
    const onCanPlay = () => {
      if (ref.current && ref.current.paused) void start();
    };
    v.addEventListener("canplay", onCanPlay);
    return () => {
      cancelled = true;
      v.removeEventListener("canplay", onCanPlay);
    };
  }, []);
  return (
    <>
      <video
        ref={ref}
        src={adVideo.url}
        autoPlay
        playsInline
        preload="auto"
        muted={muted}
        loop={!onEnded}
        onEnded={onEnded}
        className="max-h-full max-w-full object-contain"
      />
      {muted && (
        <button
          type="button"
          onClick={() => {
            const v = ref.current;
            if (!v) return;
            v.muted = false;
            setMuted(false);
            v.play().catch(() => {});
          }}
          className="absolute top-4 right-4 z-10 flex items-center gap-1 rounded-full bg-white/25 px-3 py-1.5 text-xs font-semibold"
        >
          <Volume2 size={14} /> Unmute
        </button>
      )}
    </>
  );
}

function AdCreative({ compact }: { compact?: boolean }) {
  return (
    <div className={`flex items-center gap-3 ${compact ? "" : "flex-col text-center"}`}>
      <div className="rounded-2xl bg-gradient-to-br from-sky-400 to-indigo-500 p-3 text-white">
        <Megaphone size={compact ? 18 : 36} />
      </div>
      <div>
        <p className="font-semibold text-sm">Advertise here</p>
        <p className="text-xs opacity-70">Reach millions of people with ads on Fly</p>
      </div>
    </div>
  );
}

/** Full-screen ad with a 5-second top countdown before it opens. Mount once in the app. */
export function InterstitialHost() {
  const { profile } = useAuth();
  const premium = isPremium(profile);
  useEffect(() => setAdFree(premium), [premium]);

  const [countdown, setCountdown] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [left, setLeft] = useState(AD_CONFIG.skipSeconds);

  // Listen for trigger from Reels
  useEffect(() => {
    const startCountdown = () => {
      if (premium || open) {
        countdownPending = false;
        return;
      }
      setCountdown(AD_CONFIG.preAdCountdownSeconds);
    };
    listeners.add(startCountdown);
    return () => {
      listeners.delete(startCountdown);
    };
  }, [premium, open]);

  // Cancel countdown if the user minimizes the app before the ad starts
  useEffect(() => {
    if (countdown === null) return;
    const onVis = () => {
      if (document.hidden) {
        setCountdown(null);
        countdownPending = false;
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [countdown]);

  // Tick the pre-ad countdown (5 -> 4 -> 3 -> 2 -> 1 -> open ad)
  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      setCountdown(null);
      countdownPending = false;
      if (premium || !canShow("interstitial")) return;
      recordShown("interstitial");
      setLeft(AD_CONFIG.skipSeconds);
      window.dispatchEvent(new Event("fly-ad-opened"));
      setOpen(true);
      return;
    }
    const t = setTimeout(() => setCountdown((s) => (s === null ? null : s - 1)), 1000);
    return () => clearTimeout(t);
  }, [countdown, premium]);

  // Tick the skip countdown once ad is open
  useEffect(() => {
    if (!open || left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [open, left]);

  const close = () => {
    setOpen(false);
    countdownPending = false;
    window.dispatchEvent(new Event("fly-ad-closed"));
  };

  if (premium) return null;

  return (
    <>
      {countdown !== null && !open && (
        <div
          className="fixed left-1/2 -translate-x-1/2 z-[190] pointer-events-none"
          style={{ top: "calc(env(safe-area-inset-top, 0px) + 56px)" }}
        >
          <div className="flex items-center gap-2 rounded-full bg-black/70 backdrop-blur-md px-4 py-1.5 text-xs font-semibold text-white shadow-lg border border-white/15">
            <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
            <span>Ad in {countdown}s</span>
          </div>
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/90 text-white">
          <span className="absolute top-4 left-4 rounded bg-white/20 px-2 py-0.5 text-[10px]">
            Ad
          </span>
          <button
            type="button"
            disabled={left > 0}
            onClick={close}
            className="absolute bottom-8 right-4 z-10 flex items-center gap-1 rounded-full bg-white/25 px-4 py-2 text-sm font-semibold disabled:opacity-70"
          >
            {left > 0 ? (
              `Skip ${left}s`
            ) : (
              <>
                Skip <X size={16} />
              </>
            )}
          </button>
          <AdVideo onEnded={close} />
        </div>
      )}
    </>
  );
}

/** Small banner / native ad for feed and chat list. */
export function BannerAd() {
  const { profile } = useAuth();
  if (isPremium(profile)) return null;
  return (
    <div className="mx-3 my-2 rounded-2xl border border-gray-100 bg-gray-50 p-3 text-gray-900">
      <div className="mb-1 text-[10px] text-gray-400">Sponsored · Ad</div>
      <AdCreative compact />
    </div>
  );
}

/** Watch a short ad to earn free stars. */
export function RewardedAdCard({ uid }: { uid: string }) {
  const [watching, setWatching] = useState(false);
  const [left, setLeft] = useState(0);
  const [msg, setMsg] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);
  useEffect(() => setRemaining(rewardedLeftToday()), []);
  useEffect(() => {
    if (!watching) return;
    if (left <= 0) {
      setWatching(false);
      recordShown("rewarded");
      setRemaining(rewardedLeftToday());
      if (!REWARDED_STARS_ENABLED) {
        setMsg("Thanks for watching the ad!");
        return;
      }
      setDoc(doc(db, "users", uid), { stars: increment(AD_CONFIG.rewardStars) }, { merge: true })
        .then(() => setMsg(`${AD_CONFIG.rewardStars} stars added!`))
        .catch(() => setMsg("Could not add stars, please try again."));
      return;
    }
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [watching, left, uid]);

  const start = () => {
    setMsg("");
    if (!canShow("rewarded")) {
      setMsg("Daily ad limit reached. Please try again tomorrow.");
      return;
    }
    setLeft(AD_CONFIG.rewardSeconds);
    setWatching(true);
  };

  return (
    <div className="rounded-2xl bg-white border border-gray-100 p-4 space-y-2">
      <h2 className="font-semibold text-gray-900 flex items-center gap-2">
        <Gift size={18} className="text-amber-500" /> Watch ad for free stars
      </h2>
      <p className="text-sm text-gray-500">
        Watch a {AD_CONFIG.rewardSeconds}-second ad to earn {AD_CONFIG.rewardStars} stars.
        {remaining !== null && ` Left today: ${remaining}`}
      </p>
      <button
        type="button"
        onClick={start}
        disabled={watching}
        className="w-full rounded-xl bg-amber-500 py-2 text-sm font-semibold text-white disabled:opacity-60"
      >
        {watching ? "Ad playing…" : "Watch ad"}
      </button>
      {msg && <p className="text-sm text-gray-700">{msg}</p>}
      {watching && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/90 text-white">
          <span className="absolute top-4 left-4 rounded bg-white/20 px-2 py-0.5 text-[10px]">
            Ad
          </span>
          <span className="absolute top-4 right-4 flex items-center gap-1 rounded-full bg-white/20 px-3 py-1 text-xs">
            <Loader2 size={12} className="animate-spin" /> {left}s
          </span>
          <AdVideo />
        </div>
      )}
    </div>
  );
}
