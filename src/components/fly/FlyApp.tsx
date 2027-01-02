import { flyLogo } from "./brand";
import { initAppLanguage } from "../../lib/appLanguage";
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { rankForYou, readSavedOrder, refreshOrderIds, saveOrder, stableAppend, trendingTags, viralIds } from "./recommend";
import { AD_CONFIG, BannerAd, InterstitialHost } from "./ads";
import { PremiumThemeHost } from "./premium";
import { AppUpdateBanner } from "./AppUpdate";
import { Bell, Bird, Loader2, Menu, Pause, Search, Bug } from "lucide-react";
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

function Feed({
  onOpenProfile,
  onOpenSearch,
  onOpenNotifications,
  onOpenReels,
  onOpenMenu,
  unreadCount,
  apiRef,
}: {
  onOpenProfile: (uid: string) => void;
  onOpenSearch: () => void;
  onOpenNotifications: () => void;
  onOpenReels: (postId: string) => void;
  onOpenMenu: () => void;
  onCreate: () => void;
  unreadCount: number;
  apiRef?: MutableRefObject<{ refresh: () => void } | null>;
}) {
  const FEED_SEEN_KEY = "fly_feed_seen_v1";
  const { posts, loading, loadingMore, hasMore, loadMore, refresh } =
    usePosts();
  const { user, profile } = useAuth();
  const [tag, setTag] = useState<string | null>(null);
  const [feedMode, setFeedMode] = useState<"foryou" | "latest">("foryou");
  const orderRef = useRef<string[]>([]);
  const seenIdsRef = useRef<string[] | null>(null);
  const [orderInitialized, setOrderInitialized] = useState(false);

  useEffect(() => {
    if (orderInitialized || posts.length === 0) return;
    const savedSeen = readSavedOrder(FEED_SEEN_KEY);
    const seen = new Set(savedSeen ?? []);
    const newIds = posts.filter((post) => !seen.has(post.id)).map((post) => post.id);
    orderRef.current = refreshOrderIds(posts, savedSeen ?? [], newIds);
    const nextSeen = [...new Set([...(savedSeen ?? []), ...posts.map((post) => post.id)])];
    seenIdsRef.current = nextSeen;
    saveOrder(FEED_SEEN_KEY, nextSeen);
    setOrderInitialized(true);
  }, [orderInitialized, posts]);

  const tags = collectTags(posts);
  const trending = useMemo(() => trendingTags(posts), [posts]);
  const viral = useMemo(() => viralIds(posts), [posts]);
  const orderedPosts = useMemo(() => {
    const ranked = feedMode === "latest"
      ? posts
      : rankForYou(posts, user?.uid, profile?.following ?? []);
    if (!orderInitialized) return ranked;
    const ordered = stableAppend(orderRef.current, ranked);
    orderRef.current = ordered.map((post) => post.id);
    return ordered;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posts, feedMode, orderInitialized]);
  const sponsored = useBoostPosts("approved");
  const visiblePosts = tag ? filterByTag(orderedPosts, tag) : mixSponsored(orderedPosts, sponsored ?? []);

  const refreshFeed = useCallback(async () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    const fresh = await refresh();
    const seenIds = seenIdsRef.current ?? readSavedOrder(FEED_SEEN_KEY) ?? posts.map((post) => post.id);
    const seen = new Set(seenIds);
    const itemsById = new Map([...posts, ...fresh].map((post) => [post.id, post]));
    const items = [...itemsById.values()];
    const newIds = fresh.filter((post) => !seen.has(post.id)).map((post) => post.id);
    orderRef.current = refreshOrderIds(items, orderRef.current, newIds);
    const nextSeen = [...new Set([...seenIds, ...items.map((post) => post.id)])];
    seenIdsRef.current = nextSeen;
    saveOrder(FEED_SEEN_KEY, nextSeen);
    setOrderInitialized(true);
  }, [posts, refresh]);

  useEffect(() => {
    if (!apiRef) return;
    apiRef.current = { refresh: () => { void refreshFeed(); } };
    return () => {
      apiRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiRef, refreshFeed]);

  // Pull-to-refresh on the home timeline (Facebook-style, ~1s loader).
  const [pull, setPull] = useState(0);
  const [pulling, setPulling] = useState(false);
  const pullRef = useRef({ startY: -1, dist: 0 });
  useEffect(() => {
    const onStart = (e: TouchEvent) => {
      pullRef.current = { startY: window.scrollY <= 0 ? (e.touches[0]?.clientY ?? 0) : -1, dist: 0 };
    };
    const onMove = (e: TouchEvent) => {
      if (pullRef.current.startY < 0 || pulling) return;
      const d = (e.touches[0]?.clientY ?? 0) - pullRef.current.startY;
      pullRef.current.dist = d > 0 ? d * 0.5 : 0;
      setPull(pullRef.current.dist);
    };
    const onEnd = () => {
      const d = pullRef.current.dist;
      pullRef.current = { startY: -1, dist: 0 };
      setPull(0);
      if (d > 60 && !pulling) {
        setPulling(true);
        orderRef.current = [];
        void Promise.all([refreshFeed(), new Promise((r) => setTimeout(r, 1000))]).finally(() =>
          setPulling(false),
        );
      }
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
    };
  }, [refreshFeed, pulling]);

  return (
    <div>
      {(pull > 0 || pulling) && (
        <div
          className="fixed left-0 right-0 top-14 z-20 flex justify-center pointer-events-none"
          style={{ transform: `translateY(${pulling ? 8 : Math.min(pull, 70) - 20}px)` }}
        >
          <div className="w-9 h-9 rounded-full bg-white shadow-md border border-gray-100 flex items-center justify-center">
            <div
              className={`w-5 h-5 rounded-full border-2 border-sky-500 border-t-transparent ${pulling ? "animate-spin" : ""}`}
              style={pulling ? undefined : { transform: `rotate(${pull * 4}deg)` }}
            />
          </div>
        </div>
      )}
      <header className="sticky top-0 bg-white/90 backdrop-blur-xl border-b border-gray-100 px-5 h-14 flex items-center gap-2 z-10">
        <img src={flyLogo.url} alt="Fly" className="w-8 h-8 rounded-xl object-cover" />
        <h1 className="text-xl font-bold text-gray-900">Fly</h1>
        <button
          onClick={onOpenNotifications}
          aria-label="Notifications"
          className="ml-auto relative w-9 h-9 rounded-full bg-gray-50 border border-gray-100 flex items-center justify-center text-gray-500 active:scale-90 transition-transform"
        >
          <Bell size={18} />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>
        
        <button
          onClick={onOpenMenu}
          aria-label="Menu"
          className="w-9 h-9 rounded-full bg-gray-50 border border-gray-100 flex items-center justify-center text-gray-500 active:scale-90 transition-transform"
        >
          <Menu size={18} />
        </button>
      </header>
      <StoriesBar />
      <LiveNowStrip />
      <div className="hidden gap-2 px-4 pt-2">
        {(["foryou", "latest"] as const).map((m) => (
          <button
            key={m}
            onClick={() => {
              orderRef.current = [];
              setFeedMode(m);
            }}
            className={`h-8 px-3 rounded-full text-xs font-semibold ${
              feedMode === m ? "bg-gray-900 text-white" : "bg-gray-50 text-gray-600 border border-gray-100"
            }`}
          >
            {m === "foryou" ? "✨ For You" : "Latest"}
          </button>
        ))}
      </div>
      <TagFilterBar tags={tags} active={tag} onChange={setTag} trending={trending} />
      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-sky-500" />
        </div>
      ) : visiblePosts.length === 0 ? (
        <p className="text-center text-sm text-gray-400 py-16">
          {tag ? `No posts tagged #${tag}.` : "No posts yet. Be the first to fly!"}
        </p>
      ) : (
        <>
          {visiblePosts.map((p, i) => (
            <div key={p.id}>
              {viral.has(p.id) && (
                <div className="px-4 pt-3 text-xs font-bold text-orange-500">🔥 Viral now</div>
              )}
              <PostCard
                post={p}
                onOpenProfile={onOpenProfile}
                onOpenReels={onOpenReels}
              />
              {i === 1 && <SuggestedUsers onOpenProfile={onOpenProfile} />}
              {(i + 1) % AD_CONFIG.feedAdEvery === 0 && <BannerAd />}
            </div>
          ))}
          {hasMore && (
            <div className="flex justify-center px-4 py-5">
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                className="rounded-full bg-gray-50 px-4 py-2 text-xs font-semibold text-sky-600 disabled:opacity-50"
              >
                {loadingMore ? "Loading…" : "Load older posts"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Shell() {
  const handleReportBug = () => {
    window.location.href = "mailto:52sagorislam46@gmail.com?subject=Bug Report - Fly App&body=Please describe the issue here...";
  };
  const { user, profile, loading, logOut } = useAuth();
  useMessageNotifications();
  const [tab, setTab] = useState<TabId>("home");
  const [startReelId, setStartReelId] = useState<string | null>(null);
  const [viewProfile, setViewProfile] = useState<string | null>(null);
  const [chatWith, setChatWith] = useState<UserProfile | null>(null);
  const [groupChat, setGroupChat] = useState<GroupConversation | null>(null);
  const [composing, setComposing] = useState(false);
  const [searching, setSearching] = useState(false);
  const [notifying, setNotifying] = useState(false);
  const [callHistory, setCallHistory] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const { unread } = useAppNotifications(user?.uid);
  const hasUnreadMessages = useUnreadMessages();
  const feedApiRef = useRef<{ refresh: () => void } | null>(null);
  const [openProfileMenu, setOpenProfileMenu] = useState(false);
  const watchUserRef = useRef<{ uid: string; name: string } | null>(null);
  watchUserRef.current = profile ? { uid: profile.uid, name: `${profile.displayName} (@${profile.username})` } : null;
  useEffect(() => startWatchdog(() => watchUserRef.current), []);
  useEffect(() => {
    if (profile?.uid) void checkFriendBirthdays(profile).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.uid]);

  // ---- Browser/system back-button support ----
  // Every in-app navigation pushes a history entry holding a snapshot of the
  // view state, so pressing back restores the previous view instead of
  // exiting the app.
  const poppingRef = useRef(false);
  const snapshot = () => ({
    tab,
    viewProfile,
    chatWith,
    groupChat,
    composing,
    searching,
    notifying,
    callHistory,
  });
  const applySnapshot = (snap: ReturnType<typeof snapshot> | null) => {
    setTab(snap?.tab ?? "home");
    setViewProfile(snap?.viewProfile ?? null);
    setChatWith(snap?.chatWith ?? null);
    setGroupChat(snap?.groupChat ?? null);
    setComposing(snap?.composing ?? false);
    setSearching(snap?.searching ?? false);
    setNotifying(snap?.notifying ?? false);
    setCallHistory(snap?.callHistory ?? false);
  };

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      poppingRef.current = true;
      applySnapshot((e.state as { snap?: ReturnType<typeof snapshot> } | null)?.snap ?? null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const restoredRef = useRef(false);
  useEffect(() => {
    if (!user) return;
    // After a page refresh, reopen the screen the user was on (e.g. inbox).
    if (!restoredRef.current) {
      restoredRef.current = true;
      const saved = (window.history.state as { snap?: ReturnType<typeof snapshot> } | null)?.snap;
      const p = new URLSearchParams(window.location.search);
      if (saved && !p.get("chat") && !p.get("group") && !p.get("user")) {
        poppingRef.current = false;
        applySnapshot(saved);
        return;
      }
    }
    poppingRef.current = false;
    const current = (window.history.state as { snap?: unknown } | null)?.snap;
    let same = false;
    try {
      same = JSON.stringify(current) === JSON.stringify(snapshot());
    } catch {
      same = false;
    }
    if (same) return;
    window.history.pushState({ flyNav: true, snap: snapshot() }, "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, tab, viewProfile, chatWith, groupChat, composing, searching, notifying, callHistory]);

  /** On-screen back buttons behave exactly like the phone's back button. */
  const goBackOr = (fallback: () => void) => {
    const st = window.history.state as { flyNav?: boolean } | null;
    if (st?.flyNav && window.history.length > 1) window.history.back();
    else fallback();
  };
  // Swipe between main tabs: Home <-> Reels <-> Search <-> Messages <-> Profile
  const swipeTouchRef = useRef<{ x: number; y: number; ignore: boolean } | null>(null);

  const navigateTab = (next: "home" | "reels" | "search" | "messages" | "profile") => {
    setViewProfile(null);
    setGroupChat(null);
    setNotifying(false);
    setCallHistory(false);
    if (next === "search") {
      setSearching(true);
    } else {
      setSearching(false);
      setTab(next);
      if (next === "home") feedApiRef.current?.refresh();
            if (next === "reels") {
        setTimeout(() => window.dispatchEvent(new Event("fly:reels-scroll-top")), 100);
      }
    }
  };

  const onMainTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    const target = e.target as HTMLElement | null;
    const ignore = !!target?.closest("input, textarea, select, [data-no-swipe], .overflow-x-auto, input[type='range']");
    swipeTouchRef.current = { x: t.clientX, y: t.clientY, ignore };
  };

  const onMainTouchEnd = (e: React.TouchEvent) => {
    const start = swipeTouchRef.current;
    swipeTouchRef.current = null;
    if (!start || start.ignore) return;

    // Only swipe on main top-level tabs (not inside active chats, modals or sub-pages)
    if (aiOpen || callHistory || notifying || viewProfile || chatWith || groupChat || composing) return;

    const t = e.changedTouches[0];
    if (!t) return;
    const deltaX = t.clientX - start.x;
    const deltaY = t.clientY - start.y;

    // Must be a clear horizontal swipe (at least 60px and 1.4x more horizontal than vertical)
    if (Math.abs(deltaX) < 60 || Math.abs(deltaX) < Math.abs(deltaY) * 1.4) return;

    const order = ["home", "reels", "search", "messages", "profile"] as const;
    const current = searching ? "search" : tab;
    const idx = order.indexOf(current as any);
    if (idx === -1) return;

    if (deltaX < 0 && idx < order.length - 1) {
      // Swiped Left (আঙুল দিয়ে বামে ঠেলা) -> Go forward
      const nextTab = order[idx + 1];
      if (nextTab) navigateTab(nextTab);
    } else if (deltaX > 0 && idx > 0) {
      // Swiped Right (আঙুল দিয়ে ডানে ঠেলা) -> Go backward
      const previousTab = order[idx - 1];
      if (previousTab) navigateTab(previousTab);
    }
  };

  const openProfile = (uid: string) => {
    setChatWith(null);
    setGroupChat(null);
    setSearching(false);
    setCallHistory(false);
    setViewProfile(uid);
  };

  const openChat = (profile: UserProfile) => {
    setViewProfile(null);
    setGroupChat(null);
    setChatWith(profile);
  };

  const openGroup = (group: GroupConversation) => {
    setViewProfile(null);
    setChatWith(null);
    setGroupChat(group);
  };

  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(window.location.search);
    const chatId = params.get("chat");
    const groupId = params.get("group");
    const userId = params.get("user");
    if (userId) {
      openProfile(userId);
    } else if (chatId) {
      void fetchProfile(chatId).then((profile) => {
        if (profile) openChat(profile);
      });
    } else if (groupId) {
      void getDoc(doc(db, "conversations", groupId)).then((snap) => {
        if (snap.exists()) {
          openGroup(groupFromData(snap.id, snap.data() as Record<string, unknown>));
        }
      });
    }
  }, [user]);

  if (loading) {
    return (
<SplashScreen />);
  }

  if (!user) return <AuthPage />;
  if (profile?.emailTwoFactor) {
    const gate = <EmailTwoFactorGate email={profile.email || user.email || ""} onCancel={() => void logOut()} />;
    if (!emailGatePassed(profile.email || user.email || "")) return gate;
  }

  // Admin suspension: the account is paused until the given date.
  if (profile && suspendedUntil(profile) > 0) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white px-6">
        <div className="w-full max-w-sm text-center space-y-3">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 text-amber-500 flex items-center justify-center">
            <Pause size={26} />
          </div>
          <h1 className="text-lg font-bold text-gray-900">Account suspended</h1>
          <p className="text-sm text-gray-500">
            {profile.suspendedReason ||
              "Your account has been suspended by the Fly admin."}
          </p>
          <p className="text-xs text-gray-400">
            You can use Fly again after{" "}
            {new Date(suspendedUntil(profile)).toLocaleString()}.
          </p>
          <button
            onClick={() => void logOut()}
            className="w-full h-11 rounded-2xl bg-gray-900 text-white font-semibold"
          >
            Log out
          </button>
        </div>
      </div>
    );
  }

  if (chatWith) {
    return (
      <div className="mx-auto w-full max-w-md bg-white">
        <ChatView
          other={chatWith}
          onBack={() => goBackOr(() => setChatWith(null))}
          onOpenProfile={openProfile}
        />

      </div>
    );
  }

  if (groupChat) {
    return (
      <div className="mx-auto w-full max-w-md bg-white">
        <GroupChatView
          group={groupChat}
          onBack={() => goBackOr(() => setGroupChat(null))}
        />
      </div>
    );
  }

    return (
    <div
      className="mx-auto w-full max-w-md min-h-screen bg-white relative pb-24"
      onTouchStart={onMainTouchStart}
      onTouchEnd={onMainTouchEnd}
      onTouchCancel={() => { swipeTouchRef.current = null; }}
    >
      {aiOpen ? (
        <FlyAIPage onBack={() => setAiOpen(false)} onOpenChat={(p) => { setAiOpen(false); openChat(p); }} />
      ) : callHistory ? (
        <CallHistoryPage
          onBack={() => setCallHistory(false)}
          onOpenProfile={openProfile}
        />
      ) : notifying ? (
        <NotificationsPage
          onBack={() => setNotifying(false)}
          onOpenProfile={(uid) => {
            setNotifying(false);
            openProfile(uid);
          }}
        />
      ) : searching ? (
        <SearchPage
          onOpenProfile={openProfile}
          onBack={() => setSearching(false)}
        />
      ) : viewProfile ? (
        <ProfilePage
          uid={viewProfile}
          onBack={() => setViewProfile(null)}
          onOpenChat={openChat}
          onOpenProfile={openProfile}
        />
      ) : tab === "home" ? (
        <Feed
          onOpenProfile={openProfile}
          onOpenSearch={() => setSearching(true)}
          onOpenNotifications={() => setNotifying(true)}
          onOpenReels={(postId) => {
            setStartReelId(postId);
            setTab("reels");
          }}
          onOpenMenu={() => {
            setTab("profile");
            setOpenProfileMenu(true);
          }}
          onCreate={() => setComposing(true)}
          unreadCount={unread}
          apiRef={feedApiRef}
        />
      ) : tab === "reels" ? (
        <ReelsPage
          onOpenProfile={openProfile}
          startPostId={startReelId}
          onConsumedStart={() => setStartReelId(null)}
        />
      ) : tab === "messages" ? (
        <MessagesPage
          onOpenChat={openChat}
          onOpenGroup={openGroup}
          onOpenCalls={() => setCallHistory(true)}
          onOpenAI={() => setAiOpen(true)}
        />
      ) : (
        <ProfilePage
          uid={user.uid}
          onOpenChat={openChat}
          onOpenProfile={openProfile}
          autoOpenMenu={openProfileMenu}
          onMenuConsumed={() => setOpenProfileMenu(false)}
        />
      )}

      {composing && <CreatePostModal onClose={() => setComposing(false)} />}

      {tab === "home" && !viewProfile && !searching && !notifying && !callHistory && (
        <AppUpdateBanner />
      )}

            <BottomNav
        active={tab}
        messagesBadge={hasUnreadMessages}
        searching={searching}
        onSearch={() => navigateTab("search")}
        onChange={(next) => navigateTab(next)}
        onCreate={() => setComposing(true)}
      />

    </div>
  );
}

export function FlyApp() {
  useEffect(() => initAppLanguage(), []);
  return (
    <AuthProvider>
      <CallProvider>
        <GroupCallProvider>
          <Shell />
          <InterstitialHost />
          <PremiumThemeHost />
        </GroupCallProvider>
      </CallProvider>
    </AuthProvider>
  );
}
