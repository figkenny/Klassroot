// A tiny in-memory stand-in for Firestore's web API, enough to test the code without a real Firebase project.
import { fromFields, toFields, type FirebaseEnv, type FsValue } from "../firestore";

type Stored = { fields: Record<string, FsValue>; updateTime: string };

export const makeFakeFirebase = async () => {
  const { privateKey } = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", privateKey));
  let bin = "";
  for (const b of der) bin += String.fromCharCode(b);
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(bin).replace(/(.{64})/g, "$1\n")}\n-----END PRIVATE KEY-----`;
  const env: FirebaseEnv = { FIREBASE_PROJECT_ID: "klassroot", FIREBASE_CLIENT_EMAIL: `test-${Math.random()}@klassroot.iam.gserviceaccount.com`, FIREBASE_PRIVATE_KEY: pem };

  const docs = new Map<string, Stored>();
  const calls: string[] = [];
  const prefix = "projects/klassroot/databases/(default)/documents/";
  const doc = (path: string) => {
    const d = docs.get(path);
    return d ? { name: prefix + path, fields: d.fields, updateTime: d.updateTime } : null;
  };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const err = (status: number, st: string, message: string) => json({ error: { code: status, status: st, message } }, status);

  // A stand-in for Paystack: tests decide what Paystack "says" about each reference.
  const paystackPaid = new Map<string, { id: number; amount: number; currency: string; status: string }>();
  const paystackLog: string[] = [];
  const paystackMock = (url: string, method: string, body: unknown): Response => {
    paystackLog.push(`${method} ${url.replace("https://api.paystack.co", "")}`);
    const path = url.replace("https://api.paystack.co", "");
    if (path === "/transaction/initialize") return json({ status: true, data: { authorization_url: `https://checkout.test/${(body as { reference: string }).reference}` } });
    if (path.startsWith("/transaction/verify/")) {
      const ref = decodeURIComponent(path.split("/").pop()!);
      const t = paystackPaid.get(ref);
      return t ? json({ status: true, data: { reference: ref, ...t } }) : json({ status: false, message: "Transaction reference not found" }, 404);
    }
    if (path.startsWith("/bank/resolve")) return json({ status: true, data: { account_name: "VERIFIED NAME" } });
    return json({ status: false, message: "unsupported" }, 400);
  };

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = init?.body && typeof init.body === "string" ? JSON.parse(init.body) : init?.body instanceof URLSearchParams ? init.body : undefined;
    if (url === "https://oauth2.googleapis.com/token") {
      calls.push("token");
      return json({ access_token: "fake-token", expires_in: 3600 });
    }
    if (url.startsWith("https://api.paystack.co")) return paystackMock(url, method, body);
    const auth = (init?.headers as Record<string, string> | undefined)?.authorization;
    if (auth !== "Bearer fake-token") return err(401, "UNAUTHENTICATED", "bad token");
    const rest = url.split("/documents")[1] ?? "";

    if (rest.startsWith(":beginTransaction")) return json({ transaction: "tx1" });
    if (rest.startsWith(":rollback")) return json({});
    if (rest.startsWith(":commit")) {
      calls.push("commit");
      // check every precondition first so a failed write changes nothing
      for (const w of body.writes) {
        const path = (w.update?.name ?? w.delete ?? w.transform?.document).replace(prefix, "");
        const exists = docs.has(path);
        if (w.currentDocument?.exists === false && exists) return err(409, "ALREADY_EXISTS", "document already exists");
        if (w.currentDocument?.exists === true && !exists) return err(404, "NOT_FOUND", "document missing");
      }
      for (const w of body.writes) {
        const now = new Date().toISOString();
        if (w.delete) docs.delete(w.delete.replace(prefix, ""));
        else if (w.transform) {
          const path = w.transform.document.replace(prefix, "");
          const cur = docs.get(path) ?? { fields: {}, updateTime: now };
          for (const t of w.transform.fieldTransforms) {
            const prev = Number((cur.fields[t.fieldPath] as { integerValue?: string } | undefined)?.integerValue ?? 0);
            cur.fields[t.fieldPath] = { integerValue: String(prev + Number(t.increment.integerValue)) };
          }
          docs.set(path, cur);
        } else {
          const path = w.update.name.replace(prefix, "");
          const cur = docs.get(path);
          const fields = w.updateMask ? { ...(cur?.fields ?? {}), ...pick(w.update.fields, w.updateMask.fieldPaths) } : w.update.fields;
          docs.set(path, { fields, updateTime: now });
        }
      }
      return json({ writeResults: body.writes.map(() => ({})) });
    }
    if (rest.startsWith(":runQuery") || /^\/.+:runQuery/.test(rest)) {
      const q = body.structuredQuery;
      const rows = select(rest.split(":runQuery")[0], q);
      const ord = q.orderBy as { field: { fieldPath: string }; direction: string }[] | undefined;
      if (ord?.length) {
        rows.sort((a, b) => {
          for (const o of ord) {
            const x = comparable(a.d.fields[o.field.fieldPath]), y = comparable(b.d.fields[o.field.fieldPath]);
            if (x === y) continue;
            const c = x === null ? -1 : y === null ? 1 : x! < y! ? -1 : 1;
            return o.direction === "DESCENDING" ? -c : c;
          }
          return 0;
        });
      }
      const out = q.limit ? rows.slice(0, q.limit) : rows;
      return json(out.length ? out.map(({ path }) => ({ document: doc(path) })) : [{ readTime: "now" }]);
    }
    if (rest.includes(":runAggregationQuery")) {
      calls.push("aggregate");
      const sq = body.structuredAggregationQuery;
      const rows = select(rest.split(":runAggregationQuery")[0], sq.structuredQuery).map((r) => [r.path, r.d] as const);
      const aggregateFields: Record<string, FsValue> = {};
      for (const a of sq.aggregations) {
        aggregateFields[a.alias] = { integerValue: String(a.sum ? rows.reduce((t, [, d]) => t + num(d.fields[a.sum.field.fieldPath]), 0) : rows.length) };
      }
      return json([{ result: { aggregateFields } }]);
    }
    if (rest.startsWith(":batchGet")) {
      calls.push("batchGet");
      return json(body.documents.map((n: string) => { const d = doc(n.replace(prefix, "")); return d ? { found: d } : { missing: n }; }));
    }
    // plain document reads
    const path = decodeURIComponent(rest.replace(/^\//, "").split("?")[0]);
    if (method === "GET") {
      const d = doc(path);
      return d ? json(d) : err(404, "NOT_FOUND", "not found");
    }
    return err(400, "INVALID_ARGUMENT", `unsupported ${method} ${rest}`);
  };

  // documents of one collection (top level, or under a parent document) that match the query's filters
  const select = (parentRaw: string, q: { from: { collectionId: string }[]; where?: { compositeFilter?: { filters: F[] } } & F }) => {
    const parent = parentRaw.replace(/^\//, "");
    const coll = q.from[0].collectionId;
    const prefix = parent ? `${parent}/${coll}/` : `${coll}/`;
    const depth = prefix.split("/").length;
    const filters = q.where?.compositeFilter?.filters ?? (q.where ? [q.where as F] : []);
    return [...docs.keys()].filter((p) => p.split("/").length === depth && p.startsWith(prefix)).map((p) => ({ path: p, d: docs.get(p)! })).filter(({ d }) => matches(d.fields, filters));
  };
  type F = { fieldFilter: { field: { fieldPath: string }; op: string; value: FsValue } };
  const num = (v: FsValue | undefined) => Number((v as { integerValue?: string; doubleValue?: number } | undefined)?.integerValue ?? (v as { doubleValue?: number } | undefined)?.doubleValue ?? 0);
  const comparable = (v: FsValue | undefined): number | string | boolean | null => {
    const x = v as Record<string, unknown> | undefined;
    if (!x) return null;
    if ("timestampValue" in x) return new Date(x.timestampValue as string).getTime();
    if ("integerValue" in x) return Number(x.integerValue);
    if ("doubleValue" in x) return Number(x.doubleValue);
    if ("stringValue" in x) return x.stringValue as string;
    if ("booleanValue" in x) return x.booleanValue as boolean;
    return null;
  };
  const matches = (fields: Record<string, FsValue>, filters: F[]) =>
    filters.every(({ fieldFilter: f }) => {
      const have = comparable(fields[f.field.fieldPath]);
      if (f.op === "IN") return ((f.value as { arrayValue: { values: FsValue[] } }).arrayValue.values ?? []).some((v) => comparable(v) === have);
      const want = comparable(f.value);
      if (f.op === "EQUAL") return have === want;
      if (f.op === "NOT_EQUAL") return have !== want;
      if (f.op === "ARRAY_CONTAINS") return ((fields[f.field.fieldPath] as { arrayValue?: { values?: FsValue[] } } | undefined)?.arrayValue?.values ?? []).some((v) => comparable(v) === want);
      if (have === null || want === null) return false;
      if (f.op === "GREATER_THAN") return have > want;
      if (f.op === "GREATER_THAN_OR_EQUAL") return have >= want;
      if (f.op === "LESS_THAN") return have < want;
      if (f.op === "LESS_THAN_OR_EQUAL") return have <= want;
      return false;
    });
  const pick = (fields: Record<string, FsValue>, keys: string[]) => Object.fromEntries(keys.filter((k) => k in fields).map((k) => [k, fields[k]]));
  const seed = (path: string, data: Record<string, unknown>) => docs.set(path, { fields: toFields(data), updateTime: new Date().toISOString() });
  const read = (path: string) => (docs.has(path) ? fromFields(docs.get(path)!.fields) : null);
  return { env, fetchImpl, seed, read, has: (p: string) => docs.has(p), calls, docs, paystackPaid, paystackLog };
};
