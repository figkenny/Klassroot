// Moves everyone's password into Firebase Auth, so login fits the Cloudflare Free plan.
// Reads the old bcrypt hashes from Firestore (userSecrets), sends them to Firebase Auth (which understands bcrypt,
// so nobody has to reset anything), then replaces the stored hash with the marker "fbauth:".
// Safe to run again: people already moved are skipped.
//   npx tsx firebase/migrate/authImport.ts            (dry run: only counts)
//   npx tsx firebase/migrate/authImport.ts --write
import { Firestore, getAccessToken, type FirebaseEnv } from "../firestore";
import { C } from "../collections";
import { FB_MARKER, authUid } from "../passwords";

const b64url = (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function importPasswords(env: FirebaseEnv, opts: { write: boolean; fetchImpl?: typeof fetch; log?: (s: string) => void }) {
  const log = opts.log ?? console.log;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const fs = new Firestore(env, fetchImpl);
  const secrets = await fs.query<{ passwordHash: string }>(C.userSecrets, { limit: 50_000 });
  const todo = secrets.filter((s) => typeof s.data.passwordHash === "string" && !s.data.passwordHash.startsWith(FB_MARKER));
  const bad: string[] = [];
  const rows: { path: string; localId: string; email: string; hash: string }[] = [];
  const seen = new Set<string>();
  for (const s of todo) {
    const id = s.path.split("/").pop()!;
    const user = await fs.get<{ email: string }>(`${C.users}/${id}`);
    const email = user?.data.email?.trim().toLowerCase();
    if (!email) { bad.push(`user ${id}: no email`); continue; }
    if (!/^\$2[abxy]\$/.test(s.data.passwordHash)) { bad.push(`user ${id}: password is not a bcrypt hash`); continue; }
    if (seen.has(email)) { bad.push(`user ${id}: email used twice`); continue; }
    seen.add(email);
    rows.push({ path: s.path, localId: await authUid(email), email, hash: s.data.passwordHash });
  }
  log(`${secrets.length} passwords found, ${secrets.length - todo.length} already moved, ${rows.length} to move, ${bad.length} problems`);
  bad.forEach((b) => log(`  problem: ${b}`));
  if (!opts.write) { log("Dry run: nothing changed."); return { moved: 0, failed: bad.length, planned: rows.length }; }

  const token = await getAccessToken(env, fetchImpl, "https://www.googleapis.com/auth/cloud-platform");
  let moved = 0, failed = bad.length;
  for (let i = 0; i < rows.length; i += 200) {
    const part = rows.slice(i, i + 200);
    const res = await fetchImpl(`https://identitytoolkit.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/accounts:batchCreate`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ hashAlgorithm: "BCRYPT", users: part.map((r) => ({ localId: r.localId, email: r.email, emailVerified: true, passwordHash: b64url(r.hash) })) }),
    });
    const out = (await res.json().catch(() => ({}))) as { error?: unknown; errors?: { index: number; message: string }[] };
    if (!res.ok) throw new Error(`Firebase Auth refused the batch: ${JSON.stringify(out.error ?? out).slice(0, 300)} (is Authentication turned on?)`);
    const errs = new Map((out.errors ?? []).map((e) => [e.index, e.message]));
    for (let k = 0; k < part.length; k++) {
      const msg = errs.get(k);
      if (msg && !/DUPLICATE_LOCAL_ID/.test(msg)) { failed++; log(`  not moved ${part[k].path}: ${msg}`); continue; }
      await fs.set(part[k].path, { passwordHash: FB_MARKER });
      moved++;
    }
    log(`moved ${moved}/${rows.length}`);
  }
  log(failed ? `Done with ${failed} problem(s) listed above.` : "All passwords moved.");
  return { moved, failed, planned: rows.length };
}

if (process.argv[1]?.endsWith("authImport.ts")) {
  const key = process.env.KEY;
  if (!key) throw new Error("Set KEY to the service account JSON");
  const j = JSON.parse(key);
  importPasswords({ FIREBASE_PROJECT_ID: j.project_id, FIREBASE_CLIENT_EMAIL: j.client_email, FIREBASE_PRIVATE_KEY: j.private_key }, { write: process.argv.includes("--write") })
    .then((r) => process.exit(r.failed ? 1 : 0))
    .catch((e) => { console.error(e); process.exit(1); });
}
