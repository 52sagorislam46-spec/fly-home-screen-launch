/**
 * Firebase Cloud Messaging sender.
 *
 * Runs on the server (TanStack Start server function).
 * Supports both direct Firebase Admin / Service Account (on Vercel)
 * and Lovable gateway credentials (in preview).
 */
import { createServerFn } from "@tanstack/react-start";
import crypto from "node:crypto";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/firebase_messaging";

export interface PushInput {
  tokens: string[];
  title: string;
  body: string;
  icon?: string;
  link?: string;
  tag?: string;
  convId?: string;
}

interface PushResult {
  sent: number;
  invalid: string[];
  error?: string;
}

function normalize(input: PushInput): PushInput {
  const tokens = Array.isArray(input?.tokens)
    ? input.tokens
        .filter((token) => typeof token === "string" && token.length > 20)
        .slice(0, 400)
    : [];
  return {
    tokens,
    title: String(input?.title ?? "Fly").slice(0, 120),
    body: String(input?.body ?? "").slice(0, 300),
    icon: String(input?.icon ?? "").slice(0, 500),
    link: String(input?.link ?? "/").slice(0, 300),
    tag: String(input?.tag ?? "").slice(0, 80),
    convId: String(input?.convId ?? "").slice(0, 120),
  };
}

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

function parseServiceAccount(raw: string | undefined): ServiceAccount | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw.trim());
    if (parsed.project_id && parsed.client_email && parsed.private_key) {
      return {
        project_id: String(parsed.project_id),
        client_email: String(parsed.client_email),
        private_key: String(parsed.private_key),
      };
    }
  } catch (e) {
    console.error("Failed to parse FIREBASE_SERVICE_ACCOUNT:", e);
  }
  return null;
}

let cachedGoogleToken: { token: string; exp: number } | null = null;

async function getGoogleAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedGoogleToken && cachedGoogleToken.exp > now + 60) {
    return cachedGoogleToken.token;
  }

  const privateKey = sa.private_key.includes("\\n")
    ? sa.private_key.replace(/\\n/g, "\n")
    : sa.private_key;

  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      iss: sa.client_email,
      sub: sa.client_email,
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
    })
  ).toString("base64url");

  const signInput = `${header}.${payload}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signInput);
  const signature = signer.sign(privateKey, "base64url");
  const assertion = `${signInput}.${signature}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${assertion}`,
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Google OAuth failed [${res.status}]: ${err}`);
  }

  const data = (await res.json()) as { access_token: string; expires_in?: number };
  cachedGoogleToken = {
    token: data.access_token,
    exp: now + (data.expires_in ?? 3600),
  };
  return cachedGoogleToken.token;
}

export const sendPushNotification = createServerFn({ method: "POST" })
  .inputValidator((input: PushInput) => normalize(input))
  .handler(async ({ data }): Promise<PushResult> => {
    if (!data.tokens.length) return { sent: 0, invalid: [] };

    const sa = parseServiceAccount(process.env["FIREBASE_SERVICE_ACCOUNT"]);
    const lovableKey = process.env["LOVABLE_API_KEY"];
    const connectionKey = process.env["FIREBASE_MESSAGING_API_KEY"];

    if (!sa && (!lovableKey || !connectionKey)) {
      return { sent: 0, invalid: [], error: "push not configured" };
    }

    let sent = 0;
    const invalid: string[] = [];

    // Direct Google FCM v1 with Service Account (Vercel)
    if (sa) {
      try {
        const accessToken = await getGoogleAccessToken(sa);
        const fcmUrl = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;

        await Promise.all(
          data.tokens.map(async (token) => {
            try {
              // Note: Sending pure data payload with high priority ensures Android
              // delivers the message directly to FlyFirebaseMessagingService.onMessageReceived()
              // even when the app is swiped away, killed, or minimized.
              const res = await fetch(fcmUrl, {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${accessToken}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  message: {
                    token,
                    data: {
                      title: data.title,
                      body: data.body,
                      icon: data.icon ?? "",
                      link: data.link ?? "/",
                      tag: data.tag ?? "",
                      convId: data.convId ?? "",
                    },
                    android: {
                      priority: "HIGH",
                    },
                    webpush: {
                      headers: { Urgency: "high", TTL: "600" },
                      notification: {
                        title: data.title,
                        body: data.body,
                        icon: data.icon || "/icon-192.png",
                      },
                      fcm_options: { link: data.link ?? "/" },
                    },
                  },
                }),
              });

              if (res.ok) {
                sent += 1;
                return;
              }

              const errorBody = await res.text();
              console.error(`FCM direct send failed [${res.status}]: ${errorBody}`);
              if (res.status === 404 || res.status === 400) invalid.push(token);
            } catch (err) {
              console.error("FCM direct send error", err);
            }
          }),
        );

        return { sent, invalid };
      } catch (err) {
        console.error("Failed to authenticate with Google FCM:", err);
      }
    }

    // Fallback: Lovable connector gateway (Preview)
    if (lovableKey && connectionKey) {
      const headers = {
        Authorization: `Bearer ${lovableKey}`,
        "X-Connection-Api-Key": connectionKey,
        "Content-Type": "application/json",
      };

      await Promise.all(
        data.tokens.map(async (token) => {
          try {
            const res = await fetch(`${GATEWAY_URL}/v1/projects/_/messages:send`, {
              method: "POST",
              headers,
              body: JSON.stringify({
                message: {
                  token,
                  data: {
                    title: data.title,
                    body: data.body,
                    icon: data.icon ?? "",
                    link: data.link ?? "/",
                    tag: data.tag ?? "",
                    convId: data.convId ?? "",
                  },
                  android: { priority: "HIGH" },
                  webpush: {
                    headers: { Urgency: "high", TTL: "600" },
                    notification: {
                      title: data.title,
                      body: data.body,
                      icon: data.icon || "/icon-192.png",
                    },
                    fcm_options: { link: data.link ?? "/" },
                  },
                },
              }),
            });
            if (res.ok) {
              sent += 1;
              return;
            }
            if (res.status === 404 || res.status === 400) invalid.push(token);
          } catch (error) {
            console.error("FCM gateway send error", error);
          }
        }),
      );
    }

    return { sent, invalid };
  });
