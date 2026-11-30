import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Copy, Gift, ImageDown, MessageCircle, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { GiftCardArt } from "./GiftCardArt";
import { GiftCashout } from "./GiftCashout";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { useMe } from "../helpers/useMe";
import { formatNaira } from "../helpers/formatNaira";
import { shareOrDownloadGiftCard } from "../helpers/giftCardImage";
import { MAX_PER_PURCHASE, MAX_VOUCHER_KOBO, MIN_VOUCHER_KOBO, VOUCHER_FEE_PERCENT, VOUCHER_PRESETS_KOBO, normalizeCode, validVoucherAmount, voucherFeeKobo } from "../helpers/giftVouchers";
import type { VoucherView } from "../helpers/voucherTypes";
import { getMyVouchers } from "../endpoints/voucher/mine_GET.schema";
import { postVoucherBuy } from "../endpoints/voucher/buy_POST.schema";
import { postVoucherRedeem } from "../endpoints/voucher/redeem_POST.schema";
import { postVoucherCancel } from "../endpoints/voucher/cancel_POST.schema";
import styles from "./GiftVouchers.module.css";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric" });

const shareText = (v: VoucherView) =>
  `🎁 A Klassroot gift voucher worth ${formatNaira(v.amountKobo)}${v.message ? ` - "${v.message}"` : ""}\nCode: ${v.code}\nRedeem it at ${window.location.origin}/?tab=gifts&code=${encodeURIComponent(v.code)} (Wallet > Gifts)`;

const copy = async (text: string, done: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error("Couldn't copy. Please select and copy it by hand.");
  }
};

const shareCardImage = async (v: VoucherView) => {
  try {
    const r = await shareOrDownloadGiftCard({ amountKobo: v.amountKobo, code: v.code, recipientName: v.recipientName, message: v.message }, shareText(v));
    if (r === "downloaded") toast.success("Card image saved. Send it with the code to your friend.");
  } catch {
    toast.error("Couldn't create the card image. Please try again.");
  }
};

