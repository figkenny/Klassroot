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

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = init?.body && typeof init.body === "string" ? JSON.parse(init.body) : init?.body instanceof URLSearchParams ? init.body : undefined;
    if (url === "https://oauth2.googleapis.com/token") {
      calls.push("token");
      return json({ access_token: "fake-token", expires_in: 3600 });
    }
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
    if (rest.startsWith(":runQuery")) {
      const q = body.structuredQuery;
      const coll = q.from[0].collectionId;
      const filters = q.where?.compositeFilter?.filters ?? (q.where ? [q.where] : []);
      let out = [...docs.keys()]
        .filter((p) => p.split("/").length === 2 && p.startsWith(`${coll}/`))
        .map((p) => ({ path: p, d: docs.get(p)! }))
        .filter(({ d }) =>
          filters.every((f: { fieldFilter: { field: { fieldPath: string }; op: string; value: FsValue } }) => {
            const have = JSON.stringify(d.fields[f.fieldFilter.field.fieldPath]);
            return f.fieldFilter.op === "EQUAL" && have === JSON.stringify(f.fieldFilter.value);
          })
        );
      if (q.limit) out = out.slice(0, q.limit);
      return json(out.length ? out.map(({ path }) => ({ document: doc(path) })) : [{ readTime: "now" }]);
    }
    // plain document reads
    const path = decodeURIComponent(rest.replace(/^\//, "").split("?")[0]);
    if (method === "GET") {
      const d = doc(path);
      return d ? json(d) : err(404, "NOT_FOUND", "not found");
    }
    return err(400, "INVALID_ARGUMENT", `unsupported ${method} ${rest}`);
  };

  const pick = (fields: Record<string, FsValue>, keys: string[]) => Object.fromEntries(keys.filter((k) => k in fields).map((k) => [k, fields[k]]));
  const seed = (path: string, data: Record<string, unknown>) => docs.set(path, { fields: toFields(data), updateTime: new Date().toISOString() });
  const read = (path: string) => (docs.has(path) ? fromFields(docs.get(path)!.fields) : null);
  return { env, fetchImpl, seed, read, has: (p: string) => docs.has(p), calls, docs };
};
