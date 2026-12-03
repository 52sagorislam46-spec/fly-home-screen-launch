import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.fly.social",
  appName: "Fly",
  webDir: "www",
  server: {
    url: "https://fly-home-screen-launch.vercel.app",
    allowNavigation: ["fly-home-screen-launch.vercel.app"],
  },
};

export default config;