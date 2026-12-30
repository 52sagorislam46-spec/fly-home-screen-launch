import { LANGUAGES, changeLanguage, languageLabel } from "../../lib/appLanguage";
import { AddMoneyCard } from "./AddMoneyCard";
import { UserBadges } from "./badges";
import { HighlightsBar } from "./Highlights";
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { ArrowLeft, BadgeCheck, Bell, Bug, Check, Download, Eye, Globe, GraduationCap, LayoutGrid, LogOut, Menu, MessageCircle, Moon, Play, Rows3, Settings, Share2, ShoppingBag, SquarePlay, Users, UserSquare, X } from "lucide-react";
import { arrayRemove, arrayUnion, doc, updateDoc } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { Avatar } from "./Avatar";
import { PostCard } from "./PostCard";
import { useAuth } from "./AuthContext";
import { fetchProfile } from "./chat";
import { usePosts } from "./usePosts";
import { Bookmark } from "lucide-react";
import { formatViews } from "./views";
import { productOrderLink } from "./shop";
import { NotificationSettingsModal } from "./NotificationSettingsModal";
import { EditProfileModal } from "./EditProfileModal";
import { EditProfilePage } from "./EditProfilePage";
import { MembersPage } from "./MembersPage";
import { AppUpdateManagerPage } from "./AppUpdateManagerPage";
import { CreatorDashboardPage } from "./CreatorDashboardPage";
import { WalletPage } from "./WalletPage";
import { LiveButton } from "./LivePage";
import { FlyAIPage } from "./FlyAIPage";
import { HelpCenterPage } from "./HelpCenterPage";
import { WithdrawalRequestsPage } from "./WithdrawalRequestsPage";
import { AdminAnalyticsPage } from "./AdminAnalyticsPage";
import { BarChart3 } from "lucide-react";
import { SecurityPrivacyPage } from "./SecurityPrivacyPage";
import { BoostRequestsPage } from "./BoostRequestsPage";
import { MonetizationPanel } from "./MonetizationPanel";
import { BadgeDollarSign } from "lucide-react";
import { Rocket, UserPen } from "lucide-react";
import { ShieldCheck } from "lucide-react";
import { Wallet, Crown, Sprout, Bot, LifeBuoy, Swords } from "lucide-react";
import { isVipOf, VIP_DAYS, vipFeeOf, subscribeVip, INSUFFICIENT_MSG, VIP_MIN_FEE, VIP_MAX_FEE, VIP_FEE_PLANS, hasFeeAccess, buyFeePlan } from "./vip";
import { useDarkMode } from "./theme";
import { isAdmin } from "./admins";
import { useBackClose } from "./useBackClose";
import type { UserProfile } from "./types";
import { canSee, visibilityOf, type PrivateField } from "./fieldPrivacy";

