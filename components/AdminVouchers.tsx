import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./Select";
import { Skeleton } from "./Skeleton";
import { downloadCsv, toCsv } from "../helpers/csvExport";
import { formatNaira } from "../helpers/formatNaira";
import { MAX_ADMIN_BATCH, MAX_VOUCHER_KOBO, MIN_VOUCHER_KOBO, validVoucherAmount } from "../helpers/giftVouchers";
import { getAdminVouchers } from "../endpoints/admin/vouchers_GET.schema";
import { postAdminVouchersCreate } from "../endpoints/admin/vouchers_create_POST.schema";
import { postAdminVoucherCancel } from "../endpoints/admin/voucher_cancel_POST.schema";
import styles from "./AdminVouchers.module.css";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric" });
const variant = { active: "success", redeemed: "secondary", cancelled: "warning", expired: "warning" } as const;

// Admin: make batches of vouchers to sell or hand out, see every voucher, and cancel unused ones.
export const AdminVouchers = () => {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<"all" | "active" | "redeemed" | "cancelled" | "expired">("all");
  const [q, setQ] = useState("");
  const [count, setCount] = useState("10");
  const [amount, setAmount] = useState("");
  const [label, setLabel] = useState("");
  const [months, setMonths] = useState("12");
  const [message, setMessage] = useState("");

  const list = useQuery({ queryKey: ["admin", "vouchers", filter, q], queryFn: () => getAdminVouchers({ filter, q }), staleTime: 10 * 1000 });

  const create = useMutation({
    mutationFn: postAdminVouchersCreate,
    onSuccess: (r) => {
      toast.success(`${r.codes.length} vouchers created. Your file is downloading.`);
      downloadCsv(`klassroot-vouchers-${r.label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.csv`, toCsv(["Code", "Value (NGN)", "Batch"], r.codes.map((c) => [c, r.amountKobo / 100, r.label])));
      qc.invalidateQueries({ queryKey: ["admin", "vouchers"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cancel = useMutation({
    mutationFn: postAdminVoucherCancel,
    onSuccess: (r) => {
      toast.success(r.refundedKobo ? `Cancelled. ${formatNaira(r.refundedKobo)} returned to the buyer.` : "Cancelled");
      qc.invalidateQueries({ queryKey: ["admin", "vouchers"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const kobo = Math.round(Number(amount) * 100);
  const n = Math.floor(Number(count));
  const canCreate = validVoucherAmount(kobo) && n >= 1 && n <= MAX_ADMIN_BATCH && label.trim().length >= 2;

  const exportList = () => {
    if (!list.data) return;
    downloadCsv(
      "klassroot-vouchers.csv",
      toCsv(
        ["Code", "Value (NGN)", "Status", "From", "Created", "Expires", "Redeemed by", "Redeemed on"],
        list.data.items.map((v) => [v.code, v.amountKobo / 100, v.status, v.source, day(v.createdAt), day(v.expiresAt), v.redeemedBy ?? "", v.redeemedAt ? day(v.redeemedAt) : ""]),
      ),
    );
  };

  return (
    <div className={styles.stack}>
      <Panel title="Gift vouchers">
        {!list.data ? (
          <Skeleton style={{ height: 60 }} />
        ) : (
          <div className={styles.stats}>
            <div className={styles.stat}>
              <span className={styles.muted}>Unused, still valid</span>
              <span className={styles.statValue}>{formatNaira(list.data.summary.outstandingKobo)}</span>
              <span className={styles.muted}>{list.data.summary.outstandingCount} vouchers you may have to honour</span>
            </div>
            <div className={styles.stat}>
              <span className={styles.muted}>Redeemed so far</span>
              <span className={styles.statValue}>{formatNaira(list.data.summary.redeemedKobo)}</span>
              <span className={styles.muted}>{list.data.summary.redeemedCount} vouchers</span>
            </div>
          </div>
        )}
      </Panel>

      <Panel title="Create a batch">
        <div className={styles.col}>
          <p className={styles.muted}>For schools, companies or promotions. Nothing is taken from anyone's wallet; the money is added to a wallet when a code is redeemed. You get a spreadsheet of the codes.</p>
          <div className={styles.row}>
            <Input type="number" min={1} max={MAX_ADMIN_BATCH} value={count} onChange={(e) => setCount(e.target.value)} aria-label="How many" style={{ maxWidth: 100 }} />
            <span className={styles.muted}>vouchers of ₦</span>
            <Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`${MIN_VOUCHER_KOBO / 100} to ${MAX_VOUCHER_KOBO / 100}`} aria-label="Value in Naira" style={{ maxWidth: 160 }} />
            <span className={styles.muted}>valid for</span>
            <Select value={months} onValueChange={setMonths}>
              <SelectTrigger aria-label="Valid for" style={{ minWidth: 120 }}><SelectValue /></SelectTrigger>
              <SelectContent>
                {[3, 6, 12, 24].map((m) => <SelectItem key={m} value={String(m)}>{m} months</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} placeholder="Batch name, e.g. Greenfield School, Nov 2026" aria-label="Batch name" />
          <Input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={200} placeholder="Message shown to the person who redeems it (optional)" aria-label="Message" />
          <div className={styles.row}>
            <Button
              disabled={!canCreate || create.isPending}
              onClick={() => create.mutate({ count: n, amountKobo: kobo, label, validMonths: Number(months), message })}
            >
              {create.isPending ? "Creating…" : canCreate ? `Create ${n} (${formatNaira(n * kobo)} in all)` : "Create batch"}
            </Button>
          </div>
        </div>
      </Panel>

      <Panel title="All vouchers">
        <div className={styles.col}>
          <div className={styles.row}>
            <Select value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
              <SelectTrigger aria-label="Show" style={{ minWidth: 140 }}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="active">Unused</SelectItem>
                <SelectItem value="redeemed">Redeemed</SelectItem>
                <SelectItem value="expired">Expired</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search code, email or batch" aria-label="Search" style={{ maxWidth: 260 }} />
            <Button size="sm" variant="outline" disabled={!list.data || list.data.items.length === 0} onClick={exportList}><Download size={14} /> Export</Button>
          </div>
          {!list.data ? (
            <Skeleton style={{ height: 80 }} />
          ) : list.data.items.length === 0 ? (
            <p className={styles.muted}>No vouchers match.</p>
          ) : (
            <ul className={styles.list}>
              {list.data.items.map((v) => (
                <li key={v.id} className={styles.item}>
                  <div>
                    <div className={styles.mono}>{v.code}</div>
                    <div className={styles.muted}>
                      {formatNaira(v.amountKobo)} · {v.source} · {day(v.createdAt)}
                      {v.redeemedBy ? ` · redeemed by ${v.redeemedBy}` : ""}
                    </div>
                  </div>
                  <div className={styles.row}>
                    <Badge variant={variant[v.status]}>{v.status === "active" ? "Unused" : v.status}</Badge>
                    {(v.status === "active" || v.status === "expired") && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={cancel.isPending}
                        onClick={() => window.confirm(`Cancel ${v.code}?${v.issuedByAdmin ? "" : " The buyer gets their money back."}`) && cancel.mutate({ id: v.id })}
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Panel>
    </div>
  );
};
