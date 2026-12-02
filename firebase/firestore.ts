// Firestore through its web (REST) API, so it runs on Cloudflare Workers (the standard Firebase server library does not).
// Server only: it signs in with a service account whose key lives in Cloudflare secrets. The browser never uses this file.
//
// Needed in the Worker's environment:
//   FIREBASE_PROJECT_ID     e.g. "klassroot"
//   FIREBASE_CLIENT_EMAIL   the service account's email
//   FIREBASE_PRIVATE_KEY    the service account's private key (the "-----BEGIN PRIVATE KEY-----" text; "\n" is fine)

export type FirebaseEnv = {
  FIREBASE_PROJECT_ID: string;
  FIREBASE_CLIENT_EMAIL: string;
  FIREBASE_PRIVATE_KEY: string;
};

// ── values ──────────────────────────────────────────────────────────────────
export type FsValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { stringValue: string }
  | { arrayValue: { values?: FsValue[] } }
  | { mapValue: { fields?: Record<string, FsValue> } };

export const toValue = (v: unknown): FsValue => {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "bigint") return { integerValue: v.toString() };
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new Error("Firestore can't store NaN or Infinity");
    return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  }
  if (typeof v === "string") return { stringValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (typeof v === "object") {
    const fields: Record<string, FsValue> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (x !== undefined) fields[k] = toValue(x);
    return { mapValue: { fields } };
  }
  throw new Error(`Can't store a ${typeof v} in Firestore`);
};

export const fromValue = (v: FsValue): unknown => {
  if ("nullValue" in v) return null;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("timestampValue" in v) return new Date(v.timestampValue);
  if ("stringValue" in v) return v.stringValue;
  if ("arrayValue" in v) return (v.arrayValue.values ?? []).map(fromValue);
  if ("mapValue" in v) return fromFields(v.mapValue.fields ?? {});
  return null;
};

export const toFields = (data: Record<string, unknown>): Record<string, FsValue> => {
  const out: Record<string, FsValue> = {};
  for (const [k, v] of Object.entries(data)) if (v !== undefined) out[k] = toValue(v);
  return out;
};
export const fromFields = (fields: Record<string, FsValue>): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) out[k] = fromValue(v);
  return out;
};

// ── errors ──────────────────────────────────────────────────────────────────
export class FirestoreError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
    this.name = "FirestoreError";
  }
}

export type Doc<T = Record<string, unknown>> = { id: string; path: string; data: T; updateTime?: string };

// ── access token (service account) ──────────────────────────────────────────
const b64url = (input: ArrayBuffer | string): string => {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const pemToDer = (pem: string): ArrayBuffer => {
  const body = pem
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s+/g, "");
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
};

// Cloudflare's built-in fetch refuses to run when it is called as a method of another object ("Illegal invocation"),
// and the app keeps fetch inside objects (ctx.fetch, Firestore). So the default is a plain wrapper.
export const platformFetch: typeof fetch = (input, init) => fetch(input, init);

type Token = { value: string; expiresAt: number };
const tokenCache = new Map<string, Token>();

export async function getAccessToken(env: FirebaseEnv, fetchImpl: typeof fetch = platformFetch, scope = "https://www.googleapis.com/auth/datastore"): Promise<string> {
  const cacheKey = `${env.FIREBASE_CLIENT_EMAIL}|${scope}`;
  const cached = tokenCache.get(cacheKey);
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.expiresAt - 60 > now) return cached.value;
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: env.FIREBASE_CLIENT_EMAIL,
      scope,
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })
  );
  const key = await crypto.subtle.importKey("pkcs8", pemToDer(env.FIREBASE_PRIVATE_KEY), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claims}`));
  const res = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${header}.${claims}.${b64url(sig)}` }),
  });
  if (!res.ok) throw new FirestoreError(res.status, "Couldn't sign in to Firebase. Check the service account secrets.");
  const json = (await res.json()) as { access_token: string; expires_in: number };
  tokenCache.set(cacheKey, { value: json.access_token, expiresAt: now + (json.expires_in ?? 3600) });
  return json.access_token;
}

// ── queries ─────────────────────────────────────────────────────────────────
export type Op = "==" | "!=" | "<" | "<=" | ">" | ">=" | "in" | "array-contains";
export type Where = [field: string, op: Op, value: unknown];
export type QueryOpts = {
  where?: Where[];
  orderBy?: [field: string, dir?: "asc" | "desc"][];
  limit?: number;
  parent?: string; // path of a document, to query one of its subcollections
  startAfterPath?: string; // paging: continue after this document (results are then ordered by document name)
};

