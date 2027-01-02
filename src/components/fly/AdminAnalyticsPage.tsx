import { useEffect, useState } from "react";
import { ArrowLeft, Loader2, Users, FileText, Wallet, UserPlus } from "lucide-react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../../lib/firebase";

type DayBar = { label: string; users: number; posts: number };

/** Admin analytics summary for users, posts, withdrawals, and last 7 days trend. */
export function AdminAnalyticsPage({ onBack }: { onBack: () => void }) {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    totalUsers: 0,
    newUsersToday: 0,
    totalPosts: 0,
    pendingWithdrawals: 0,
  });
  const [days, setDays] = useState<DayBar[]>([]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [uSnap, pSnap, wSnap] = await Promise.all([
          getDocs(collection(db, "users")),
          getDocs(collection(db, "posts")),
          getDocs(collection(db, "withdrawals")),
        ]);
        const now = new Date();
        const startOfDay = (d: Date) =>
          new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        const todayStart = startOfDay(now);

        const toMs = (val: unknown): number => {
          if (typeof val === "number") return val;
          if (val && typeof val === "object" && "toMillis" in val) {
            return Number((val as { toMillis: () => number }).toMillis());
          }
          return 0;
        };

        const dayList: DayBar[] = [];
        const dayStarts: number[] = [];
        for (let i = 6; i >= 0; i--) {
          const d = new Date(todayStart - i * 86400000);
          dayStarts.push(d.getTime());
          dayList.push({
            label: d.toLocaleDateString("en-US", { weekday: "short" }),
            users: 0,
            posts: 0,
          });
        }

        let newUsersToday = 0;
        uSnap.forEach((docSnap) => {
          const ms = toMs(docSnap.data()["createdAt"]);
          if (ms >= todayStart) newUsersToday += 1;
          for (let i = 0; i < dayStarts.length; i++) {
            const start = dayStarts[i] ?? 0;
            if (ms >= start && ms < start + 86400000 && dayList[i]) {
              dayList[i]!.users += 1;
            }
          }
        });

        pSnap.forEach((docSnap) => {
          const ms = toMs(docSnap.data()["createdAt"]);
          for (let i = 0; i < dayStarts.length; i++) {
            const start = dayStarts[i] ?? 0;
            if (ms >= start && ms < start + 86400000 && dayList[i]) {
              dayList[i]!.posts += 1;
            }
          }
        });

        let pendingWithdrawals = 0;
        wSnap.forEach((docSnap) => {
          const status = String(docSnap.data()["status"] ?? "pending").toLowerCase();
          if (status === "pending") pendingWithdrawals += 1;
        });

        if (!active) return;
        setStats({
          totalUsers: uSnap.size,
          newUsersToday,
          totalPosts: pSnap.size,
          pendingWithdrawals,
        });
        setDays(dayList);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const maxCount = Math.max(1, ...days.map((d) => Math.max(d.users, d.posts)));

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 pb-20">
      <div className="sticky top-0 z-20 flex items-center gap-3 px-4 py-3 bg-white border-b border-gray-200">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-gray-100"
        >
          <ArrowLeft size={20} />
        </button>
        <h1 className="text-base font-bold">Analytics Dashboard</h1>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-sky-500" size={28} />
        </div>
      ) : (
        <div className="p-4 space-y-4 max-w-xl mx-auto">
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-white rounded-2xl p-4 border border-gray-100">
              <Users size={18} className="text-sky-500 mb-1" />
              <p className="text-2xl font-bold">{stats.totalUsers}</p>
              <p className="text-xs text-gray-500">Total Users</p>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-gray-100">
              <UserPlus size={18} className="text-emerald-500 mb-1" />
              <p className="text-2xl font-bold">{stats.newUsersToday}</p>
              <p className="text-xs text-gray-500">New Users Today</p>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-gray-100">
              <FileText size={18} className="text-violet-500 mb-1" />
              <p className="text-2xl font-bold">{stats.totalPosts}</p>
              <p className="text-xs text-gray-500">Total Posts</p>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-gray-100">
              <Wallet size={18} className="text-amber-500 mb-1" />
              <p className="text-2xl font-bold">{stats.pendingWithdrawals}</p>
              <p className="text-xs text-gray-500">Pending Withdrawals</p>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-gray-100">
            <h2 className="text-sm font-bold mb-3">Last 7 Days Activity</h2>
            <div className="flex items-end gap-2 h-36">
              {days.map((d) => (
                <div key={d.label} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                  <div className="w-full flex items-end justify-center gap-1 flex-1">
                    <div
                      title={`Users: ${d.users}`}
                      className="w-2.5 rounded-t bg-sky-500"
                      style={{ height: `${Math.max(4, Math.round((d.users / maxCount) * 100))}%` }}
                    />
                    <div
                      title={`Posts: ${d.posts}`}
                      className="w-2.5 rounded-t bg-emerald-500"
                      style={{ height: `${Math.max(4, Math.round((d.posts / maxCount) * 100))}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-gray-500">{d.label}</span>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-4 mt-3 text-xs text-gray-600">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-sky-500 inline-block" /> Users
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" /> Posts
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
