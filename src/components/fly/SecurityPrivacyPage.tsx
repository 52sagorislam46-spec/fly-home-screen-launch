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

  // 1. Temporary Deactivation
  const handleDeactivate = async () => {
    if (!user || !password) {
      setErrorMsg("Please enter your password to continue.");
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
      setErrorMsg(
        err.message?.includes("wrong-password") || err.message?.includes("invalid-credential")
          ? "Incorrect password! Please try again."
          : "Failed to deactivate account. Please try again."
      );
    } finally {
      setBusy(false);
    }
  };

  // 2. Permanent Delete
  const handleDeleteAccount = async () => {
    if (!user || !password) {
      setErrorMsg("Password is required to confirm account deletion.");
      return;
    }
    setBusy(true);
    setErrorMsg("");
    try {
      if (user.email) {
        const cred = EmailAuthProvider.credential(user.email, password);
        await reauthenticateWithCredential(user, cred);
      }
      try {
        await deleteDoc(doc(db, "users", user.uid));
      } catch {}

      await deleteUser(user);
      window.location.reload();
    } catch (err: any) {
      setErrorMsg(
        err.message?.includes("wrong-password") || err.message?.includes("invalid-credential")
          ? "Incorrect password!"
          : "Could not delete account. Please log in again and retry."
      );
    } finally {
      setBusy(false);
    }
  };

  // 3. Save Privacy Settings
  const handleSavePrivacy = async () => {
    if (!user) return;
    setBusy(true);
    setErrorMsg("");
    try {
      await updateDoc(doc(db, "users", user.uid), {
        showOnlineStatus: showOnline,
        isPrivateProfile: isPrivateProfile,
      });
      setSuccessMsg("Privacy settings saved successfully!");
      setTimeout(() => setSuccessMsg(""), 3000);
    } catch {
      setErrorMsg("Failed to save settings. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  // 4. Submit Report
  const handleSendReport = async () => {
    if (!user || !reportReason) {
      setErrorMsg("Please select a reason for your report.");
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
      setSuccessMsg("Your report has been submitted. Our team will review it shortly.");
      setReportReason("");
      setReportDetails("");
      setTimeout(() => {
        setSuccessMsg("");
        setActiveTab("menu");
      }, 2500);
    } catch {
      setErrorMsg("Failed to send report. Please try again.");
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

      {/* Main Menu View */}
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
                    <p className="text-xs text-gray-500">Temporarily deactivate your profile and posts</p>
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
                    <p className="text-xs text-gray-500">Permanently delete your account and all data</p>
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
                    <p className="text-xs text-gray-500">Control online status and profile privacy</p>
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
                    <p className="text-xs text-gray-500">Report inappropriate posts, spam, or abusive users</p>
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
                    <p className="text-xs text-gray-500">Read our privacy policy and terms of service</p>
                  </div>
                </div>
                <ChevronRight size={18} className="text-gray-400" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Deactivate Screen */}
      {activeTab === "deactivate" && (
        <div className="p-4 space-y-4">
          <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <UserX size={24} />
            </div>
            <h2 className="text-base font-bold text-gray-900">Deactivating your Fly account</h2>
            <p className="text-xs text-gray-600 leading-relaxed">
              Deactivating your account will temporarily hide your profile, posts, and comments. Other members won't be able to find you through search or their friends list.
            </p>
            <p className="text-xs font-semibold text-amber-700 bg-amber-50 p-2.5 rounded-xl">
              💡 You can reactivate your account at any time simply by logging back in with your password.
            </p>

            <div className="pt-2 space-y-2">
              <label className="text-xs font-semibold text-gray-700">Confirm Password</label>
              <input
                type="password"
                placeholder="Enter your account password"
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
              {busy ? "Please wait…" : "Deactivate My Account"}
            </button>
          </div>
        </div>
      )}

      {/* Delete Screen */}
      {activeTab === "delete" && (
        <div className="p-4 space-y-4">
          <div className="bg-white rounded-2xl p-5 border border-red-100 shadow-sm space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center">
              <Trash2 size={24} />
            </div>
            <h2 className="text-base font-bold text-red-600">Deleting your Fly account permanently</h2>
            <p className="text-xs text-gray-600 leading-relaxed">
              Warning: Permanently deleting your account will erase your profile, all posts, photos, videos, and messages forever. This action cannot be undone.
            </p>

            <div className="pt-2 space-y-2">
              <label className="text-xs font-semibold text-gray-700">Confirm Password</label>
              <input
                type="password"
                placeholder="Enter your password"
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
              {busy ? "Deleting…" : "Permanently Delete Account"}
            </button>
          </div>
        </div>
      )}

      {/* Privacy Screen */}
      {activeTab === "privacy" && (
        <div className="p-4 space-y-4">
          <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-gray-900">Active Status</p>
                <p className="text-xs text-gray-500">Friends can see when you are active</p>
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
                <p className="text-sm font-semibold text-gray-900">Lock Profile (Private)</p>
                <p className="text-xs text-gray-500">Only your friends can view your posts and details</p>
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
              {busy ? "Saving…" : "Save Changes"}
            </button>
          </div>
        </div>
      )}

      {/* Report Screen */}
      {activeTab === "report" && (
        <div className="p-4 space-y-4">
          <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm space-y-3">
            <h2 className="text-base font-bold text-gray-900">Submit a Report</h2>
            <p className="text-xs text-gray-500">Help keep Fly safe by reporting inappropriate content, harassment, or spam.</p>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-700">Select Reason</label>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full h-11 px-3 text-sm rounded-xl border border-gray-200 bg-gray-50 outline-none"
              >
                <option value="">-- Choose a reason --</option>
                <option value="spam">Spam or misleading information</option>
                <option value="harassment">Harassment or bullying</option>
                <option value="nudity">Inappropriate or offensive media</option>
                <option value="hate_speech">Hate speech or symbols</option>
                <option value="other">Other issue</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-700">Details (Optional)</label>
              <textarea
                rows={3}
                placeholder="Briefly describe what happened..."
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
              {busy ? "Submitting…" : "Submit Report"}
            </button>
          </div>
        </div>
      )}

      {/* Policies Screen */}
      {activeTab === "policies" && (
        <div className="p-4 space-y-4 text-xs text-gray-600 leading-relaxed">
          <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm space-y-2">
            <h3 className="text-sm font-bold text-gray-900">1. Privacy Policy</h3>
            <p>At Fly, user privacy is our highest priority. We only collect and store your name, email, and posted content to operate your profile, messaging, and social feed.</p>
            <p>Your data is encrypted and we never sell your personal information to third-party advertisers or data brokers.</p>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm space-y-2">
            <h3 className="text-sm font-bold text-gray-900">2. Terms of Service</h3>
            <p>By using Fly, you agree not to engage in cyberbullying, hate speech, or sharing offensive or unlawful content. Violations may result in immediate suspension or permanent termination of your account.</p>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm space-y-2">
            <h3 className="text-sm font-bold text-gray-900">3. Data Deletion Policy</h3>
            <p>In accordance with Google Play Store guidelines and international data privacy laws, any user can permanently erase their account and all associated data anytime using the 'Delete Account Permanently' option in this dashboard.</p>
          </div>
        </div>
      )}
    </div>
  );
}
