declare global {
  interface Window {
    FlyAndroidBridge?: {
      getFcmToken?: () => string;
      downloadFile?: (url: string, fileName: string, mimeType: string) => void;
    };
  }
}

function getMimeType(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "mp4") return "video/mp4";
  if (ext === "mp3") return "audio/mpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  return "image/jpeg";
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/** Save any image/audio/video (data URL, blob URL or remote URL) to the phone. */
async function toBlob(src: string): Promise<Blob> {
  if (src.startsWith("data:") || src.startsWith("blob:")) return (await fetch(src)).blob();
  try {
    const r = await fetch(src, { mode: "cors" });
    if (r.ok) return await r.blob();
  } catch { /* fall through to proxy */ }
  const r = await fetch(`/api/media-proxy?url=${encodeURIComponent(src)}`);
  if (!r.ok) throw new Error("download failed");
  return r.blob();
}

export async function saveMedia(src: string, name: string): Promise<"saved" | "shared" | "opened"> {
  const mime = getMimeType(name);

  // 1. Android Native Bridge (Fly Android App)
  if (typeof window !== "undefined" && window.FlyAndroidBridge?.downloadFile) {
    try {
      if (src.startsWith("http://") || src.startsWith("https://") || src.startsWith("data:")) {
        window.FlyAndroidBridge.downloadFile(src, name, mime);
        return "saved";
      }
      if (src.startsWith("blob:")) {
        const blob = await toBlob(src);
        const dataUrl = await blobToDataUrl(blob);
        window.FlyAndroidBridge.downloadFile(dataUrl, name, mime);
        return "saved";
      }
    } catch (e) {
      console.warn("Native download error, falling back", e);
    }
  }

  // 2. Web browser / Fallback
  try {
    const blob = await toBlob(src);
    const file = new File([blob], name, { type: blob.type || mime });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };

    // Mobile share fallback
    if (nav.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: name });
        return "shared";
      } catch { /* user dismissed */ }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
    return "saved";
  } catch {
    window.open(src, "_blank", "noopener,noreferrer");
    return "opened";
  }
}
