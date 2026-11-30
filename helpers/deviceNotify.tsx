// Phone / computer notifications for when Klassroot is open but you are in another app or tab.
// (Works while the app is running in the background; a fully closed app can't be reached without a push service.)

const supported = () => typeof window !== "undefined" && "Notification" in window;

export function canAskForNotifications(): boolean {
  try {
    return supported() && Notification.permission === "default";
  } catch {
    return false;
  }
}

export async function askForNotifications(): Promise<void> {
  try {
    if (canAskForNotifications()) await Notification.requestPermission();
  } catch {
    /* ignore */
  }
}

export function deviceNotify(title: string, body: string, link: string, tag?: string): void {
  try {
    if (!supported() || Notification.permission !== "granted") return;
    if (document.visibilityState === "visible") return;
    const n = new Notification(title, { body, tag, icon: "/favicon.ico" });
    n.onclick = () => {
      window.focus();
      if (link) window.location.assign(link);
      n.close();
    };
  } catch {
    /* some phones only allow notifications from a service worker; the in-app popup still works */
  }
}
