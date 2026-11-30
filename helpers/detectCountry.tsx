// Backend only. Best-effort country from the request headers that common hosting networks add.
// Returns null when the host doesn't tell us: we never guess.
export function detectCountry(request: Request): string | null {
  const names = ["cf-ipcountry", "cloudfront-viewer-country", "x-vercel-ip-country", "x-country-code"];
  for (const n of names) {
    const v = request.headers.get(n)?.trim().toUpperCase();
    if (v && /^[A-Z]{2}$/.test(v) && v !== "XX") return v;
  }
  return null;
}

export function clientIp(request: Request): string | null {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim() || null;
  return request.headers.get("x-real-ip");
}

// "ANY" or a comma-separated list such as "NG,GH,KE"
export function countryAllowed(allowed: string, country: string | null): boolean {
  const list = allowed
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  if (list.length === 0) return false;
  if (list.includes("ANY")) return true;
  return country !== null && list.includes(country);
}