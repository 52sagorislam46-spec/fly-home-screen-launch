import { useState } from "react";
import { 
  Download, 
  Smartphone, 
  ShieldCheck, 
  CheckCircle2, 
  AlertTriangle, 
  ArrowLeft,
  Loader2,
  Sparkles
} from "lucide-react";
import { flyLogo } from "./brand";
import { useAppUpdate, startAppUpdateDownload } from "../../lib/appUpdate";

export function DownloadPage() {
  const { update } = useAppUpdate();
  const [downloading, setDownloading] = useState(false);
  const [started, setStarted] = useState(false);

  const handleDownload = async () => {
    setDownloading(true);
    setStarted(false);
    try {
      if (update && update.downloadUrl) {
        await startAppUpdateDownload(update);
      } else {
        // ফলব্যাক লিংক (যদি অ্যাডমিন প্যানেল থেকে লিংক আপডেট করা না থাকে)
        const a = document.createElement("a");
        a.href = "https://drive.google.com/uc?export=download&id=1SdbpJuXYd5u6rRwrgZEPU_rMWf9cixJZ";
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.click();
      }
      setStarted(true);
    } catch {
      alert("ডাউনলোড শুরু করা যায়নি। ইন্টারনেট চেক করে আবার চেষ্টা করুন।");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-50 via-white to-white flex flex-col items-center justify-between p-5 text-gray-900">
      {/* Top Header */}
      <header className="w-full max-w-md flex items-center justify-between py-3">
        <a 
          href="/" 
          className="flex items-center gap-2 text-sm font-semibold text-gray-600 hover:text-sky-600 transition-colors"
        >
          <ArrowLeft size={18} />
          হোম পেজে যান
        </a>
        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-sky-100 text-sky-700 flex items-center gap-1">
          <Sparkles size={12} /> Official APK
        </span>
      </header>

      {/* Main Download Card */}
      <main className="w-full max-w-md my-auto py-6 space-y-6 text-center">
        {/* App Icon & Name */}
        <div className="flex flex-col items-center">
          <div className="relative">
            <img 
              src={flyLogo.url} 
              alt="Fly Social App" 
              className="w-24 h-24 rounded-3xl shadow-xl border-4 border-white object-cover"
            />
            <div className="absolute -bottom-2 -right-2 bg-emerald-500 text-white rounded-full p-1.5 shadow-md">
              <ShieldCheck size={18} />
            </div>
          </div>
          <h1 className="text-3xl font-extrabold mt-4 tracking-tight text-gray-900">
            Fly Social App
          </h1>
          <p className="text-sm text-gray-500 mt-1 max-w-xs">
            পোস্ট, স্টোরিজ, রিলস, অডিও/ভিডিও কল এবং মেসেজিংয়ের নতুন অভিজ্ঞতা।
          </p>

          <div className="flex items-center gap-3 mt-3 text-xs font-medium text-gray-500">
            <span>ভার্সন: <strong className="text-gray-800">{update?.version || "v1.0 (Latest)"}</strong></span>
            <span>•</span>
            <span>অপারেটিং সিস্টেম: <strong className="text-gray-800">Android</strong></span>
            <span>•</span>
            <span className="text-emerald-600 font-semibold flex items-center gap-1">
              <CheckCircle2 size={13} /> ১০০% নিরাপদ
            </span>
          </div>
        </div>

        {/* Download Button */}
        <div className="space-y-3">
          <button
            onClick={handleDownload}
            disabled={downloading}
            className="w-full h-14 rounded-2xl bg-sky-500 hover:bg-sky-600 active:scale-[0.98] text-white font-bold text-base shadow-lg shadow-sky-200 flex items-center justify-center gap-3 transition-all disabled:opacity-70"
          >
            {downloading ? (
              <>
                <Loader2 size={22} className="animate-spin" />
                ডাউনলোড প্রস্তুত হচ্ছে…
              </>
            ) : (
              <>
                <Download size={22} />
                Download Android APK
              </>
            )}
          </button>

          {started && (
            <p className="text-xs font-semibold text-emerald-600 animate-pulse">
              ডাউনলোড শুরু হয়েছে! ফোনের ওপরে নোটিফিকেশন বার চেক করুন।
            </p>
          )}

          <p className="text-xs text-gray-400">
            গুগল প্লে স্টোরের বাইরে সরাসরি ডাউনলোড | বিনামূল্যে
          </p>
        </div>

        {/* Installation Instructions */}
        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-5 text-left space-y-4">
          <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
            <Smartphone size={18} className="text-sky-500" />
            ফোনে ইনস্টল করার ৩টি সহজ নিয়ম:
          </h2>

          <ol className="space-y-3 text-xs text-gray-600">
            <li className="flex items-start gap-2.5">
              <span className="w-5 h-5 rounded-full bg-sky-100 text-sky-700 font-bold flex items-center justify-center shrink-0">১</span>
              <span>ওপরের বাটনে চাপ দিয়ে <strong>APK ফাইলটি ডাউনলোড</strong> করুন।</span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="w-5 h-5 rounded-full bg-sky-100 text-sky-700 font-bold flex items-center justify-center shrink-0">২</span>
              <span>ডাউনলোড শেষে ফোনের নোটিফিকেশন বা <strong>Downloads</strong> ফোল্ডারে গিয়ে ফাইলটিতে চাপুন।</span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="w-5 h-5 rounded-full bg-sky-100 text-sky-700 font-bold flex items-center justify-center shrink-0">৩</span>
              <span>যদি <em>"File might be harmful"</em> বা পারমিশন চায়, তবে <strong>"Install anyway"</strong> নির্বাচন করুন।</span>
            </li>
          </ol>

          <div className="p-3 rounded-2xl bg-amber-50 border border-amber-100 flex items-start gap-2 text-xs text-amber-800">
            <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
            <span>
              প্লে স্টোরের বাইরে তৈরি করা যেকোনো অ্যাপের জন্য অ্যান্ড্রয়েড একবার ওয়ার্নিং দেখায়। অ্যাপটিতে কোনো ক্ষতিকর ভাইরাস নেই।
            </span>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full max-w-md py-3 text-center text-xs text-gray-400">
        © {new Date().getFullYear()} Fly Social. All rights reserved.
      </footer>
    </div>
  );
}
