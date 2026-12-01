// Numeric IDs for new records. The pages and endpoints use whole-number IDs, so Firestore's automatic text IDs can't be used for them.
// Each counter lives at counters/{name} with { next: number }. The data import sets `next` above the biggest existing ID.
// Call inside a transaction: the counter is read, then written back one higher, so two requests can never get the same number.
import type { Tx } from "./firestore";

export async function nextNumericId(tx: Tx, name: string): Promise<number> {
  const cur = await tx.get<{ next: number }>(`counters/${name}`);
  const id = cur?.data.next ?? 1;
  tx.write({ type: "set", path: `counters/${name}`, data: { next: id + 1 } });
  return id;
}
