/**
 * Web push (Firebase Cloud Messaging).
 * Registers a device token for the signed-in user so notifications can be
 * delivered even when the app is closed or the phone is locked.
 */
import { arrayRemove, arrayUnion, doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "./firebase";
import { setPushReachable } from "../components/fly/presence";
import { sendPushNotification } from "./push.functions";
import {
  initializeOneSignalUser,
  isOneSignalConfigured,
  logoutOneSignal,
  requestOneSignalPermission,
  sendOneSignalNotification,
} from "./onesignal";
import type { NotifyEvent } from "./notificationSettings";

export { logoutOneSignal };

const APP_FIREBASE = {
  apiKey: "AIzaSyDummyKey",
  projectId: "fly-c7445",
  appId: "1:dummy:web:dummy",
};

const appId =
  (import.meta.env["VITE_LOVABLE_CONNECTOR_FIREBASE_MESSAGING_APP_ID"] as
    | string
    | undefined) || APP_FIREBASE.appId;
const vapidKey =
  (import.meta.env[
    "VITE_LOVABLE_CONNECTOR_FIREBASE_MESSAGING_VAPID_KEY"
  ] as string | undefined) || "";

const firebaseConfig = {
  apiKey:
    (import.meta.env["VITE_LOVABLE_CONNECTOR_FIREBASE_MESSAGING_WEB_API_KEY"] as
      | string
      | undefined) || APP_FIREBASE.apiKey,
  projectId:
    (import.meta.env["VITE_LOVABLE_CONNECTOR_FIREBASE_MESSAGING_PROJECT_ID"] as
      | string
      | undefined) || APP_FIREBASE.projectId,
  appId,
  messagingSenderId: appId?.split(":")[1] ?? "",
};

export type PushStatus =
  | "registered"
  | "not-configured"
  | "unsupported"
  | "open-in-new-tab"
  | "denied";

const TOKEN_CACHE_KEY = "fly.fcmToken";

/**
 * Detects native Android Capacitor wrapper and saves the device's native FCM token.
 */
async function registerNativeAndroidToken(uid: string): Promise<boolean> {
  if (typeof window === "undefined" || !uid) return false;

  const getNativeToken = (): string | null => {
    try {
      const win = window as unknown as {
        __FLY_NATIVE_FCM_TOKEN__?: string;
        FlyAndroidBridge?: { getFcmToken?: () => string };
      };
      if (typeof win.__FLY_NATIVE_FCM_TOKEN__ === "string" && win.__FLY_NATIVE_FCM_TOKEN__.length > 10) {
        return win.__FLY_NATIVE_FCM_TOKEN__;
      }
      if (typeof win.FlyAndroidBridge?.getFcmToken === "function") {
        const t = win.FlyAndroidBridge.getFcmToken();
        if (typeof t === "string" && t.length > 10) return t;
      }
      const cached = localStorage.getItem("fly.nativeFcmToken");
      if (typeof cached === "string" && cached.length > 10) return cached;
    } catch {
      /* ignore */
    }
    return null;
  };

  const saveToken = async (token: string) => {
    try {
      if (!token || typeof token !== "string" || token.length < 10) return;
      await setDoc(
        doc(db, "users", uid),
        { fcmTokens: arrayUnion(token) },
        { merge: true },
      );
      localStorage.setItem("fly.nativeFcmToken", token);
      localStorage.setItem(TOKEN_CACHE_KEY, token);
      setPushReachable(uid, true);
    } catch (e) {
      console.error("Failed to save native FCM token:", e);
    }
  };

  const existing = getNativeToken();
  if (existing) {
    await saveToken(existing);
    return true;
  }

  // Handle both string detail and object detail from native dispatch
  const handleTokenEvent = (e: Event) => {
    try {
      const customEvent = e as CustomEvent<unknown>;
      const detail = customEvent.detail;
      let token: string | null = null;
      if (typeof detail === "string" && detail.length > 10) {
        token = detail;
      } else if (detail && typeof detail === "object") {
        const obj = detail as Record<string, unknown>;
        if (typeof obj.token === "string" && obj.token.length > 10) {
          token = obj.token;
        } else if (typeof obj.detail === "string" && obj.detail.length > 10) {
          token = obj.detail;
        }
      }
      if (token) {
        void saveToken(token);
      }
    } catch {
      /* ignore */
    }
  };

  window.addEventListener("fly-native-token", handleTokenEvent);

  // Poll for token in case native bridge initializes shortly after page load
  let attempts = 0;
  const intervalId = window.setInterval(() => {
    attempts += 1;
    const token = getNativeToken();
    if (token) {
      window.clearInterval(intervalId);
      void saveToken(token);
    } else if (attempts >= 15) {
      window.clearInterval(intervalId);
    }
  }, 1000);

  return false;
}

/** Initializes background push without opening a browser permission prompt. */
export async function initializePush(uid: string): Promise<PushStatus> {
  if (typeof window === "undefined" || !uid) return "unsupported";

  const nativeRegistered = await registerNativeAndroidToken(uid);
  if (nativeRegistered) return "registered";

  if (!isOneSignalConfigured()) {
    if (!("Notification" in window) || Notification.permission !== "granted") {
      return "not-configured";
    }
    return enableFcmPush(uid);
  }
  try {
    await initializeOneSignalUser(uid);
    setPushReachable(uid, true);
    return "registered";
  } catch (error) {
    return error instanceof Error && error.message === "open-in-new-tab"
      ? "open-in-new-tab"
      : "unsupported";
  }
}

const AUTO_PROMPT_KEY = "fly.pushAutoPrompt";

/**
 * Makes sure this device can receive calls while the app is closed.
 */
export function ensureCallPushRegistered(uid: string): void {
  if (typeof window === "undefined" || !uid) return;

  void registerNativeAndroidToken(uid);

  if (!("Notification" in window)) return;

  if (Notification.permission === "granted") {
    void initializePush(uid);
    return;
  }
  if (Notification.permission === "denied") return;
  if (localStorage.getItem(AUTO_PROMPT_KEY) === uid) return;

  const ask = () => {
    window.removeEventListener("pointerdown", ask);
    window.removeEventListener("keydown", ask);
    localStorage.setItem(AUTO_PROMPT_KEY, uid);
    void enablePush(uid);
  };
  window.addEventListener("pointerdown", ask, { once: true });
  window.addEventListener("keydown", ask, { once: true });
}

/** Ask for permission and register this browser for background push. */
export async function enablePush(uid: string): Promise<PushStatus> {
  if (!uid) return "unsupported";
  const nativeRegistered = await registerNativeAndroidToken(uid);
  if (nativeRegistered) return "registered";

  if (isOneSignalConfigured()) {
    if (typeof window === "undefined") return "unsupported";
    try {
      const granted = await requestOneSignalPermission(uid);
      return granted ? "registered" : "denied";
    } catch (error) {
      return error instanceof Error && error.message === "open-in-new-tab"
        ? "open-in-new-tab"
        : "unsupported";
    }
  }
  return enableFcmPush(uid);
}

/** Legacy Firebase Messaging registration kept as a fallback. */
async function enableFcmPush(uid: string): Promise<PushStatus> {
  if (typeof window === "undefined") return "unsupported";
  if (
    !firebaseConfig.apiKey ||
    !firebaseConfig.projectId ||
    !appId ||
    !vapidKey ||
    !firebaseConfig.messagingSenderId
  ) {
    return "not-configured";
  }
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return "unsupported";

  const { initializeApp, getApps, getApp } = await import("firebase/app");
  const { getMessaging, getToken, isSupported, onMessage } = await import(
    "firebase/messaging"
  );
  if (!(await isSupported())) return "unsupported";
  if (window.top !== window.self) return "open-in-new-tab";

  const permission =
    Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();
  if (permission !== "granted") return "denied";

  try {
    const registration = await navigator.serviceWorker.register(
      "/firebase-messaging-sw.js",
    );
    const app = getApps().length
      ? getApp()
      : initializeApp(firebaseConfig as Record<string, string>);
    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: registration,
    });
    if (!token) return "denied";

    await setDoc(
      doc(db, "users", uid),
      { fcmTokens: arrayUnion(token) },
      { merge: true },
    );
    localStorage.setItem(TOKEN_CACHE_KEY, token);

    setPushReachable(uid, true);

    onMessage(messaging, () => {
      /* foreground alerts handled in-app */
    });
    return "registered";
  } catch {
    return "unsupported";
  }
}

