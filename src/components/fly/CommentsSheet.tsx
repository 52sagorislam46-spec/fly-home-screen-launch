import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ImagePlus, Send, X } from "lucide-react";
import { useBackClose } from "@/hooks/useBackClose";
import { useAuth } from "./AuthContext";
import { Avatar } from "./Avatar";

const QUICK_EMOJIS = ["❤️", "🙌", "🔥", "👏", "😢", "😍", "😮", "😂"];

export function CommentsSheet({
  count,
  commentText,
  setCommentText,
  commentImg,
  setCommentImg,
  busy,
  onAddComment,
  onClose,
  children,
}: {
  count: number;
  commentText: string;
  setCommentText: (v: string) => void;
  commentImg: File | null;
  setCommentImg: (f: File | null) => void;
  busy: boolean;
  onAddComment: () => void | Promise<void>;
  onClose: () => void;
  children: ReactNode;
}) {
  useBackClose(onClose);
  const { user, profile } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragY, setDragY] = useState(0);
  const startYRef = useRef<number | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!commentImg) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(commentImg);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [commentImg]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const addEmoji = (emoji: string) => {
    setCommentText(commentText + emoji);
    inputRef.current?.focus();
  };

  const onDragStart = (clientY: number) => {
    startYRef.current = clientY;
  };

  const onDragMove = (clientY: number) => {
    if (startYRef.current === null) return;
    const diff = clientY - startYRef.current;
    if (diff > 0) setDragY(diff);
  };

  const onDragEnd = () => {
    if (dragY > 90) {
      onClose();
    }
    startYRef.current = null;
    setDragY(0);
  };

  const content = (
    <div
      className="fixed inset-0 z-[120] flex flex-col justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Comments"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close comments"
        className="flex-1 bg-black/50 backdrop-blur-[1px]"
      />
      <div
        className="relative bg-white rounded-t-3xl h-[75dvh] max-h-[82dvh] flex flex-col shadow-2xl transition-transform duration-150"
        style={{ transform: dragY > 0 ? `translateY(${dragY}px)` : undefined }}
      >
        {/* Drag handle & header */}
        <div
          className="pt-2.5 pb-2.5 border-b border-gray-100 select-none touch-none"
          onTouchStart={(e) => {
            const touch = e.touches.item(0);
            if (touch) onDragStart(touch.clientY);
          }}
          onTouchMove={(e) => {
            const touch = e.touches.item(0);
            if (touch) onDragMove(touch.clientY);
          }}
          onTouchEnd={onDragEnd}
          onMouseDown={(e) => onDragStart(e.clientY)}
          onMouseMove={(e) => onDragMove(e.clientY)}
          onMouseUp={onDragEnd}
          onMouseLeave={onDragEnd}
        >
          <div className="h-1 w-10 bg-gray-300 rounded-full mx-auto mb-2.5" />
          <div className="flex items-center justify-center relative px-4">
            <h3 className="text-[15px] font-bold text-gray-900">
              Comments{count > 0 ? ` (${count})` : ""}
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="absolute right-3 p-1.5 rounded-full text-gray-500 hover:bg-gray-100"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable comments list */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-3 space-y-3">
          {count === 0 ? (
            <p className="text-center text-sm text-gray-400 py-10">
              No comments yet.
            </p>
          ) : (
            children
          )}
        </div>

        {/* Quick emoji bar */}
        <div className="flex items-center justify-between px-4 py-2 border-t border-gray-100 bg-white">
          {QUICK_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => addEmoji(emoji)}
              className="text-xl leading-none active:scale-125 transition-transform"
              aria-label={`Insert ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>

        {/* Attached image preview */}
        {previewUrl && (
          <div className="flex items-center gap-2 px-4 pb-2 text-xs text-gray-500 bg-white">
            <img
              src={previewUrl}
              alt=""
              className="w-12 h-12 rounded-lg object-cover border border-gray-200"
            />
            <button
              type="button"
              onClick={() => setCommentImg(null)}
              className="text-rose-500 font-semibold"
            >
              Remove
            </button>
          </div>
        )}

        {/* Fixed bottom input bar */}
        <div className="flex items-center gap-2 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-white border-t border-gray-100">
          {user && (
            <div className="shrink-0">
              <Avatar
                uid={user.uid}
                {...(profile?.photoURL ? { src: profile.photoURL } : {})}
                alt={profile?.displayName ?? "You"}
                size={34}
              />
            </div>
          )}
          <div className="flex-1 min-w-0 flex items-center gap-1.5 h-10 pl-3.5 pr-1.5 rounded-full bg-gray-100 border border-gray-200 focus-within:border-sky-400">
            <input
              ref={inputRef}
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void onAddComment();
                }
              }}
              placeholder="Add a comment..."
              className="flex-1 min-w-0 bg-transparent text-sm text-gray-900 placeholder:text-gray-500 outline-none"
            />
            <label
              className="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-gray-500 hover:text-sky-500 cursor-pointer"
              aria-label="Add photo"
            >
              <ImagePlus size={18} />
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setCommentImg(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>
          <button
            type="button"
            onClick={() => void onAddComment()}
            disabled={busy || (!commentText.trim() && !commentImg)}
            aria-label="Send comment"
            className="shrink-0 w-9 h-9 rounded-full bg-sky-500 text-white flex items-center justify-center disabled:opacity-40 active:scale-95 transition"
          >
            <Send size={16} />
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document === "undefined") return null;
  return createPortal(content, document.body);
}
