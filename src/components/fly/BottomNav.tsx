import { Home, MessageCircle, Clapperboard, User, Plus, Search } from "lucide-react";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";

const LEFT_TABS = [
  { id: "home", label: "Home", icon: Home },
  { id: "reels", label: "Reels", icon: Clapperboard },
] as const;

const RIGHT_TABS = [
  { id: "messages", label: "Messages", icon: MessageCircle },
  { id: "profile", label: "Profile", icon: User },
] as const;

const TABS = [...LEFT_TABS, ...RIGHT_TABS];

export type TabId = (typeof TABS)[number]["id"];

function NavButton({
  label,
  icon: Icon,
  isActive,
  onClick,
  badge,
}: {
  label: string;
  icon: typeof Home;
  isActive: boolean;
  onClick: () => void;
  badge?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1 h-full transition-transform active:scale-90"
    >
      <span className="relative">
        <Icon
          size={24}
          strokeWidth={isActive ? 2.5 : 2}
          className={
            isActive
              ? "text-sky-500 transition-colors"
              : "text-gray-400 transition-colors"
          }
        />
        {badge && (
          <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-red-500 ring-2 ring-white" />
        )}
      </span>
      <span
        className={`text-[10px] font-medium transition-colors ${isActive ? "text-sky-500" : "text-gray-400"}`}
      >
        {label}
      </span>
    </button>
  );
}

export function BottomNav({
  active,
  onChange,
  onCreate,
  onSearch,
  searching,
  messagesBadge,
}: {
  active: TabId;
  onChange: (tab: TabId) => void;
  onCreate: () => void;
  onSearch: () => void;
  searching: boolean;
  messagesBadge?: boolean;
}) {
  const [portalReady, setPortalReady] = useState(false);
  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => setPortalReady(true), []);

  useEffect(() => {
    if (!portalReady) return;
    const updateViewportBottom = () => {
      const viewport = window.visualViewport;
      const bottomGap = viewport
        ? Math.max(0, window.innerHeight - viewport.offsetTop - viewport.height)
        : 0;
      navRef.current?.style.setProperty("--fly-nav-viewport-bottom", `${bottomGap}px`);
    };
    updateViewportBottom();
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", updateViewportBottom);
    viewport?.addEventListener("scroll", updateViewportBottom);
    window.addEventListener("resize", updateViewportBottom);
    return () => {
      viewport?.removeEventListener("resize", updateViewportBottom);
      viewport?.removeEventListener("scroll", updateViewportBottom);
      window.removeEventListener("resize", updateViewportBottom);
    };
  }, [portalReady]);

  if (!portalReady) return null;

  return createPortal(
    <nav ref={navRef} className="fixed bottom-[var(--fly-nav-viewport-bottom)] left-1/2 -translate-x-1/2 w-full max-w-md bg-white border-t border-gray-100 pb-[env(safe-area-inset-bottom)] z-40">
      <div className="flex items-center justify-around h-16 px-1">
        {LEFT_TABS.map((t) => (
          <NavButton
            key={t.id}
            label={t.label}
            icon={t.icon}
            isActive={active === t.id}
            onClick={() => onChange(t.id)}
          />
        ))}
        <button
          type="button"
          onClick={onCreate}
          aria-label="New post"
          className="flex min-w-0 flex-1 items-center justify-center h-full"
        >
          <span className="w-11 h-11 rounded-full bg-gradient-to-br from-sky-500 to-cyan-500 text-white shadow-lg shadow-sky-300 flex items-center justify-center transition-transform active:scale-90">
            <Plus size={26} />
          </span>
        </button>
        <NavButton
          label="Search"
          icon={Search}
          isActive={searching}
          onClick={onSearch}
        />
        {RIGHT_TABS.map((t) => (
          <NavButton
            key={t.id}
            label={t.label}
            icon={t.icon}
            isActive={active === t.id}
            onClick={() => onChange(t.id)}
            badge={t.id === "messages" && !!messagesBadge}
          />
        ))}
      </div>
    </nav>,
    document.body,
  );
}