// Gifts: redeem a code, buy vouchers for friends, and see the vouchers you bought.
export const GiftVouchers = () => {
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const { data: me } = useMe();
  const mine = useQuery({ queryKey: ["voucher", "mine"], queryFn: getMyVouchers, staleTime: 15 * 1000 });

  const [code, setCode] = useState(params.get("code") ?? "");
  const [amount, setAmount] = useState("");
  const [qty, setQty] = useState("1");
  const [recipient, setRecipient] = useState("");
  const [message, setMessage] = useState("");
  const [fresh, setFresh] = useState<VoucherView[]>([]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["voucher"] });
    qc.invalidateQueries({ queryKey: ["me"] });
    qc.invalidateQueries({ queryKey: ["wallet"] });
  };

  const redeem = useMutation({
    mutationFn: postVoucherRedeem,
    onSuccess: (r) => {
      toast.success(`${formatNaira(r.amountKobo)} added to your balance${r.fromName ? `, a gift from ${r.fromName}` : ""}`);
      setCode("");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const buy = useMutation({
    mutationFn: postVoucherBuy,
    onSuccess: (r) => {
      toast.success(r.vouchers.length === 1 ? "Voucher ready to share" : `${r.vouchers.length} vouchers ready to share`);
      setFresh(r.vouchers);
      setMessage("");
      setRecipient("");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cancel = useMutation({
    mutationFn: postVoucherCancel,
    onSuccess: (r) => {
      toast.success(`${formatNaira(r.refundedKobo)} returned to your balance`);
      setFresh([]);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const kobo = Math.round(Number(amount) * 100);
  const quantity = Math.min(MAX_PER_PURCHASE, Math.max(1, Math.floor(Number(qty) || 1)));
  const fee = validVoucherAmount(kobo) ? voucherFeeKobo(kobo) : 0;
  const total = (kobo + fee) * quantity;
  const canBuy = validVoucherAmount(kobo) && total <= (me?.balanceKobo ?? 0);

  const onRedeem = () => {
    const c = normalizeCode(code);
    if (!c) return toast.error("That doesn't look like a Klassroot voucher code. It looks like KLAS-ABCD-EFGH-JKLM.");
    redeem.mutate({ code: c });
  };

  const renderCard = (v: VoucherView) => (
    <li key={v.id} className={styles.item}>
      <GiftCardArt
        amountKobo={v.amountKobo}
        code={v.code}
        recipientName={v.recipientName}
        message={v.message}
        dim={v.status !== "active"}
        footer={`Bought ${day(v.createdAt)} · valid until ${day(v.expiresAt)}`}
        badge={
          <Badge variant={v.status === "active" ? "success" : v.status === "redeemed" ? "secondary" : "warning"}>
            {v.status === "redeemed" ? `Redeemed${v.redeemedByName ? ` by ${v.redeemedByName}` : ""}` : v.status === "cancelled" ? "Cancelled" : v.status === "expired" ? "Expired" : "Not used yet"}
          </Badge>
        }
      />
      {(v.status === "active" || v.status === "expired") && (
        <div className={styles.cardActions}>
          {v.status === "active" && (
            <>
              <Button size="sm" variant="secondary" onClick={() => copy(v.code, "Code copied")}><Copy size={14} /> Copy code</Button>
              <Button size="sm" variant="secondary" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(shareText(v))}`, "_blank", "noopener")}>
                <MessageCircle size={14} /> Share on WhatsApp
              </Button>
              <Button size="sm" variant="secondary" onClick={() => shareCardImage(v)}>
                <ImageDown size={14} /> Share card image
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant="outline"
            disabled={cancel.isPending}
            onClick={() => window.confirm(`Cancel this voucher and put ${formatNaira(v.amountKobo)} back in your balance? The code will stop working. The gifting fee is not refunded.`) && cancel.mutate({ id: v.id })}
          >
            <Undo2 size={14} /> Cancel and get the value back
          </Button>
        </div>
      )}
    </li>
  );

  return (
    <div className={styles.stack}>
      <Panel title="Redeem a voucher" icon={Gift} tone="gold" description="Have a code? Enter it to add the money to your balance.">
        <div className={styles.col}>
          <p className={styles.muted}>Got a Klassroot gift code? Enter it to add the money to your balance. You can spend it on classes and courses, and withdraw whatever you haven't spent.</p>
          <div className={styles.row}>
            <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="KLAS-XXXX-XXXX-XXXX" aria-label="Voucher code" autoCapitalize="characters" style={{ maxWidth: 280 }} />
            <Button disabled={redeem.isPending || code.trim().length < 8} onClick={onRedeem}>{redeem.isPending ? "Checking…" : "Redeem"}</Button>
          </div>
        </div>
      </Panel>

      <GiftCashout cashableKobo={mine.data?.cashableKobo ?? 0} />

      <Panel title="Give a gift voucher" icon={MessageCircle} tone="green" description="Buy a voucher and share the code with a friend.">
        <div className={styles.col}>
          <p className={styles.muted}>
            Pay from your balance (now {formatNaira(me?.balanceKobo ?? 0)}) and get a code to send to a friend or family member. Each voucher is worth {formatNaira(MIN_VOUCHER_KOBO)} to {formatNaira(MAX_VOUCHER_KOBO)} and is valid for 12 months.
            A {VOUCHER_FEE_PERCENT}% gifting fee is added to the price; your friend gets the full value. If a voucher isn't used, you can cancel it any time and get its value back (the fee is not refunded).
          </p>
          <GiftCardArt
            amountKobo={validVoucherAmount(kobo) ? kobo : 0}
            recipientName={recipient.trim() || null}
            message={message.trim() || null}
            footer="Live preview. Your code appears here after you buy."
          />
          <div className={styles.row}>
            {VOUCHER_PRESETS_KOBO.map((k) => (
              <Button key={k} size="sm" variant={kobo === k ? "primary" : "outline"} onClick={() => setAmount(String(k / 100))}>{formatNaira(k)}</Button>
            ))}
          </div>
          <div className={styles.row}>
            <Input type="number" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount in Naira" aria-label="Amount in Naira" style={{ maxWidth: 200 }} />
            <Input type="number" inputMode="numeric" min={1} max={MAX_PER_PURCHASE} value={qty} onChange={(e) => setQty(e.target.value)} aria-label="How many vouchers" style={{ maxWidth: 90 }} />
            <span className={styles.muted}>{quantity === 1 ? "voucher" : "vouchers"}</span>
          </div>
          <Input value={recipient} onChange={(e) => setRecipient(e.target.value)} maxLength={60} placeholder="Who is it for? (optional)" aria-label="Who is it for" />
          <Input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={200} placeholder="A short message (optional)" aria-label="Message" />
          {fee > 0 && (
            <p className={styles.muted}>
              {formatNaira(kobo)} + {formatNaira(fee)} fee{quantity > 1 ? ` each, x${quantity}` : ""} = <strong>{formatNaira(total)}</strong> from your balance.
            </p>
          )}
          {validVoucherAmount(kobo) && total > (me?.balanceKobo ?? 0) && <p className={styles.muted}>This needs {formatNaira(total)} but your balance is {formatNaira(me?.balanceKobo ?? 0)}. Add funds in Wallet first.</p>}
          <div className={styles.row}>
            <Button
              disabled={!canBuy || buy.isPending}
              onClick={() => buy.mutate({ amountKobo: kobo, quantity, message, recipientName: recipient })}
            >
              <Gift size={16} /> {buy.isPending ? "Creating…" : validVoucherAmount(kobo) ? `Buy for ${formatNaira(total)}` : "Buy voucher"}
            </Button>
          </div>
          {fresh.length > 0 && <ul className={styles.list}>{fresh.map(renderCard)}</ul>}
        </div>
      </Panel>

      <Panel title="Vouchers you bought">
        {!mine.data ? (
          <Skeleton style={{ height: 80 }} />
        ) : mine.data.bought.length === 0 ? (
          <p className={styles.muted}>You haven't bought any vouchers yet.</p>
        ) : (
          <ul className={styles.list}>{mine.data.bought.map(renderCard)}</ul>
        )}
      </Panel>

      {mine.data && mine.data.received.length > 0 && (
        <Panel title="Gifts you received">
          <ul className={styles.list}>
            {mine.data.received.map((g) => (
              <li key={g.id} className={styles.row}>
                <strong>{formatNaira(g.amountKobo)}</strong>
                <span className={styles.muted}>from {g.fromName || "Klassroot"} · {day(g.redeemedAt)}{g.message ? ` · "${g.message}"` : ""}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
};