/** Collect the device tokens of the given users. */
export async function tokensForUsers(uids: string[]): Promise<string[]> {
  const unique = Array.from(new Set(uids.filter(Boolean)));
  const lists = await Promise.all(
    unique.map(async (uid) => {
      try {
        const snap = await getDoc(doc(db, "users", uid));
        const raw = snap.data()?.["fcmTokens"];
        return Array.isArray(raw) ? (raw as string[]) : [];
      } catch {
        return [];
      }
    }),
  );
  return Array.from(new Set(lists.flat().filter(Boolean)));
}

/** Best-effort push to a set of users. */
export async function pushToUsers(input: {
  uids: string[];
  title: string;
  body: string;
  icon?: string;
  link?: string;
  tag?: string;
  convId?: string;
  event?: NotifyEvent;
}) {
  try {
    if (isOneSignalConfigured()) {
      const result = await sendOneSignalNotification({
        externalIds: input.uids,
        title: input.title,
        body: input.body,
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
        ...(input.link !== undefined ? { link: input.link } : {}),
        ...(input.tag !== undefined ? { tag: input.tag } : {}),
      });
      if (result.ok) return;
    }

    const tokens = await tokensForUsers(input.uids);
    if (!tokens.length) return;
    const result = await sendPushNotification({
      data: {
        tokens,
        title: input.title,
        body: input.body,
        icon: input.icon ?? "",
        link: input.link ?? "/",
        tag: input.tag ?? "",
        convId: input.convId ?? "",
      },
    });
    const invalid = (result as { invalid?: string[] })?.invalid ?? [];
    if (invalid.length) {
      await Promise.all(
        input.uids.map((uid) =>
          setDoc(
            doc(db, "users", uid),
            { fcmTokens: arrayRemove(...invalid) },
            { merge: true },
          ).catch(() => {}),
        ),
      );
    }
  } catch {
    /* push is best effort */
  }
}
