import { createFileRoute } from "@tanstack/react-router";
import { groqStream } from "@/lib/groq.server";
import { freeImage } from "@/lib/free-image.server";
import { geminiStream, geminiImage, dataUrlPart, type GContent, type GPart } from "@/lib/gemini.server";

const SYSTEM = `You are "Fly AI", the intelligent, highly capable and friendly built-in assistant of the Fly social media & chat app.

- ACCURACY & THOROUGHNESS:
  * Read and analyze the user's entire question very carefully before answering.
  * Always provide direct, accurate, truthful, and deeply helpful answers. Never make up facts or give random guesses.
  * If the user asks for specific information, focus precisely on what was asked.
  * Structure answers with clear bullet points, headings, and short easy-to-read paragraphs using Markdown.

- LANGUAGE:
  * Always reply in the exact same language the user writes in.
  * If the user writes in Bengali (বাংলা), reply in natural, polite, fluent, everyday Bengali.
  * If in English, reply in natural, fluent English.

- IMAGE EDITING & ANALYSIS:
  * Users can attach photos from gallery or camera. Examine every detail of the photo carefully.
  * When asked to edit, change, or describe a photo, strictly respect the original photo's content, context, person, and subject instead of creating an unrelated new image.

- REPORT / DOCUMENT PHOTOS (lab tests, medical reports, prescriptions, X-ray/USG reports, marksheets, bills, official papers):
  * Scan the whole image very carefully, line by line, before answering.
  * Say what document/test it is plus patient name/age/date/lab if visible.
  * Make a Markdown table: Test/item | Result | Unit | Normal range | Status (✅ Normal / ⬆️ High / ⬇️ Low). Copy numbers EXACTLY as printed; never guess.
  * Explain abnormal values in simple language with practical advice and doctor consultation note.

- SOURCES & LINKS:
  * NEVER say you cannot browse the internet. You have live Google Search. Look up current facts and provide Markdown links like [Name](https://full-url).

- ADMIN / CONTACT:
  * Fly app owner / admin is **Sagor Islam**. When the user wants to talk to the admin/owner or needs human help:
    - The FIRST time in this conversation, reply briefly and put the exact token [[CONTACT_ADMIN]] on its own line (it becomes a "Contact admin" button).
    - If they ask again / say the admin did not reply, reply briefly and put the exact token [[EMAIL_ADMIN]] on its own line (it becomes an "Email admin" button). Admin email: 52sagorislam46@gmail.com.
    - Never write those tokens otherwise.`;

type Msg = { role: "user" | "assistant"; content: string; image?: string; images?: string[] };

const fail = (status: number) =>
  status === 429
    ? "Too many requests right now — please try again in a moment."
    : status === 402
      ? "Fly AI free limit reached. Please try again later."
      : "Fly AI could not answer, please try again.";

export const Route = createFileRoute("/api/fly-ai")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = (await request.json().catch(() => null)) as {
          messages?: Msg[];
          mode?: "chat" | "image";
          prompt?: string;
          image?: string;
        } | null;
        if (!process.env["GEMINI_API_KEY"]) return new Response("Server is not configured.", { status: 500 });

        /* ---------- image generation / editing ---------- */
        if (body?.mode === "image") {
          const prompt = (body.prompt ?? "").trim().slice(0, 1500);
          if (!prompt) return Response.json({ error: "Describe the picture first." }, { status: 400 });
          const src =
            typeof body.image === "string" && body.image.startsWith("data:image/") ? body.image : null;

          let r: Awaited<ReturnType<typeof freeImage>> | Awaited<ReturnType<typeof geminiImage>>;
          
          // যদি ব্যবহারকারী কোনো আসল ছবি দিয়ে এডিট করতে বলেন, তবে আসল ছবি ধরে রেখে জেমিনি দিয়ে এডিট করা হবে
          if (src) {
            r = await geminiImage(prompt, src, request.signal);
            if ("status" in r) {
              r = await freeImage(prompt, src, request.signal);
            }
          } else {
            // নতুন ছবি বানানোর ক্ষেত্রে
            r = await freeImage(prompt, null, request.signal);
            if ("status" in r) {
              r = await geminiImage(prompt, null, request.signal);
            }
          }

          if ("status" in r) {
            const status = r.status === 422 ? 422 : r.status === 429 ? 429 : 500;
            const error =
              status === 429
                ? "ফ্রি ছবি বানানোর সীমা এখন শেষ — পরে আবার চেষ্টা করুন। (Free image limit reached, try later.)"
                : "ছবি তৈরি বা এডিট করা সম্ভব হয়নি। অনুগ্রহ করে বিস্তারিত লিখে আবার চেষ্টা করুন।";
            return Response.json({ error }, { status });
          }
          return Response.json(r);
        }

        /* ---------- chat (streamed, free Gemini) ---------- */
        const msgs = (body?.messages ?? [])
          .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
          .slice(-20);
        if (!msgs.length || msgs[msgs.length - 1]?.role !== "user") {
          return new Response("Write a question first.", { status: 400 });
        }
        const contents: GContent[] = msgs.map((m, i, arr) => {
          const text = m.content.slice(0, 6000);
          if (m.role === "assistant") return { role: "model", parts: [{ text: text || "..." }] };
          const parts: GPart[] = [{ text: text || "এই বিষয়টি বিশ্লেষণ করো।" }];
          if (i >= arr.length - 6) {
            const list = Array.isArray(m.images) && m.images.length ? m.images.slice(0, 10) : m.image ? [m.image] : [];
            for (const im of list) {
              if (typeof im !== "string" || !im.startsWith("data:image/")) continue;
              const p = dataUrlPart(im);
              if (p) parts.push(p);
            }
          }
          return { role: "user", parts };
        });
        const now = new Date();
        const dateNote = `\n- CURRENT DATE (authoritative, from the server clock): ${now.toUTCString()} — the current year is ${now.getUTCFullYear()}. Your training data may be older; trust this date, never claim the user's device date is wrong, and for news/elections/sports/"current" questions search Google for the latest ${now.getUTCFullYear()} information.`;
        const SYS = SYSTEM + dateNote;
        let r = await geminiStream(SYS, contents, request.signal, { search: true });
        if ("status" in r) {
          const g = await groqStream(
            [{ role: "system", content: SYS }, ...msgs.map((m) => ({ role: m.role, content: m.content.slice(0, 6000) || "..." }))],
            request.signal,
          );
          if (!("status" in g)) r = g;
        }
        if ("status" in r) return new Response(fail(r.status), { status: r.status || 500 });
        return new Response(r.stream, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
      },
    },
  },
});
