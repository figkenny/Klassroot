// Browser side. A group link someone opened before signing in is remembered, so they land in the group after they sign up or log in.
const KEY = "klassroot_group_invite";
const DAY = 24 * 3600 * 1000;

export const groupLink = (code: string) => `${window.location.origin}/join-group?code=${encodeURIComponent(code)}`;

export const savePendingGroup = (code: string) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }));
  } catch {
    // private browsing: not remembered
  }
};

export const readPendingGroup = (): string | null => {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { code?: string; at?: number };
    if (!v.code || typeof v.code !== "string" || !v.at || Date.now() - v.at > 7 * DAY) return null;
    return v.code;
  } catch {
    return null;
  }
};

export const clearPendingGroup = () => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
};