const OPS: Record<Op, string> = {
  "==": "EQUAL",
  "!=": "NOT_EQUAL",
  "<": "LESS_THAN",
  "<=": "LESS_THAN_OR_EQUAL",
  ">": "GREATER_THAN",
  ">=": "GREATER_THAN_OR_EQUAL",
  in: "IN",
  "array-contains": "ARRAY_CONTAINS",
};

export const buildStructuredQuery = (collection: string, q: QueryOpts = {}, documentsRoot = "") => {
  const filters = (q.where ?? []).map(([field, op, value]) => ({
    fieldFilter: { field: { fieldPath: field }, op: OPS[op], value: op === "in" ? { arrayValue: { values: (value as unknown[]).map(toValue) } } : toValue(value) },
  }));
  return {
    from: [{ collectionId: collection }],
    ...(filters.length === 1 ? { where: filters[0] } : filters.length > 1 ? { where: { compositeFilter: { op: "AND", filters } } } : {}),
    ...(q.orderBy?.length ? { orderBy: q.orderBy.map(([f, d]) => ({ field: { fieldPath: f }, direction: d === "desc" ? "DESCENDING" : "ASCENDING" })) } : {}),
    ...(q.startAfterPath && !q.orderBy?.length
      ? { orderBy: [{ field: { fieldPath: "__name__" }, direction: "ASCENDING" }], startAt: { values: [{ referenceValue: `${documentsRoot}/${q.startAfterPath}` }], before: false } }
      : {}),
    ...(q.limit ? { limit: q.limit } : {}),
  };
};

// ── writes ──────────────────────────────────────────────────────────────────
export type WriteOp =
  | { type: "set"; path: string; data: Record<string, unknown>; mustNotExist?: boolean }
  | { type: "update"; path: string; data: Record<string, unknown>; mustExist?: boolean }
  | { type: "increment"; path: string; field: string; by: number }
  | { type: "delete"; path: string };

// ── client ──────────────────────────────────────────────────────────────────
export class Firestore {
  private base: string;
  constructor(private env: FirebaseEnv, private fetchImpl: typeof fetch = platformFetch) {
    this.base = `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
  }

  private url(path = "") {
    return `https://firestore.googleapis.com/v1/${this.base}${path ? `/${path}` : ""}`;
  }
  private name(path: string) {
    return `${this.base}/${path}`;
  }

