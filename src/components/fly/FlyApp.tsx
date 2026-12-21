import { flyLogo } from "./brand";
import { initAppLanguage } from "../../lib/appLanguage";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";

import {
  rankForYou,
  readSavedOrder,
  refreshOrderIds,
  saveOrder,
  stableAppend,
  trendingTags,
  viralIds,
} from "./recommend";

import { AD_CONFIG, BannerAd, InterstitialHost } from "./ads";
import { PremiumThemeHost } from "./premium";
import { AppUpdateBanner } from "./AppUpdate";

import {
  Bell,
  Bird,
  Loader2,
  Menu,
  Pause,
  Search,
  Bug,               // ← নতুন যোগ করা আইকন
  User,              // ← ইউজার আইকন (আপনার UI‑তে দরকার হলে)
} from "lucide-react";

import { doc, getDoc } from "firebase/firestore";
import { db } from "../../lib/firebase";

import { NotificationsPage } from "./NotificationsPage";
import { useAppNotifications } from "../../lib/appNotifications";
import { AuthProvider, useAuth } from "./AuthContext";
import { CallProvider } from "./CallProvider";
import { GroupCallProvider } from "./GroupCallProvider";

import { AuthPage } from "./AuthPage";
import { SplashScreen } from "./SplashScreen";
import { EmailTwoFactorGate, emailGatePassed } from "./EmailTwoFactorGate";
import { suspendedUntil } from "./moderation";

import { BottomNav, type TabId } from "./BottomNav";
import { CreatePostModal } from "./CreatePostModal";
import { ChatView } from "./ChatView";
import { GroupChatView } from "./GroupChatView";
import { MessagesPage } from "./MessagesPage";
import { FlyAIPage } from "./FlyAIPage";
import { CallHistoryPage } from "./CallHistoryPage";
import { ProfilePage } from "./ProfilePage";
import { SearchPage } from "./SearchPage";
import { LiveNowStrip } from "./LivePage";
import { PostCard } from "./PostCard";
import { SuggestedUsers } from "./SuggestedUsers";
import { ReelsPage } from "./ReelsPage";
import { StoriesBar } from "./Stories";

import { usePosts } from "./usePosts";
import { mixSponsored, useBoostPosts } from "./boost";
import { TagFilterBar, collectTags, filterByTag } from "./TagFilterBar";

import { useMessageNotifications } from "./useMessageNotifications";
import { useUnreadMessages } from "./useUnreadMessages";

import type { GroupConversation, UserProfile } from "./types";
import { checkFriendBirthdays, startWatchdog } from "./appWatchdog";
import { fetchProfile, groupFromData } from "./chat";

/* -------------------------------------------------------------------------- */
/*                         UI‑কম্পোনেন্ট‑ইম্পোর্ট (Button)                  */
/* -------------------------------------------------------------------------- */
// আপনার প্রকল্পে যদি shadcn‑ui অথবা অন্য কোনো UI লাইব্রেরি ব্যবহার করেন
// তাহলে নিচের ইম্পোর্টটি আপনার প্রকৃত পাথ অনুযায়ী সমন্বয় করুন
import { Button } from "@/components/ui/button";   // ← নিশ্চিত করুন পাথ ঠিক

/* -------------------------------------------------------------------------- */
/*                         বাগ‑রিপোর্ট হেল্পার ফাংশন                     */
/* -------------------------------------------------------------------------- */
const handleReportBug = () => {
  const mail = "52sagorislam46@gmail.com";
  const subject = "Bug Report - Fly App";
  const body = `সাগর ভাই,

আপনি যে বাগটি দেখছেন তার বর্ণনা এখানে লিখুন:

[বর্ণনা]`;

  window.location.href = `mailto:${mail}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(body)}`;
};

/* -------------------------------------------------------------------------- */
/*                               মূল শেল কম্পোনেন্ট                         */
/* -------------------------------------------------------------------------- */
function Shell() {
  /* ---------- অ্যাপের স্টেট, হুক ও লজিক ---------- */
  const { user, profile } = useAuth();
  const [activeTab, setActiveTab] = useState<TabId>("feed");

  // আপনার আগের প্রকল্পে থাকা সব হুক‑লজিক এখানে রাখুন
  // উদাহরণ (প্রয়োজনে আপনার প্রকৃত হুকগুলো যোগ করুন)
  const {
    posts,
    loading: postsLoading,
    error: postsError,
    loadMore,
  } = usePosts();

  const { unreadCount } = useAppNotifications();
  const { unreadMessages } = useUnreadMessages();

  // … (অন্যান্য useEffect / watchDog ইত্যাদি) …

  /* ---------- UI রেন্ডারিং ---------- */
  return (
    <div className="flex min-h-screen flex-col bg-[#F8F9FA]">
      {/* ---------- হেডার ---------- */}
      <header className="flex items-center justify-between p-4 bg-white border-b">
        <img src={flyLogo} alt="Fly logo" className="h-8" />
        <div className="flex gap-3">
          <Button variant="ghost" size="icon" className="rounded-full">
            <Bell size={22} />
          </Button>
          <Button variant="ghost" size="icon" className="rounded-full">
            <User size={22} />
          </Button>
        </div>
      </header>

      {/* ---------- প্রধান কন্টেন্ট (ফিড, রিলস, ইত্যাদি) ---------- */}
      <main className="flex-1 overflow-y-auto p-4">
        {activeTab === "feed" && (
          <Feed
            onOpenProfile={(uid) => setActiveTab("profile")}
            onOpenSearch={() => setActiveTab("search")}
            onOpenNotifications={() => setActiveTab("notifications")}
            onOpenReels={(postId) => setActiveTab("reels")}
            onOpenMenu={() => setActiveTab("menu")}
            unreadCount={unreadCount}
          />
        )}
        {/* আপনার অন্য ট্যাবের কন্টেন্টগুলো এখানে রাখুন (messages, reels, ইত্যাদি) */}
      </main>

      {/* ---------- বটম নেভিগেশন ---------- */}
      <BottomNav activeTab={activeTab} setActiveTab={setActiveTab} />

      {/* ---------- “Report a Bug” বাটন (স্ক্রিনের নিচের কেন্দ্র) ---------- */}
      <div className="fixed bottom-4 left-0 right-0 flex justify-center">
        <button
          onClick={handleReportBug}
          className="flex items-center gap-2 rounded-xl bg-red-50 px-4 py-2 text-red-600 hover:bg-red-100 border border-red-100 transition-colors"
        >
          <Bug size={20} />
          <span className="font-medium">Report a Bug</span>
        </button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                         রুট‑কম্পোনেন্ট (প্রোভাইডার)                     */
/* -------------------------------------------------------------------------- */
export function FlyApp() {
  return (
    <AuthProvider>
      <CallProvider>
        <GroupCallProvider>
          <Shell />
        </GroupCallProvider>
      </CallProvider>
    </AuthProvider>
  );
}
