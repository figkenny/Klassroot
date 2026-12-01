// Browser-safe rules for showing who is online in chat.
export const ONLINE_WINDOW_MS = 5 * 60_000; // active in the last 5 minutes counts as online

export const isRecentlyActive = (lastSeenAt: string | null | undefined, now: number = Date.now()): boolean =>
  !!lastSeenAt && now - new Date(lastSeenAt).getTime() <= ONLINE_WINDOW_MS;

// "Last seen 12 min ago", "Last seen today at 3:42 PM", "Last seen yesterday", "Last seen 12 Oct"
export const formatLastSeen = (lastSeenAt: string | null | undefined, now: Date = new Date()): string => {
  if (!lastSeenAt) return "Last seen a while ago";
  const d = new Date(lastSeenAt);
  const mins = Math.floor((now.getTime() - d.getTime()) / 60_000);
  if (mins < 1) return "Last seen just now";
  if (mins < 60) return `Last seen ${mins} min ago`;
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });
  const dayKey = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
  if (dayKey(d) === dayKey(now)) return `Last seen today at ${time}`;
  if (dayKey(d) === dayKey(new Date(now.getTime() - 24 * 3600_000))) return `Last seen yesterday at ${time}`;
  return `Last seen ${d.toLocaleDateString([], { day: "numeric", month: "short", timeZone: "Africa/Lagos" })}`;
};