/** Facebook-style premium menu tile with a colorful gradient icon. */
function MenuTile({
  icon: Icon,
  gradient,
  label,
  onClick,
  href,
}: {
  icon: ComponentType<{ size?: number; className?: string }>;
  gradient: string;
  label: string;
  onClick?: () => void;
  href?: string;
}) {
  const cls =
    "rounded-2xl bg-white border border-gray-100 shadow-sm p-3 flex flex-col items-start gap-2.5 text-left hover:bg-gray-50 active:scale-[0.97] transition-all";
  const inner = (
    <>
      <span
        className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${gradient} flex items-center justify-center text-white shadow-md`}
      >
        <Icon size={22} />
      </span>
      <span className="text-[13px] font-semibold text-gray-800 leading-tight">
        {label}
      </span>
    </>
  );
  return href ? (
    <a href={href} className={cls}>
      {inner}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {inner}
    </button>
  );
}

/** Full-width menu card row with a gradient icon chip. */
function MenuRow({
  icon: Icon,
  gradient,
  onClick,
  children,
}: {
  icon: ComponentType<{ size?: number; className?: string }>;
  gradient: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl bg-white border border-gray-100 shadow-sm text-left text-gray-800 hover:bg-gray-50 transition-colors"
    >
      <span
        className={`w-9 h-9 rounded-xl bg-gradient-to-br ${gradient} flex items-center justify-center text-white shadow-sm shrink-0`}
      >
        <Icon size={18} />
      </span>
      {children}
    </button>
  );
}

export function ProfilePage({
  uid,
  onBack,
  onOpenChat,
  onOpenProfile,
  autoOpenMenu,
  onMenuConsumed,
}: {
  uid: string;
  onBack?: () => void;
  onOpenChat: (profile: UserProfile) => void;
  onOpenProfile: (uid: string) => void;
  autoOpenMenu?: boolean;
  onMenuConsumed?: () => void;
}) {
  const { user, profile: myProfile, logOut, refreshProfile } = useAuth();
  const { posts, loadingMore, hasMore, loadMore } = usePosts();
  const [target, setTarget] = useState<UserProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [showNotifySettings, setShowNotifySettings] = useState(false);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [showEditPage, setShowEditPage] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [showCreatorDashboard, setShowCreatorDashboard] = useState(false);
  const [showWallet, setShowWallet] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showSecurityPrivacy, setShowSecurityPrivacy] = useState(false);
useBackClose(showSecurityPrivacy, () => setShowSecurityPrivacy(false));
  const [showWithdrawals, setShowWithdrawals] = useState(false);
    const [showAnalytics, setShowAnalytics] = useState(false);
  const [showBoosts, setShowBoosts] = useState(false);
  const [showMonetization, setShowMonetization] = useState(false);
  const [showAppUpdate, setShowAppUpdate] = useState(false);
  const { dark, toggle: toggleDark } = useDarkMode();
  const [showLanguage, setShowLanguage] = useState(false);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  useBackClose(showNotifySettings, () => setShowNotifySettings(false));
  useBackClose(showEditProfile, () => setShowEditProfile(false));
  useBackClose(showEditPage, () => setShowEditPage(false));
  useBackClose(showMenu, () => setShowMenu(false));
  useBackClose(showMembers, () => setShowMembers(false));
  useBackClose(showCreatorDashboard, () => setShowCreatorDashboard(false));
  useBackClose(showWallet, () => setShowWallet(false));
  useBackClose(showAI, () => setShowAI(false));
  useBackClose(showHelp, () => setShowHelp(false));
  useBackClose(showWithdrawals, () => setShowWithdrawals(false));
    useBackClose(showAnalytics, () => setShowAnalytics(false));
  useBackClose(showBoosts, () => setShowBoosts(false));
  useBackClose(showMonetization, () => setShowMonetization(false));
  useBackClose(showAppUpdate, () => setShowAppUpdate(false));
  useBackClose(showLanguage, () => setShowLanguage(false));
  const [language, setLanguage] = useState<string>(() => {
    try {
      return localStorage.getItem("app_language") || "en";
    } catch {
      return "en";
    }
  });
  const [tab, setTab] = useState<"grid" | "reels" | "tagged" | "list" | "shop" | "saved">("grid");
  const [openPostId, setOpenPostId] = useState<string | null>(null);
  useBackClose(!!openPostId, () => setOpenPostId(null));
  const [people, setPeople] = useState<{ title: string; uids: string[] } | null>(
    null,
  );
  useBackClose(!!people, () => setPeople(null));
  const [peopleList, setPeopleList] = useState<UserProfile[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  useEffect(() => {
    if (autoOpenMenu) {
      setShowMenu(true);
      onMenuConsumed?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenMenu]);

  const shareProfile = async () => {
    if (!target) return;
    const url =
      typeof window === "undefined"
        ? ""
        : `${window.location.origin}/?user=${target.uid}`;
    const data = {
      title: target.displayName,
      text: `@${target.username} on Fly`,
      url,
    };
    try {
      if (navigator.share) {
        await navigator.share(data);
        return;
      }
      await navigator.clipboard?.writeText(url);
    } catch {
      /* ignore */
    }
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 1800);
  };
  const handleReportBug = () => {
    window.location.href =
      "mailto:52sagorislam46@gmail.com?subject=Bug Report - Fly App&body=Please describe the issue here...";
  };

  useEffect(() => {
    if (!people) {
      setPeopleList([]);
      return;
    }
    let alive = true;
    setPeopleLoading(true);
    Promise.all(people.uids.map((id) => fetchProfile(id).catch(() => null)))
      .then((list) => {
        if (!alive) return;
        setPeopleList(list.filter(Boolean) as UserProfile[]);
      })
      .finally(() => {
        if (alive) setPeopleLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [people]);


  const isMe = user?.uid === uid;

  useEffect(() => {
    let alive = true;
    if (isMe && myProfile) {
      setTarget(myProfile);
      return;
    }
    fetchProfile(uid).then((p) => {
      if (alive) setTarget(p);
    });
    return () => {
      alive = false;
    };
  }, [uid, isMe, myProfile]);

  const following = !!user && !!target && target.followers.includes(user.uid);

  // Mutual friends: people I follow who also follow this profile.
  const myFollowing = myProfile?.following ?? [];
  const mutualIds =
    !isMe && target
      ? target.followers.filter(
          (id) => id !== user?.uid && myFollowing.includes(id),
        )
      : [];
  const [mutualProfiles, setMutualProfiles] = useState<UserProfile[]>([]);
  useEffect(() => {
    let alive = true;
    if (mutualIds.length === 0) {
      setMutualProfiles([]);
      return;
    }
    Promise.all(
      mutualIds.slice(0, 3).map((id) => fetchProfile(id).catch(() => null)),
    ).then((list) => {
      if (alive)
        setMutualProfiles(list.filter(Boolean) as UserProfile[]);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, mutualIds.join(",")]);

  const toggleFollow = async () => {
    if (!user || !target || isMe) return;
    setBusy(true);
    try {
      await updateDoc(doc(db, "users", target.uid), {
        followers: following ? arrayRemove(user.uid) : arrayUnion(user.uid),
      });
      await updateDoc(doc(db, "users", user.uid), {
        following: following ? arrayRemove(target.uid) : arrayUnion(target.uid),
      });
      const fresh = await fetchProfile(target.uid);
      setTarget(fresh);
      await refreshProfile();
    } finally {
      setBusy(false);
    }
  };

  const amVip = !!target && isVipOf(myProfile, target.uid);
  const vipFee = vipFeeOf(target);
  const [vipMsg, setVipMsg] = useState("");
  const [feeInput, setFeeInput] = useState("");
  const toggleVip = async () => {
    if (!user || !target || isMe) return;
    setVipMsg("");
    if (amVip) {
      if (!window.confirm("VIP সাবস্ক্রিপশন বাতিল করবেন? (টাকা ফেরত হবে না)")) return;
      setBusy(true);
      try {
        await updateDoc(doc(db, "users", target.uid), { vipSubscribers: arrayRemove(user.uid) });
        await updateDoc(doc(db, "users", user.uid), { [`vipOf.${target.uid}`]: 0 });
        setTarget(await fetchProfile(target.uid));
        await refreshProfile();
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!window.confirm(`${target.displayName}-এর VIP মেম্বারশিপ (${VIP_DAYS} দিন) — ৳${vipFee} আপনার ওয়ালেট থেকে কাটা হবে। নিশ্চিত?`)) return;
    setBusy(true);
    try {
      const r = await subscribeVip(user.uid, target.uid);
      if (r === "insufficient") {
        setVipMsg(INSUFFICIENT_MSG);
        return;
      }
      setTarget(await fetchProfile(target.uid));
      await refreshProfile();
    } catch {
      setVipMsg("সাবস্ক্রাইব করা যায়নি, আবার চেষ্টা করুন।");
    } finally {
      setBusy(false);
    }
  };
  const [planOpen, setPlanOpen] = useState(false);
  useBackClose(!!planOpen, () => setPlanOpen(false));
  const [planMsg, setPlanMsg] = useState("");
  const buyPlan = async (i: number) => {
    if (!user || busy) return;
    const p = VIP_FEE_PLANS[i]; if (!p) return;
    if (!window.confirm(`${p.label} প্ল্যান — ৳${p.price} আপনার ওয়ালেট থেকে কাটা হবে। নিশ্চিত?`)) return;
    setBusy(true); setPlanMsg("");
    try {
      const r = await buyFeePlan(user.uid, i);
      if (r === "insufficient") { setPlanMsg(INSUFFICIENT_MSG); return; }
      setTarget(await fetchProfile(user.uid));
      await refreshProfile();
      setPlanOpen(false);
      setVipMsg("প্ল্যান চালু হয়েছে, এখন ফি Apply করুন।");
    } catch { setPlanMsg("কেনা যায়নি, আবার চেষ্টা করুন।"); } finally { setBusy(false); }
  };
  const saveFee = async () => {
    if (!user || !isMe) return;
    if (!hasFeeAccess(target)) { setPlanMsg(""); setPlanOpen(true); return; }
    const n = Math.round(Number(feeInput));
    if (!Number.isFinite(n) || n < VIP_MIN_FEE || n > VIP_MAX_FEE) {
      setVipMsg(`ফি ৳${VIP_MIN_FEE} থেকে ৳${VIP_MAX_FEE} এর মধ্যে হতে হবে।`);
      return;
    }
    setBusy(true);
    try {
      await updateDoc(doc(db, "users", user.uid), { vipFee: n });
      setTarget(await fetchProfile(user.uid));
      await refreshProfile();
      setFeeInput("");
      setVipMsg("ফি Apply হয়েছে।");
    } finally {
      setBusy(false);
    }
  };

  if (!target) {
    return <p className="text-center text-sm text-gray-400 mt-16">Loading...</p>;
  }

  const userPosts = posts.filter((p) => p.authorId === target.uid);
  const isVideo = (mediaType: string, mediaUrl: string) =>
    !!mediaUrl && (mediaType === "video" || mediaType.startsWith("video"));
  const reelPosts = userPosts.filter((p) => isVideo(p.mediaType, p.mediaUrl));
  const taggedPosts = posts.filter(
    (p) =>
      p.authorId !== target.uid &&
      p.text.toLowerCase().includes(`@${target.username.toLowerCase()}`),
  );
  const shopPosts = userPosts.filter((p) => !!p.product?.title);
  const savedIds = new Set(isMe ? myProfile?.savedPosts ?? [] : []);
  const savedPosts = posts.filter((p) => savedIds.has(p.id));
  const gridPosts =
    tab === "reels" ? reelPosts : tab === "tagged" ? taggedPosts : tab === "saved" ? savedPosts : userPosts;

  if (showMembers) {
    if (!isAdmin(myProfile, user?.email)) {
      setShowMembers(false);
      return null;
    }
    return <MembersPage onBack={() => setShowMembers(false)} />;
  }

  if (showAI && isMe) {
    return (
      <FlyAIPage
        onBack={() => window.history.back()}
        onOpenChat={(p) => {
          setShowAI(false);
          setShowHelp(false);
          onOpenChat(p);
        }}
      />
    );
  }

  if (showHelp && isMe) {
    return (
      <HelpCenterPage
        onBack={() => window.history.back()}
        onOpenAI={() => setShowAI(true)}
      />
    );
  }
  
  if (showSecurityPrivacy && isMe) {
    return (
      <div className="fixed inset-0 z-50 overflow-y-auto bg-white">
        <div className="mx-auto w-full max-w-md">
          <SecurityPrivacyPage onBack={() => setShowSecurityPrivacy(false)} />
        </div>
      </div>
    );
  }

  if (showWallet && isMe) {
    return <WalletPage onBack={() => setShowWallet(false)} />;
  }

  if (showMonetization && isAdmin(myProfile, user?.email)) {
    return <MonetizationPanel onBack={() => setShowMonetization(false)} />;
  }

  if (showBoosts && isAdmin(myProfile, user?.email)) {
    return <BoostRequestsPage onBack={() => setShowBoosts(false)} />;
  }

  if (showWithdrawals && isAdmin(myProfile, user?.email)) {
    return <WithdrawalRequestsPage onBack={() => setShowWithdrawals(false)} />;
  }

    if (showAnalytics && isAdmin(myProfile, user?.email)) {
    return <AdminAnalyticsPage onBack={() => setShowAnalytics(false)} />;
  }

  if (showAppUpdate && isAdmin(myProfile, user?.email)) {
    return <AppUpdateManagerPage onBack={() => setShowAppUpdate(false)} />;
  }

  if (showCreatorDashboard && isMe) {
    return <CreatorDashboardPage
        onBack={() => setShowCreatorDashboard(false)}
        onOpenWallet={() => setShowWallet(true)}
      />;
  }

  return (
    <div className="pb-20">
      <header className="sticky top-0 bg-white/90 backdrop-blur-xl border-b border-gray-100 px-4 h-14 flex items-center gap-3 z-10">
        {onBack && (
          <button onClick={onBack} aria-label="Back" className="text-gray-500">
            <ArrowLeft size={22} />
          </button>
        )}
        <h1 className="text-lg font-bold text-gray-900 truncate">
          {target.displayName}
        </h1>
        {isMe && (
          <button
            onClick={() => setShowMenu(true)}
            className="text-gray-500 hover:text-sky-500"
            aria-label="Menu"
          >
            <Menu size={22} />
          </button>
        )}
      </header>

      {isMe && showMenu && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setShowMenu(false)}
          />
          <div className="relative w-full max-w-md h-full bg-gray-100 shadow-2xl flex flex-col">
            <div className="h-14 px-4 flex items-center justify-between bg-white border-b border-gray-100">
              <h2 className="text-xl font-bold text-gray-900">Menu</h2>
              <button
                onClick={() => setShowMenu(false)}
                aria-label="Close menu"
                className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-gray-500"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              <button
                type="button"
                onClick={() => setShowMenu(false)}
                className="w-full flex items-center gap-3 p-3 rounded-2xl bg-white border border-gray-100 shadow-sm text-left hover:bg-gray-50"
              >
                <Avatar src={myProfile?.photoURL ?? ""} alt={myProfile?.displayName ?? ""} size={48} />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-bold text-gray-900 truncate">
                    {myProfile?.displayName}
                  </span>
                  <span className="block text-xs text-gray-500">View your profile</span>
                </span>
              </button>

              <p className="px-1 pt-1 text-xs font-semibold text-gray-500 uppercase tracking-wide">Shortcuts</p>
              <div className="grid grid-cols-2 gap-2">
                <LiveButton variant="tile" />
                <MenuTile
                  icon={Bot}
                  gradient="from-sky-400 to-blue-600"
                  label="Fly AI"
                  onClick={() => {
                    setShowMenu(false);
                    // Wait for the menu's back-history step to finish, otherwise it closes Fly AI right away.
                    setTimeout(() => setShowAI(true), 350);
                  }}
                />
                <MenuTile
                  icon={Swords}
                  gradient="from-indigo-400 to-violet-600"
                  label="Fly Arena"
                  href="/study"
                />
                <MenuTile
                  icon={Sprout}
                  gradient="from-green-400 to-emerald-600"
                  label="Fly Agro"
                  href="/agro"
                />
                <MenuTile
                  icon={BadgeCheck}
                  gradient="from-violet-500 to-purple-600"
                  label="Creator Dashboard"
                  onClick={() => {
                    setShowMenu(false);
                    setShowCreatorDashboard(true);
                  }}
                />
                <MenuTile
                  icon={Wallet}
                  gradient="from-amber-400 to-orange-500"
                  label="My Wallet"
                  onClick={() => {
                    setShowMenu(false);
                    setShowWallet(true);
                  }}
                />
              </div>

              <div className="space-y-2">
                <p className="px-1 pt-2 text-xs font-semibold text-gray-500 uppercase tracking-wide">Settings & preferences</p>
                <MenuRow
                  icon={UserPen}
                  gradient="from-slate-400 to-gray-600"
                  onClick={() => {
                    setShowMenu(false);
                    setShowEditPage(true);
                  }}
                >
                  <span className="text-sm font-medium flex-1">Edit profile</span>
                </MenuRow>
                <MenuRow
  icon={ShieldCheck}
  gradient="from-emerald-500 to-teal-700"
  onClick={() => {
    setShowMenu(false);
    setShowSecurityPrivacy(true);
  }}
>
  <span className="text-sm font-medium flex-1">Settings & Privacy</span>
</MenuRow>
                <MenuRow
                  icon={Bell}
                  gradient="from-pink-400 to-rose-600"
                  onClick={() => {
                    setShowMenu(false);
                    setShowNotifySettings(true);
                  }}
                >
                  <span className="text-sm font-medium flex-1">Notifications</span>
                </MenuRow>
                <MenuRow
                  icon={Globe}
                  gradient="from-teal-400 to-cyan-600"
                  onClick={() => setShowLanguage((v) => !v)}
                >
                  <span className="text-sm font-medium flex-1">Language</span>
                  <span className="text-xs text-gray-400">
                    {languageLabel(language)}
                  </span>
                </MenuRow>
                {showLanguage && (
                  <div
                    className="rounded-2xl bg-white border border-gray-100 shadow-sm overflow-y-auto max-h-72 notranslate"
                    translate="no"
                  >
                    {LANGUAGES.map((l) => (
                      <button
                        key={l.code}
                        onClick={() => {
                          setLanguage(l.code);
                          setShowLanguage(false);
                          changeLanguage(l.code);
                        }}
                        className={`w-full flex items-center justify-between px-4 py-2.5 text-sm hover:bg-gray-50 ${
                          language === l.code
                            ? "text-sky-600 font-semibold"
                            : "text-gray-700"
                        }`}
                      >
                        <span>{l.label}</span>
                        {language === l.code && <Check size={16} />}
                      </button>
                    ))}
                  </div>
                )}
                <MenuRow
                  icon={Moon}
                  gradient="from-blue-500 to-indigo-700"
                  onClick={toggleDark}
                >
                  <span className="text-sm font-medium flex-1">Dark theme</span>
                  <span
                    className={`w-10 h-6 rounded-full flex items-center px-0.5 transition-colors ${
                      dark ? "bg-sky-500" : "bg-gray-200"
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        dark ? "translate-x-4" : ""
                      }`}
                    />
                  </span>
                </MenuRow>
                <p className="px-1 pt-2 text-xs font-semibold text-gray-500 uppercase tracking-wide">Help & support</p>
                <MenuRow
                  icon={LifeBuoy}
                  gradient="from-cyan-400 to-sky-600"
                  onClick={() => {
                    setShowMenu(false);
                    setShowHelp(true);
                  }}
                >
                  <span className="text-sm font-medium flex-1">Help Center</span>
                </MenuRow>
                {/* Report a Bug বাটন */}
<MenuRow
  icon={Bug}
  gradient="from-rose-500 to-red-600"
  onClick={() => {
    setShowMenu(false);
    handleReportBug();
  }}
>
  <span className="text-sm font-medium flex-1 text-rose-600">
    Report a Bug
  </span>
</MenuRow>


                {isAdmin(myProfile, user?.email) && (
                  <>
                    <p className="px-1 pt-2 text-xs font-semibold text-gray-500 uppercase tracking-wide">Admin tools</p>
                    <MenuRow
                      icon={Wallet}
                      gradient="from-amber-400 to-orange-500"
                      onClick={() => {
                        setShowMenu(false);
                        setShowWithdrawals(true);
                      }}
                    >
                      <span className="text-sm font-medium flex-1">Withdrawal Requests</span>
                    </MenuRow>
                                        <MenuRow
                      icon={BarChart3}
                      gradient="from-sky-400 to-blue-600"
                      onClick={() => {
                        setShowMenu(false);
                        setShowAnalytics(true);
                      }}
                    >
                      <span className="text-sm font-medium flex-1">Analytics Dashboard</span>
                    </MenuRow>
                    <MenuRow
                      icon={Rocket}
                      gradient="from-orange-400 to-red-500"
                      onClick={() => {
                        setShowMenu(false);
                        setShowBoosts(true);
                      }}
                    >
                      <span className="text-sm font-medium flex-1">Boost Requests</span>
                    </MenuRow>
                    <MenuRow
                      icon={BadgeDollarSign}
                      gradient="from-emerald-400 to-green-600"
                      onClick={() => {
                        setShowMenu(false);
                        setShowMonetization(true);
                      }}
                    >
                      <span className="text-sm font-medium flex-1">Monetization Control</span>
                    </MenuRow>
                    <MenuRow
                      icon={Download}
                      gradient="from-fuchsia-400 to-purple-600"
                      onClick={() => {
                        setShowMenu(false);
                        setShowAppUpdate(true);
                      }}
                    >
                      <span className="text-sm font-medium flex-1">App Update Manager</span>
                    </MenuRow>
                    <MenuRow
                      icon={Users}
                      gradient="from-blue-400 to-indigo-600"
                      onClick={() => {
                        setShowMenu(false);
                        setShowMembers(true);
                      }}
                    >
                      <span className="text-sm font-medium flex-1">Members</span>
                    </MenuRow>
                  </>
                )}
                <button
                  onClick={() => {
                    setShowMenu(false);
                    logOut();
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl bg-white border border-gray-100 shadow-sm text-left text-rose-600 hover:bg-rose-50 transition-colors"
                >
                  <LogOut size={18} />
                  <span className="text-sm font-medium">Log out</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <section className="px-5 pt-6 pb-5 bg-gradient-to-b from-sky-50 to-white">
        <div className="flex items-center gap-4">
          <Avatar
            src={target.photoURL}
            alt={target.displayName}
            size={76}
            className="ring-4 ring-white"
          />
          <div className="flex-1 flex items-center justify-around text-center">
            <button
              type="button"
              onClick={() => {
                setTab("grid");
                document
                  .getElementById("profile-posts")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className="px-2 py-1 rounded-xl active:bg-gray-100 transition-colors"
            >
              <p className="text-lg font-bold text-gray-900">{userPosts.length}</p>
              <p className="text-xs text-gray-400">Posts</p>
            </button>
            <button
              type="button"
              onClick={() => setPeople({ title: "Followers", uids: target.followers })}
              className="px-2 py-1 rounded-xl active:bg-gray-100 transition-colors"
            >
              <p className="text-lg font-bold text-gray-900">
                {target.followers.length}
              </p>
              <p className="text-xs text-gray-400">Followers</p>
            </button>
            <button
              type="button"
              onClick={() => setPeople({ title: "Following", uids: target.following })}
              className="px-2 py-1 rounded-xl active:bg-gray-100 transition-colors"
            >
              <p className="text-lg font-bold text-gray-900">
                {target.following.length}
              </p>
              <p className="text-xs text-gray-400">Following</p>
            </button>
          </div>

        </div>
        <h2 className="mt-4 text-base font-bold text-gray-900">
          {target.displayName}
        </h2>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="text-sm text-gray-400">@{target.username}</p>
          <UserBadges uid={target.uid} label />
        </div>
        {(target as { monetizationStatus?: string }).monetizationStatus === "approved" && (
          <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700">
            ✓ Monetized Creator
          </p>
        )}
        {target.bio && (
          <p className="text-sm text-gray-700 mt-2 whitespace-pre-wrap">
            {target.bio}
          </p>
        )}
        <ProfileDetails target={target} viewerUid={user?.uid} admin={isAdmin(myProfile, user?.email)} />
        <HighlightsBar uid={target.uid} isMe={!!isMe} />

        {isMe ? (
          <div className="mt-3 space-y-2">
            {(target as { vipSubscribers?: string[] }).vipSubscribers?.length ? (
              <p className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-100 px-3 py-1 text-xs font-semibold text-amber-700">
                <Crown size={13} /> {(target as { vipSubscribers?: string[] }).vipSubscribers!.length} VIP subscribers
              </p>
            ) : null}
            <div className="flex items-center gap-2 rounded-2xl border border-amber-100 bg-amber-50/60 px-3 py-2">
              <Crown size={15} className="text-amber-600 shrink-0" />
              <span className="text-xs text-gray-700 shrink-0">VIP ফি: <b>৳{vipFee}</b>/মাস</span>
              <input
                value={feeInput}
                onChange={(e) => setFeeInput(e.target.value.replace(/[^\d]/g, "").slice(0, 4))}
                inputMode="numeric"
                placeholder={`${VIP_MIN_FEE}-${VIP_MAX_FEE}`}
                className="min-w-0 flex-1 h-8 px-2 rounded-lg border border-amber-200 bg-white text-xs outline-none"
              />
              <button
                type="button"
                onClick={() => void saveFee()}
                disabled={busy || !feeInput}
                className="h-8 px-3 rounded-lg bg-amber-500 text-white text-xs font-semibold disabled:opacity-50"
              >
                {hasFeeAccess(target) ? "Apply" : "Apply Plan"}
              </button>
            </div>
            {vipMsg && <p className="text-xs text-amber-700">{vipMsg}</p>}
            {planOpen && (
              <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50" onClick={() => setPlanOpen(false)}>
                <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-5 space-y-3 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                  <h3 className="font-bold text-gray-900 flex items-center gap-2"><Crown size={18} className="text-amber-500" /> VIP ফি সেট করার প্ল্যান</h3>
                  <p className="text-xs text-gray-500">নিজের VIP ফি (৳{VIP_MIN_FEE}-৳{VIP_MAX_FEE}) সেট করতে একটি প্ল্যান অ্যাপ্লাই করুন। টাকা ওয়ালেট থেকে কাটা হবে।</p>
                  {VIP_FEE_PLANS.map((p, i) => (
                    <button key={p.price} type="button" disabled={busy} onClick={() => void buyPlan(i)}
                      className="w-full flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 disabled:opacity-50">
                      <span className="font-semibold text-gray-900">{p.label}</span>
                      <span className="font-bold text-amber-600">৳{p.price}</span>
                    </button>
                  ))}
                  {planMsg && <p className="text-xs font-semibold text-red-500">{planMsg}</p>}
                  <AddMoneyCard />
                  <button type="button" onClick={() => setPlanOpen(false)} className="w-full h-10 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700">বন্ধ করুন</button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => void toggleVip()}
              disabled={busy}
              className={`mt-3 w-full h-11 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-60 ${
                amVip
                  ? "bg-amber-50 border border-amber-200 text-amber-700"
                  : "bg-gradient-to-r from-amber-400 to-yellow-500 text-white shadow-md shadow-amber-200"
              }`}
            >
              <Crown size={17} />
              {amVip ? "VIP member · Cancel subscription" : `Subscribe · VIP ৳${vipFee}/মাস (${VIP_DAYS} days)`}
            </button>
            {vipMsg && <p className="mt-2 text-xs font-semibold text-red-600">{vipMsg}</p>}
          </>
        )}


        {!isMe && mutualIds.length > 0 && (
          <button
            type="button"
            onClick={() =>
              setPeople({ title: "Mutual friends", uids: mutualIds })
            }
            className="mt-3 w-full flex items-center gap-2.5 rounded-2xl bg-white border border-gray-100 px-3 py-2.5 text-left active:bg-gray-50 transition-colors"
          >
            <span className="flex -space-x-2.5 shrink-0">
              {mutualProfiles.slice(0, 3).map((m) => (
                <Avatar
                  key={m.uid}
                  src={m.photoURL}
                  alt={m.displayName}
                  size={26}
                  className="ring-2 ring-white"
                />
              ))}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-gray-900">
                {mutualIds.length} mutual friend{mutualIds.length > 1 ? "s" : ""}
              </span>
              {mutualProfiles.length > 0 && (
                <span className="block text-xs text-gray-400 truncate">
                  {mutualProfiles.map((m) => m.displayName).join(", ")}
                  {mutualIds.length > mutualProfiles.length ? "…" : ""}
                </span>
              )}
            </span>
          </button>
        )}


        {isMe && (
          <div className="flex items-center gap-2 mt-4">
                        <button
              onClick={() => setShowEditPage(true)}
              className="flex-1 h-11 rounded-2xl font-semibold text-sm bg-white border border-sky-200 text-sky-600 active:scale-[0.98] transition-all"
            >
              Edit profile
            </button>
            <button
              onClick={() => void shareProfile()}
              className="flex-1 h-11 rounded-2xl font-semibold text-sm bg-white border border-sky-200 text-sky-600 flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
            >
              {shareCopied ? <Check size={17} /> : <Share2 size={17} />}
              {shareCopied ? "Link copied" : "Share profile"}
            </button>
          </div>
        )}

        {!isMe && (
          <div className="flex items-center gap-2 mt-4">
            <button
              onClick={toggleFollow}
              disabled={busy}
              className={`flex-1 h-11 rounded-2xl font-semibold text-sm transition-all active:scale-[0.98] disabled:opacity-60 ${
                following
                  ? "bg-gray-100 text-gray-700"
                  : "bg-gradient-to-r from-sky-500 to-cyan-500 text-white shadow-md shadow-sky-200"
              }`}
            >
              {following ? "Following" : "Follow"}
            </button>
            <button
              onClick={() => onOpenChat(target)}
              className="flex-1 h-11 rounded-2xl font-semibold text-sm bg-white border border-sky-200 text-sky-600 flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
            >
              <MessageCircle size={17} />
              Message
            </button>
          </div>
        )}
      </section>

      <div id="profile-posts" className="border-t border-gray-100 flex">
        {([
          { key: "grid", label: "Grid view", Icon: LayoutGrid },
          { key: "reels", label: "Reels", Icon: SquarePlay },
          { key: "tagged", label: "Tagged", Icon: UserSquare },
          { key: "list", label: "List view", Icon: Rows3 },
          { key: "shop", label: "Shop", Icon: ShoppingBag },
          ...(isMe ? ([{ key: "saved", label: "Saved", Icon: Bookmark }] as const) : []),
        ] as const).map(({ key, label, Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            aria-label={label}
            className={`flex-1 h-11 flex items-center justify-center border-b-2 transition-colors ${
              tab === key
                ? "border-gray-900 text-gray-900"
                : "border-transparent text-gray-400"
            }`}
          >
            <Icon size={20} />
          </button>
        ))}
      </div>

      <div>
        {tab === "shop" ? (
          shopPosts.length === 0 ? (
            <p className="text-center text-sm text-gray-400 py-10">শপে এখনো কোনো প্রোডাক্ট নেই।</p>
          ) : (
            <div className="grid grid-cols-2 gap-2 p-2">
              {shopPosts.map((p) => {
                const pr = p.product!;
                return (
                  <div key={p.id} className="rounded-2xl border border-gray-100 overflow-hidden bg-white">
                    <button type="button" onClick={() => setOpenPostId(p.id)} className="block w-full aspect-square bg-gray-100">
                      {(pr.imageUrl || (p.mediaType !== "video" && p.mediaUrl)) ? (
                        <img src={pr.imageUrl || p.mediaUrl} alt={pr.title} loading="lazy" className="w-full h-full object-cover" />
                      ) : (
                        <span className="w-full h-full flex items-center justify-center text-gray-300"><ShoppingBag size={32} /></span>
                      )}
                    </button>
                    <div className="p-2">
                      <p className="text-sm font-semibold text-gray-900 truncate">{pr.title}</p>
                      <p className="text-sm font-bold text-emerald-600">৳{pr.price}</p>
                      <a href={productOrderLink(pr) || undefined} target="_blank" rel="noopener noreferrer" className="mt-1.5 h-8 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-bold flex items-center justify-center gap-1">
                        <ShoppingBag size={13} /> Order Now
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : tab === "list" ? (
          userPosts.length === 0 ? (
            <p className="text-center text-sm text-gray-400 py-10">No posts yet.</p>
          ) : (
            userPosts.map((p) => (
              <PostCard key={p.id} post={p} onOpenProfile={onOpenProfile} />
            ))
          )
        ) : gridPosts.length === 0 ? (
          <p className="text-center text-sm text-gray-400 py-10">
            {tab === "reels"
              ? "No reels yet."
              : tab === "saved"
                ? "এখনো কিছু সেভ করা নেই।"
              : tab === "tagged"
                ? "No tagged posts yet."
                : "No posts yet."}
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-[2px]">
            {gridPosts.map((p) => (
              <button
                key={p.id}
                onClick={() => setOpenPostId(p.id)}
                className="relative aspect-square bg-gray-100 overflow-hidden"
              >
                {isVideo(p.mediaType, p.mediaUrl) ? (
                  <>
                    <video
                      src={p.mediaUrl}
                      className="w-full h-full object-cover"
                      muted
                      playsInline
                      preload="metadata"
                    />
                    <Play
                      size={18}
                      className="absolute top-1.5 right-1.5 text-white drop-shadow"
                      fill="currentColor"
                    />
                    <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 text-[11px] font-semibold text-white drop-shadow">
                      <Eye size={13} />
                      {formatViews(p.views ?? 0)}
                    </span>
                  </>
                ) : p.mediaUrl ? (
                  <img
                    src={p.mediaUrl}
                    alt={p.text || "Post"}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="absolute inset-0 p-2 text-[11px] text-gray-600 text-left overflow-hidden">
                    {p.text}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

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

      {openPostId && (
        <div className="fixed inset-0 z-50 bg-black/60 overflow-y-auto">
          <div className="mx-auto w-full max-w-md min-h-full bg-white">
            <div className="sticky top-0 bg-white/90 backdrop-blur-xl border-b border-gray-100 h-14 px-4 flex items-center gap-3">
              <button
                onClick={() => setOpenPostId(null)}
                aria-label="Close post"
                className="text-gray-500"
              >
                <ArrowLeft size={22} />
              </button>
              <h2 className="text-base font-bold text-gray-900">Post</h2>
            </div>
            {posts
              .filter((p) => p.id === openPostId)
              .map((p) => (
                <PostCard key={p.id} post={p} onOpenProfile={onOpenProfile} />
              ))}
          </div>
        </div>
      )}


      {people && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center sm:justify-center"
          onClick={() => setPeople(null)}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl max-h-[75vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 bg-white border-b border-gray-100 px-5 py-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900">
                {people.title}
              </h3>
              <button
                onClick={() => setPeople(null)}
                className="text-sm text-sky-600 font-semibold"
              >
                Close
              </button>
            </div>
            {peopleLoading ? (
              <p className="text-center text-sm text-gray-400 py-10">Loading…</p>
            ) : peopleList.length === 0 ? (
              <p className="text-center text-sm text-gray-400 py-10">
                No {people.title.toLowerCase()} yet.
              </p>
            ) : (
              <ul className="p-2">
                {peopleList.map((p) => (
                  <li key={p.uid}>
                    <button
                      onClick={() => {
                        setPeople(null);
                        onOpenProfile(p.uid);
                      }}
                      className="w-full flex items-center gap-3 px-3 py-3 rounded-2xl text-left active:bg-gray-100"
                    >
                      <Avatar src={p.photoURL} alt={p.displayName} size={44} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-gray-900">
                          {p.displayName}
                        </span>
                        <span className="block truncate text-xs text-gray-400">
                          @{p.username}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {showNotifySettings && (

        <NotificationSettingsModal
          onClose={() => setShowNotifySettings(false)}
        />
      )}
      {showEditProfile && (
        <EditProfileModal onClose={() => setShowEditProfile(false)} />
      )}
      {showEditPage && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-white">
          <div className="mx-auto w-full max-w-md">
            <EditProfilePage onBack={() => setShowEditPage(false)} />
          </div>
        </div>
      )}
    </div>
  );
}

function ProfileDetails({ target, viewerUid, admin }: { target: UserProfile; viewerUid?: string | undefined; admin: boolean }) {
  const rows: { f: PrivateField; label: string; value: string }[] = [
    { f: "birthDate", label: "🎂 Date of birth", value: target.birthDate ?? "" },
    { f: "gender", label: "👤 Gender", value: target.gender ?? "" },
    { f: "country", label: "🌍 Country", value: target.country ?? "" },
    { f: "phone", label: "📱 Phone", value: target.phone ?? "" },
    { f: "email", label: "✉️ Email", value: target.email ?? "" },
  ];

  const isOwner = viewerUid === target.uid;
  const shown = rows.filter((r) => r.value && canSee(target, r.f, viewerUid, admin));
  if (!shown.length) return null;
  return (
    <div className="mt-2 space-y-1 text-sm text-gray-600">
      {shown.map((r) => (
        <p key={r.f} className="flex items-center gap-2">
          <span>{r.label}:</span>
          <span className="font-medium text-gray-800">{r.value}</span>
          {isOwner && visibilityOf(target, r.f) === "private" && (
            <span className="text-[10px] text-gray-400">(Only me)</span>
          )}
        </p>
      ))}
    </div>
  );
}
