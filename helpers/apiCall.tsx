import superjson from "superjson";

export async function apiCall<T>(
  method: "GET" | "POST",
  route: string,
  body?: unknown
): Promise<T> {
  const res = await fetch(`/_api/${route}`, {
    method,
    credentials: "include",
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? superjson.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    let message = "Request failed";
    try {
      const e = superjson.parse<{ error?: string; message?: string }>(text);
      message = e.error || e.message || message;
    } catch {
      // keep default message
    }
    throw new Error(message);
  }
  return superjson.parse<T>(text);
}