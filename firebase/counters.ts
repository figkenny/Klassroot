// Numeric IDs for new records. The pages and endpoints use whole-number IDs, so Firestore's automatic text IDs can't be used for them.
// Each counter lives at counters/{name} with { next: number }. The data import sets `next` above the biggest existing ID.
// Call inside a transaction: the counter is read, then written back one higher, so two requests can never get the same number.
// Asking twice for the same counter in one transaction (for example two vouchers) gives consecutive numbers.
import type { Tx } from "./firestore";

const pending = new WeakMap<Tx, Map<string, number>>();

export async function nextNumericId(tx: Tx, name: string): Promise<number> {
  let m = pending.get(tx);
  if (!m) pending.set(tx, (m = new Map()));
  let id = m.get(name);
  if (id === undefined) id = (await tx.get<{ next: number }>(`counters/${name}`))?.data.next ?? 1;
  m.set(name, id + 1);
  tx.write({ type: "set", path: `counters/${name}`, data: { next: id + 1 } });
  return id;
}
