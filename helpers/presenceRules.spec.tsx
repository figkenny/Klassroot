import { formatLastSeen, isRecentlyActive } from "./presenceRules";

describe("presence rules", () => {
  const now = new Date("2026-11-08T12:00:00Z");
  it("counts the last five minutes as online", () => {
    expect(isRecentlyActive("2026-11-08T11:57:00Z", now.getTime())).toBe(true);
    expect(isRecentlyActive("2026-11-08T11:50:00Z", now.getTime())).toBe(false);
    expect(isRecentlyActive(null, now.getTime())).toBe(false);
  });
  it("describes how long ago", () => {
    expect(formatLastSeen("2026-11-08T11:30:00Z", now)).toBe("Last seen 30 min ago");
    expect(formatLastSeen(null, now)).toBe("Last seen a while ago");
  });
});
