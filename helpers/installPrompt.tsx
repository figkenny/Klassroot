import { useEffect, useState } from "react";

// Lets people install Klassroot from the browser onto their home screen (Chrome on Android shows an install prompt). The
// browser fires its prompt event once, early, so it is captured here as soon as this file loads and kept for the button.
type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
let saved: PromptEvent | null = null;
const listeners = new Set<() => void>();

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    saved = e as PromptEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener("appinstalled", () => {
    saved = null;
    listeners.forEach((l) => l());
  });
}

export const isInstalledApp = (): boolean =>
  typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);

export function useInstallPrompt() {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return {
    canInstall: saved !== null,
    installed: isInstalledApp(),
    install: async () => {
      if (!saved) return false;
      await saved.prompt();
      const choice = await saved.userChoice;
      saved = null;
      listeners.forEach((l) => l());
      return choice.outcome === "accepted";
    },
  };
}