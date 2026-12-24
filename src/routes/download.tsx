import { createFileRoute } from "@tanstack/react-router";
import { DownloadPage } from "@/components/fly/DownloadPage";

export const Route = createFileRoute("/download")({
  head: () => ({
    meta: [
      { title: "Download Fly Android App (APK) — Official" },
      {
        name: "description",
        content: "Download the official Fly social app APK for Android. Enjoy posts, stories, reels, messaging, and HD video calls.",
      },
      { property: "og:title", content: "Download Fly Android App (APK)" },
      {
        property: "og:description",
        content: "Download the official Fly social app APK for Android. Enjoy posts, stories, reels, messaging, and HD video calls.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DownloadPage,
});
