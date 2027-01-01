/**
 * "New app version" UI: a dismissible bottom banner shown to everyone when
 * the admin publishes an update, plus the shared download/install modal.
 */
import { useEffect, useState } from "react";
import { Download, Loader2, X } from "lucide-react";
import { flyLogo } from "./brand";
import {
  hasNativeAppUpdater,
  markUpdateSeen,
  startAppUpdateDownload,
  startNativeApkUpdate,
  triggerNativeInstallLastApk,
  useAppUpdate,
  type AppUpdate,
  type UpdateProgressEvent,
} from "../../lib/appUpdate";

export function AppUpdateModal({
  update,
  onClose,
}: {
  update: AppUpdate;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);
  const [percent, setPercent] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [needsInstallBtn, setNeedsInstallBtn] = useState(false);

  useEffect(() => {
    const onProgress = (e: Event) => {
      const detail = (e as CustomEvent<UpdateProgressEvent>).detail;
      if (!detail) return;
      setStatusMsg(detail.message || "");
      if (detail.status === "downloading") {
        setBusy(true);
        setFailed(false);
        setDone(false);
        setNeedsInstallBtn(false);
        setPercent(detail.percent >= 0 ? detail.percent : null);
      } else if (detail.status === "ready" || detail.status === "installing") {
        setBusy(false);
        setFailed(false);
        setDone(true);
        setPercent(100);
        setNeedsInstallBtn(false);
        markUpdateSeen(update.version);
      } else if (detail.status === "permission") {
        setBusy(false);
        setFailed(false);
        setDone(true);
        setPercent(100);
        setNeedsInstallBtn(true);
        markUpdateSeen(update.version);
      } else if (detail.status === "error") {
        setBusy(false);
        setFailed(true);
        setDone(false);
        setNeedsInstallBtn(false);
      }
    };
    window.addEventListener("fly-update-progress", onProgress);
    return () => window.removeEventListener("fly-update-progress", onProgress);
  }, [update.version]);

  const download = async () => {
    setBusy(true);
    setDone(false);
    setFailed(false);
    setNeedsInstallBtn(false);
    setStatusMsg("");
    setPercent(null);

    if (hasNativeAppUpdater() && startNativeApkUpdate(update)) {
      return;
    }

    try {
      await startAppUpdateDownload(update);
      setDone(true);
      setStatusMsg(
        'ডাউনলোড শুরু হয়েছে! ফোনের ওপরের নোটিফিকেশনে ডাউনলোড শেষ হলে সেটিতে ট্যাপ করে "Install" চাপুন।',
      );
      markUpdateSeen(update.version);
    } catch {
      setFailed(true);
      setStatusMsg("ডাউনলোড শুরু হয়নি। আবার চেষ্টা করুন।");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-6"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="w-full max-w-sm rounded-3xl bg-white p-6 text-center space-y-3 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={flyLogo.url}
          alt="Fly"
          className="w-14 h-14 rounded-2xl object-cover mx-auto"
        />
        <h2 className="text-lg font-bold text-gray-900">
          Fly অ্যাপের নতুন ভার্সন এসেছে!
        </h2>
        <p className="text-sm font-semibold text-sky-600">
          ভার্সন {update.version}
        </p>
        {update.notes && (
          <p className="text-sm text-gray-600 whitespace-pre-line">
            {update.notes}
          </p>
        )}
        {busy && percent !== null && (
          <div className="w-full bg-gray-100 rounded-full h-2.5 overflow-hidden">
            <div
              className="bg-sky-500 h-full transition-all duration-150"
              style={{ width: `${percent}%` }}
            />
          </div>
        )}
        {needsInstallBtn ? (
          <button
            onClick={() => triggerNativeInstallLastApk()}
            className="w-full h-11 rounded-2xl bg-emerald-500 text-white font-semibold flex items-center justify-center gap-2"
          >
            <Download size={18} /> ইনস্টল করুন
          </button>
        ) : (
          <button
            onClick={() => void download()}
            disabled={busy}
            className="w-full h-11 rounded-2xl bg-sky-500 text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-60 transition-opacity"
          >
            {busy ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                {percent !== null ? `ডাউনলোড হচ্ছে ${percent}%` : "ডাউনলোড হচ্ছে…"}
              </>
            ) : (
              <>
                <Download size={18} /> এখনই আপডেট করুন
              </>
            )}
          </button>
        )}
        {statusMsg && (
          <p
            className={`text-xs font-medium ${
              failed ? "text-red-500" : "text-emerald-600"
            }`}
          >
            {statusMsg}
          </p>
        )}
        <button onClick={onClose} disabled={busy} className="text-sm text-gray-400 disabled:opacity-40">
          পরে
        </button>
      </div>
    </div>
  );
}

export function AppUpdateBanner() {
  const { update, isNew } = useAppUpdate();
  const [showModal, setShowModal] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  if (!update || !isNew || dismissed) return null;
  return (
    <>
      <div className="fixed bottom-20 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-md z-50">
        <div className="rounded-2xl bg-white border border-gray-100 shadow-lg p-4 flex items-center gap-3">
          <img
            src={flyLogo.url}
            alt="Fly"
            className="w-10 h-10 rounded-xl object-cover shrink-0"
          />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-gray-900">
              Fly অ্যাপের নতুন ভার্সন এসেছে!
            </p>
            <p className="text-xs text-gray-500 truncate">
              ভার্সন {update.version} — নতুন ফিচার পেতে আপডেট করুন।
            </p>
          </div>
          <button
            onClick={() => setShowModal(true)}
            className="shrink-0 h-9 px-3 rounded-full bg-sky-500 text-white text-xs font-semibold active:scale-95 transition-transform"
          >
            Update Now
          </button>
          <button
            onClick={() => {
              setDismissed(true);
              markUpdateSeen(update.version);
            }}
            aria-label="Dismiss"
            className="shrink-0 text-gray-400"
          >
            <X size={18} />
          </button>
        </div>
      </div>
      {showModal && (
        <AppUpdateModal update={update} onClose={() => setShowModal(false)} />
      )}
    </>
  );
}