  private async call(method: string, url: string, body?: unknown): Promise<Response> {
    const token = await getAccessToken(this.env, this.fetchImpl);
    return this.fetchImpl(url, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  private async fail(res: Response): Promise<never> {
    let message = res.statusText;
    let code: string | undefined;
    try {
      const raw = (await res.json()) as { error?: { message?: string; status?: string } } | { error?: { message?: string; status?: string } }[];
      const j = Array.isArray(raw) ? raw[0] ?? {} : raw;
      message = j.error?.message ?? message;
      code = j.error?.status;
    } catch {
      // keep the status text
    }
    throw new FirestoreError(res.status, message, code);
  }

  private toDoc<T>(raw: { name: string; fields?: Record<string, FsValue>; updateTime?: string }): Doc<T> {
    const path = raw.name.split("/documents/")[1] ?? raw.name;
    return { id: path.split("/").pop() as string, path, data: fromFields(raw.fields ?? {}) as T, updateTime: raw.updateTime };
  }

  async get<T = Record<string, unknown>>(path: string, transaction?: string): Promise<Doc<T> | null> {
    const res = await this.call("GET", this.url(path) + (transaction ? `?transaction=${encodeURIComponent(transaction)}` : ""));
    if (res.status === 404) return null;
    if (!res.ok) await this.fail(res);
    return this.toDoc<T>(await res.json());
  }

  // Many documents in ONE request (the Cloudflare Free plan allows only 50 requests per visit, so one request per document does not scale).
  // Missing documents are left out of the result.
  async getMany<T = Record<string, unknown>>(paths: string[]): Promise<Map<string, Doc<T>>> {
    const out = new Map<string, Doc<T>>();
    const unique = Array.from(new Set(paths));
    for (let i = 0; i < unique.length; i += 100) {
      const chunk = unique.slice(i, i + 100);
      const res = await this.call("POST", `${this.url()}:batchGet`, { documents: chunk.map((p) => this.name(p)) });
      if (!res.ok) await this.fail(res);
      const rows = (await res.json()) as { found?: { name: string; fields?: Record<string, FsValue>; updateTime?: string } }[];
      for (const r of rows) if (r.found) { const d = this.toDoc<T>(r.found); out.set(d.path, d); }
    }
    return out;
  }

  async query<T = Record<string, unknown>>(collection: string, q: QueryOpts = {}, transaction?: string): Promise<Doc<T>[]> {
    (globalThis as { __queryLog?: (e: unknown) => void }).__queryLog?.({ collection, q }); // only set by the test tools that work out which indexes are needed
    const url = q.parent ? `${this.url(q.parent)}:runQuery` : `${this.url()}:runQuery`;
    const res = await this.call("POST", url, { structuredQuery: buildStructuredQuery(collection, q, this.base), ...(transaction ? { transaction } : {}) });
    if (!res.ok) await this.fail(res);
    const rows = (await res.json()) as { document?: { name: string; fields?: Record<string, FsValue>; updateTime?: string } }[];
    return rows.filter((r) => r.document).map((r) => this.toDoc<T>(r.document!));
  }

  // count / sum over a query, computed by Firestore (no documents are downloaded)
  async aggregate(collection: string, q: QueryOpts, aggs: { alias: string; count?: true; sumField?: string }[]): Promise<Record<string, number>> {
    (globalThis as { __queryLog?: (e: unknown) => void }).__queryLog?.({ collection, q, sums: aggs.filter((a) => a.sumField).map((a) => a.sumField) });
    const url = q.parent ? `${this.url(q.parent)}:runAggregationQuery` : `${this.url()}:runAggregationQuery`;
    const res = await this.call("POST", url, {
      structuredAggregationQuery: {
        structuredQuery: buildStructuredQuery(collection, q),
        aggregations: aggs.map((a) => ({ alias: a.alias, ...(a.sumField ? { sum: { field: { fieldPath: a.sumField } } } : { count: {} }) })),
      },
    });
    if (!res.ok) await this.fail(res);
    const rows = (await res.json()) as { result?: { aggregateFields?: Record<string, FsValue> } }[];
    const fields = rows[0]?.result?.aggregateFields ?? {};
    const out: Record<string, number> = {};
    for (const a of aggs) out[a.alias] = Number(fromValue(fields[a.alias] ?? { integerValue: "0" }) ?? 0);
    return out;
  }

  private writeBody(op: WriteOp) {
    if (op.type === "delete") return { delete: this.name(op.path) };
    if (op.type === "increment") {
      return {
        transform: { document: this.name(op.path), fieldTransforms: [{ fieldPath: op.field, increment: { integerValue: String(op.by) } }] },
      };
    }
    const update = { name: this.name(op.path), fields: toFields(op.data) };
    if (op.type === "set") return { update, ...(op.mustNotExist ? { currentDocument: { exists: false } } : {}) };
    return { update, updateMask: { fieldPaths: Object.keys(op.data).filter((k) => op.data[k] !== undefined) }, currentDocument: { exists: op.mustExist ?? true } };
  }

  // Applies several writes together: all happen or none. Max 500 per call.
  async commit(ops: WriteOp[], transaction?: string): Promise<void> {
    if (ops.length > 500) throw new FirestoreError(400, "A single commit can hold at most 500 writes");
    const res = await this.call("POST", `${this.url()}:commit`, { writes: ops.map((o) => this.writeBody(o)), ...(transaction ? { transaction } : {}) });
    if (!res.ok) await this.fail(res);
  }

  async set(path: string, data: Record<string, unknown>, opts: { mustNotExist?: boolean } = {}) {
    await this.commit([{ type: "set", path, data, mustNotExist: opts.mustNotExist }]);
  }
  async update(path: string, data: Record<string, unknown>) {
    await this.commit([{ type: "update", path, data }]);
  }
  async delete(path: string) {
    await this.commit([{ type: "delete", path }]);
  }

  // Runs `fn` as one Firestore transaction. Reads inside it use tx.get / tx.query; writes are collected with tx.write and
  // applied together when fn finishes. If another request changed what was read, the whole thing is retried (up to 5 times).
  async transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 5; attempt++) {
      const begin = await this.call("POST", `${this.url()}:beginTransaction`, { options: { readWrite: {} } });
      if (!begin.ok) await this.fail(begin);
      const { transaction } = (await begin.json()) as { transaction: string };
      const writes: WriteOp[] = [];
      const tx: Tx = {
        get: (path) => this.get(path, transaction),
        query: (collection, q) => this.query(collection, q, transaction),
        write: (...ops) => void writes.push(...ops),
      };
      try {
        const result = await fn(tx);
        await this.commit(writes, transaction);
        return result;
      } catch (e) {
        lastError = e;
        const retryable = e instanceof FirestoreError && (e.status === 409 || e.code === "ABORTED");
        if (!retryable) {
          await this.call("POST", `${this.url()}:rollback`, { transaction }).catch(() => undefined);
          throw e;
        }
      }
    }
    throw lastError;
  }
}

export type Tx = {
  get: <T = Record<string, unknown>>(path: string) => Promise<Doc<T> | null>;
  query: <T = Record<string, unknown>>(collection: string, q?: QueryOpts) => Promise<Doc<T>[]>;
  write: (...ops: WriteOp[]) => void;
};
