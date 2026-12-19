import { useState } from "react";
import {
  ArrowLeft,
  Shield,
  ShieldCheck,
  UserX,
  Trash2,
  Lock,
  Eye,
  FileText,
  AlertTriangle,
  ChevronRight,
  CheckCircle2,
  KeyRound,
  Flag,
} from "lucide-react";
import { useAuth } from "./AuthContext";
import { auth, db } from "../../lib/firebase";
import { doc, updateDoc, deleteDoc, addDoc, collection, serverTimestamp } from "firebase/firestore";
import { deleteUser, reauthenticateWithCredential, EmailAuthProvider, signOut } from "firebase/auth";

export function SecurityPrivacyPage({ onBack }: { onBack: () => void }) {
  const { user, profile } = useAuth();
  const [activeTab, setActiveTab] = useState<"menu" | "deactivate" | "delete" | "privacy" | "report" | "policies">("menu");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Privacy states
  const [showOnline, setShowOnline] = useState<boolean>(profile?.fieldPrivacy?.phone !== "private");
  const [isPrivateProfile, setIsPrivateProfile] = useState<boolean>(false);

  // Report state
  const [reportReason, setReportReason] = useState("");
  const [reportDetails, setReportDetails] = useState("");

  // ১. সাময়িক ডিঅ্যাক্টিভেশন (Deactivate)
  const handleDeactivate = async () => {
    if (!user || !password) {
      setErrorMsg("দয়া করে আপনার পাসওয়ার্ড লিখুন");
      return;
    }
    setBusy(true);
    setErrorMsg("");
    try {
      if (user.email) {
        const cred = EmailAuthProvider.credential(user.email, password);
        await reauthenticateWithCredential(user, cred);
      }
      await updateDoc(doc(db, "users", user.uid), {
        isDeactivated: true,
        deactivatedAt: serverTimestamp(),
      });
      await signOut(auth);
      window.location.reload();
    } catch (err: any) {
      setErrorMsg(err.message?.includes("wrong-password") || err.message?.includes("invalid-credential")
        ? "ভুল পাসওয়ার্ড দিয়েছেন! আবার চেষ্টা করুন।"
        : "ডিঅ্যাক্টিভেট করতে সমস্যা হয়েছে।");
    } finally {
      setBusy(false);
    }
  };

  // ২. পার্মানেন্ট ডিলিট (Permanent Delete)
  const handleDeleteAccount = async () => {
    if (!user || !password) {
      setErrorMsg("অ্যাকাউন্ট ডিলিট নিশ্চিত করতে পাসওয়ার্ড আবশ্যক");
      return;
    }
    setBusy(true);
    setErrorMsg("");
    try {
      if (user.email) {
        const cred = EmailAuthProvider.credential(user.email, password);
        await reauthenticateWithCredential(user, cred);
      }
      // Firestore ডেটা ডিলিট
      try {
        await deleteDoc(doc(db, "users", user.uid));
      } catch {}

      // Firebase Auth ইউজার ডিলিট
      await deleteUser(user);
      window.location.reload();
    } catch (err: any) {
      setErrorMsg(err.message?.includes("wrong-password") || err.message?.includes("invalid-credential")
        ? "ভুল পাসওয়ার্ড দিয়েছেন!"
        : "অ্যাকাউন্ট মোছা যায়নি। আবার লগইন করে চেষ্টা করুন।");
    } finally {
      setBusy(false);
    }
  };

  // ৩. প্রাইভেসি সেটিংস সেভ
  const handleSavePrivacy = async () => {
    if (!user) return;
    setBusy(true);
    setErrorMsg("");
    try {
      await updateDoc(doc(db, "users", user.uid), {
        showOnlineStatus: showOnline,
        isPrivateProfile: isPrivateProfile,
      });
      setSuccessMsg("প্রাইভেসি সেটিংস সফলভাবে সেভ হয়েছে!");
      setTimeout(() => setSuccessMsg(""), 3000);
    } catch {
      setErrorMsg("সেটিংস সেভ হতে সমস্যা হয়েছে");
    } finally {
      setBusy(false);
    }
  };

  // ৪. রিপোর্ট সাবমিট
  const handleSendReport = async () => {
    if (!user || !reportReason) {
      setErrorMsg("রিপোর্টের কারণ নির্বাচন করুন");
      return;
    }
    setBusy(true);
    try {
      await addDoc(collection(db, "reports"), {
        reporterUid: user.uid,
        reason: reportReason,
        details: reportDetails,
        createdAt: serverTimestamp(),
      });
      setSuccessMsg("আপনার রিপোর্ট জমা নেওয়া হয়েছে। অ্যাডমিন টিম দ্রুত ব্যবস্থা নেবে।");
      setReportReason("");
      setReportDetails("");
      setTimeout(() => {
        setSuccessMsg("");
        setActiveTab("menu");
      }, 2500);
    } catch {
      setErrorMsg("রিপোর্ট পাঠাতে ব্যর্থ হয়েছে");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800 pb-16">
      {/* Top Header */}
      <div className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-gray-100 px-4 h-14 flex items-center gap-3">
        <button
          type="button"
          onClick={() => (activeTab === "menu" ? onBack() : setActiveTab("menu"))}
          className="p-1.5 -ml-1 text-gray-600 hover:text-gray-900 rounded-full active:bg-gray-100"
        >
          <ArrowLeft size={22} />
        </button>
        <h1 className="text-base font-bold text-gray-900 flex items-center gap-2">
          <ShieldCheck size={20} className="text-sky-600" />
          {activeTab === "menu" && "Settings & Privacy"}
          {activeTab === "deactivate" && "Deactivate Account"}
          {activeTab === "delete" && "Delete Account"}
          {activeTab === "privacy" && "Privacy & Visibility"}
          {activeTab === "report" && "Report a Problem"}
          {activeTab === "policies" && "Legal & Policies"}
        </h1>
      </div>

      {errorMsg && (
        <div className="m-4 p-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-medium text-red-600 flex items-center gap-2">
          <AlertTriangle size={16} className="shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="m-4 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700 flex items-center gap-2">
          <CheckCircle2 size={16} className="shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* প্রধান মেনু ভিউ */}
      {activeTab === "menu" && (
        <div className="p-4 space-y-4">
          {/* Account Control */}
          <div className="space-y-1">
            <p className="px-1 text-xs font-semibold uppercase tracking-wider text-gray-500">Account Ownership & Control</p>
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden divide-y divide-gray-100">
              <button
                type="button"
                onClick={() => { setErrorMsg(""); setActiveTab("deactivate"); }}
                className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-gray-50"
              >
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                    <UserX size={18} />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-gray-900">Deactivate Account</p>
                    <p className="text-xs text-gray-500">অ্যাকাউন্ট সাময়িকভাবে বন্ধ রাখুন</p>
                  </div>
                </div>
                <ChevronRight size={18} className="text-gray-400" />
              </button>

              <button
                type="button"
                onClick={() => { setErrorMsg(""); setActiveTab("delete"); }}
                className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-gray-50"
              >
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
                    <Trash2 size={18} />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-red-600">Delete Account Permanently</p>
                    <p className="text-xs text-gray-500">চিরতরে অ্যাকাউন্ট ও তথ্য মুছে ফেলুন</p>
                  </div>
                </div>
                <ChevronRight size={18} className="text-gray-400" />
              </button>
            </div>
          </div>

          {/* Privacy & Visibility */}
          <div className="space-y-1">
            <p className="px-1 text-xs font-semibold uppercase tracking-wider text-gray-500">Privacy & Visibility</p>
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden divide-y divide-gray-100">
              <button
                type="button"
                onClick={() => { setErrorMsg(""); setActiveTab("privacy"); }}
                className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-gray-50"
              >
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                    <Lock size={18} />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-gray-900">Active Status & Profile Lock</p>
                    <p className="text-xs text-gray-500">অনলাইন স্ট্যাটাস ও প্রোফাইল লক নিয়ন্ত্রণ</p>
                  </div>
                </div>
                <ChevronRight size={18} className="text-gray-400" />
              </button>
            </div>
          </div>

          {/* Safety & Report */}
          <div className="space-y-1">
            <p className="px-1 text-xs font-semibold uppercase tracking-wider text-gray-500">Safety & Support</p>
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden divide-y divide-gray-100">
              <button
                type="button"
                onClick={() => { setErrorMsg(""); setActiveTab("report"); }}
                className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-gray-50"
              >
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
                    <Flag size={18} />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-gray-900">Report a Problem / Harassment</p>
                    <p className="text-xs text-gray-500">কোনো পোস্ট, স্প্যাম বা ইউজার রিপোর্ট করুন</p>
                  </div>
                </div>
                <ChevronRight size={18} className="text-gray-400" />
              </button>
            </div>
          </div>

          {/* Legal Policies */}
          <div className="space-y-1">
            <p className="px-1 text-xs font-semibold uppercase tracking-wider text-gray-500">Legal & Terms</p>
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden divide-y divide-gray-100">
              <button
                type="button"
                onClick={() => { setErrorMsg(""); setActiveTab("policies"); }}
                className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-gray-50"
              >
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <FileText size={18} />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-gray-900">Privacy Policy & Terms of Service</p>
                    <p className="text-xs text-gray-500">গোপনীয়তা নীতি ও ব্যবহারের শর্তাবলী</p>
                  </div>
                </div>
                <ChevronRight size={18} className="text-gray-400" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ডিঅ্যাক্টিভেট স্ক্রিন */}
      {activeTab === "deactivate" && (
        <div className="p-4 space-y-4">
          <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <UserX size={24} />
            </div>
            <h2 className="text-base font-bold text-gray-900">Deactivating your Fly account</h2>
            <p className="text-xs text-gray-600 leading-relaxed">
              অ্যাকাউন্ট ডিঅ্যাক্টিভেট করলে আপনার প্রোফাইল ও পোস্ট সাময়িকভাবে লুকিয়ে রাখা হবে। অন্য কেউ আপনাকে সার্চ করে বা ফ্রেন্ডলিস্টে পাবে না।
            </p>
            <p className="text-xs font-semibold text-amber-700 bg-amber-50 p-2.5 rounded-xl">
              💡 আপনি যে কোনো সময় আবার পাসওয়ার্ড দিয়ে লগইন করলেই আপনার অ্যাকাউন্ট সাথে সাথে সচল হয়ে যাবে।
            </p>

            <div className="pt-2 space-y-2">
              <label className="text-xs font-semibold text-gray-700">পাসওয়ার্ড নিশ্চিত করুন</label>
              <input
                type="password"
                placeholder="আপনার অ্যাকাউন্টের পাসওয়ার্ড লিখুন"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full h-11 px-3.5 text-sm rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:border-amber-500 outline-none"
              />
            </div>

            <button
              type="button"
              disabled={busy || !password}
              onClick={handleDeactivate}
              className="w-full h-11 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-semibold text-sm disabled:opacity-50 transition-all"
            >
              {busy ? "অপেক্ষা করুন…" : "Deactivate My Account"}
            </button>
          </div>
        </div>
      )}

      {/* পার্মানেন্ট ডিলিট স্ক্রিন */}
      {activeTab === "delete" && (
        <div className="p-4 space-y-4">
          <div className="bg-white rounded-2xl p-5 border border-red-100 shadow-sm space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center">
              <Trash2 size={24} />
            </div>
            <h2 className="text-base font-bold text-red-600">Deleting your Fly account permanently</h2>
            <p className="text-xs text-gray-600 leading-relaxed">
              সতর্কতা: অ্যাকাউন্ট ডিলিট করলে আপনার প্রোফাইল, পোস্ট, ছবি, ভিডিও এবং মেসেজ চিরতরে মুছে যাবে। এই কাজ আর কখনো ফেরত আনা যাবে না।
            </p>

            <div className="pt-2 space-y-2">
              <label className="text-xs font-semibold text-gray-700">পাসওয়ার্ড নিশ্চিত করুন</label>
              <input
                type="password"
                placeholder="পাসওয়ার্ড লিখুন"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full h-11 px-3.5 text-sm rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:border-red-500 outline-none"
              />
            </div>

            <button
              type="button"
              disabled={busy || !password}
              onClick={handleDeleteAccount}
              className="w-full h-11 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-sm disabled:opacity-50 transition-all shadow-md shadow-red-200"
            >
              {busy ? "মুছে ফেলা হচ্ছে…" : "Permanently Delete Account"}
            </button>
          </div>
        </div>
      )}

      {/* প্রাইভেসি স্ক্রিন */}
      {activeTab === "privacy" && (
        <div className="p-4 space-y-4">
          <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-gray-900">Active Status (অনলাইন স্ট্যাটাস)</p>
                <p className="text-xs text-gray-500">বন্ধুরা দেখতে পারবে আপনি কখন সক্রিয় আছেন</p>
              </div>
              <input
                type="checkbox"
                checked={showOnline}
                onChange={(e) => setShowOnline(e.target.checked)}
                className="w-5 h-5 rounded text-sky-600 focus:ring-sky-500"
              />
            </div>

            <hr className="border-gray-100" />

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-gray-900">Lock Profile (প্রাইভেট প্রোফাইল)</p>
                <p className="text-xs text-gray-500">শুধুমাত্র আপনার বন্ধুরা আপনার পোস্ট ও তথ্য দেখতে পারবে</p>
              </div>
              <input
                type="checkbox"
                checked={isPrivateProfile}
                onChange={(e) => setIsPrivateProfile(e.target.checked)}
                className="w-5 h-5 rounded text-sky-600 focus:ring-sky-500"
              />
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleSavePrivacy}
              className="w-full h-10 mt-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm disabled:opacity-50 transition-all"
            >
              {busy ? "সংরক্ষণ হচ্ছে…" : "Save Changes"}
            </button>
          </div>
        </div>
      )}

      {/* রিপোর্ট স্ক্রিন */}
      {activeTab === "report" && (
        <div className="p-4 space-y-4">
          <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm space-y-3">
            <h2 className="text-base font-bold text-gray-900">Submit a Report</h2>
            <p className="text-xs text-gray-500">Fly প্ল্যাটফর্মকে নিরাপদ রাখতে আপত্তিকর কনটেন্ট বা স্প্যাম রিপোর্ট করুন।</p>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-700">কারণ নির্বাচন করুন</label>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full h-11 px-3 text-sm rounded-xl border border-gray-200 bg-gray-50 outline-none"
              >
                <option value="">-- একটি কারণ বাছুন --</option>
                <option value="spam">স্প্যাম বা ভুয়া তথ্য</option>
                <option value="harassment">হয়রানি বা হুমকি</option>
                <option value="nudity">অনুপযুক্ত বা আপত্তিকর মিডিয়া</option>
                <option value="hate_speech">বিদ্বেষমূলক বক্তব্য</option>
                <option value="other">অন্যান্য সমস্যা</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-700">বিস্তারিত লিখুন (ঐচ্ছিক)</label>
              <textarea
                rows={3}
                placeholder="সমস্যা সম্পর্কে সংক্ষেপে লিখুন..."
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                className="w-full p-3 text-sm rounded-xl border border-gray-200 bg-gray-50 outline-none resize-none"
              />
            </div>

            <button
              type="button"
              disabled={busy || !reportReason}
              onClick={handleSendReport}
              className="w-full h-11 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-semibold text-sm disabled:opacity-50 transition-all"
            >
              {busy ? "পাঠানো হচ্ছে…" : "Submit Report"}
            </button>
          </div>
        </div>
      )}

      {/* পলিসি ও টার্মস স্ক্রিন */}
      {activeTab === "policies" && (
        <div className="p-4 space-y-4 text-xs text-gray-600 leading-relaxed">
          <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm space-y-2">
            <h3 className="text-sm font-bold text-gray-900">১. Privacy Policy (গোপনীয়তা নীতি)</h3>
            <p>Fly অ্যাপে ব্যবহারকারীর গোপনীয়তাকে সর্বোচ্চ গুরুত্ব দেওয়া হয়। আমরা শুধুমাত্র অ্যাকাউন্ট তৈরি, যোগাযোগ ও সোশ্যাল ফিড পরিচালনার জন্য নাম, ইমেইল এবং পোস্ট করা কনটেন্ট সংরক্ষণ করি।</p>
            <p>আমাদের ডেটা এনক্রিপ্টেড এবং কোনো থার্ড পার্টি বিজ্ঞাপনদাতার কাছে ব্যবহারকারীর ব্যক্তিগত তথ্য বিক্রি করা হয় না।</p>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm space-y-2">
            <h3 className="text-sm font-bold text-gray-900">২. Terms of Service (ব্যবহারের নীতিমালা)</h3>
            <p>Fly ব্যবহার করতে হলে কোনো ধরনের সাইবার বুলিং, অনৈতিক কনটেন্ট বা ক্ষতিকর বক্তব্য ছড়ানো সম্পূর্ণ নিষিদ্ধ। নীতিমালা ভঙ্গকারী ব্যবহারকারীর অ্যাকাউন্ট কোনো পূর্ব সতর্কতা ছাড়াই ব্যান করা হতে পারে।</p>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm space-y-2">
            <h3 className="text-sm font-bold text-gray-900">৩. Data Deletion Policy (তথ্য মোছার নীতি)</h3>
            <p>গুগল প্লে স্টোরের নীতিমালা অনুযায়ী, যেকোনো ব্যবহারকারী এই ড্যাশবোর্ডের "Delete Account Permanently" অপশন থেকে তৎক্ষণাৎ তার সম্পূর্ণ ডেটা ও অ্যাকাউন্ট চিরতরে মুছে ফেলতে পারেন।</p>
          </div>
        </div>
      )}
    </div>
  );
}
