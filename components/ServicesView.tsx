import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { Skeleton } from "./Skeleton";
import { Textarea } from "./Textarea";
import { useDebounce } from "../helpers/useDebounce";
import { formatNaira } from "../helpers/formatNaira";
import { formatHours } from "../helpers/jobRules";
import { MAX_SERVICE_HOURS, MAX_SERVICE_KOBO, MIN_SERVICE_KOBO, SERVICE_CATEGORIES, SERVICE_FEE_PERCENT, splitServicePrice } from "../helpers/serviceRules";
import { getServices, type ServiceCard } from "../endpoints/services/list_GET.schema";
import { postServiceCreate } from "../endpoints/services/create_POST.schema";
import { postServiceAct } from "../endpoints/services/act_POST.schema";
import styles from "./Jobs.module.css";

type Props = { mode: "browse" | "offer"; onHired: (jobId: number) => void };

const ServiceItem = ({ s, onHired }: { s: ServiceCard; onHired: (jobId: number) => void }) => {
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const act = useMutation({
    mutationFn: postServiceAct,
    onSuccess: (r, v) => {
      qc.invalidateQueries({ queryKey: ["services"] });
      qc.invalidateQueries({ queryKey: ["jobs"] });
      qc.invalidateQueries({ queryKey: ["wallet"] });
      if (v.action === "hire" && r.jobId) {
        toast.success("Hired. Your payment is held safely by Klassroot until you approve the work.");
        onHired(r.jobId);
      }
    },
    onError: (e: Error) => { setConfirming(false); toast.error(e.message); },
  });
  return (
    <div className={styles.card}>
      <div className={styles.row}>
        <Badge variant="secondary">{s.category}</Badge>
        {!s.active && <Badge variant="warning">Paused</Badge>}
        <span className={styles.spacer} />
        <span className={styles.price}>{formatNaira(s.priceKobo)}</span>
      </div>
      <h4 className={styles.title}>{s.title}</h4>
      <span className={styles.muted}>{s.description}</span>
      <span className={styles.muted}>By {s.providerName} · delivered in {formatHours(s.deliveryHours)}</span>
      <div className={styles.row}>
        {s.isMine ? (
          <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ action: s.active ? "pause" : "resume", serviceId: s.id })}>
            {s.active ? "Pause" : "Resume"}
          </Button>
        ) : confirming ? (
          <>
            <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ action: "hire", serviceId: s.id })}>
              {act.isPending ? "Hiring…" : `Pay ${formatNaira(s.priceKobo)} into escrow`}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>Cancel</Button>
          </>
        ) : (
          <Button size="sm" onClick={() => setConfirming(true)}>Hire</Button>
        )}
      </div>
    </div>
  );
};

export const ServicesView = ({ mode, onHired }: Props) => {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [category, setCategory] = useState("");
  const q = useDebounce(text, 350);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [cat, setCat] = useState<(typeof SERVICE_CATEGORIES)[number]>(SERVICE_CATEGORIES[0]);
  const [price, setPrice] = useState("");
  const [hours, setHours] = useState("");

  const kobo = Math.round(Number(price || "0") * 100);
  const valid = Number.isFinite(kobo) && kobo >= MIN_SERVICE_KOBO && kobo <= MAX_SERVICE_KOBO;
  const split = valid ? splitServicePrice(kobo) : null;

  const list = useQuery({
    queryKey: ["services", mode, category, q],
    queryFn: () => getServices({ scope: mode === "offer" ? "mine" : "browse", category: category || undefined, q: q || undefined }),
  });

  const create = useMutation({
    mutationFn: postServiceCreate,
    onSuccess: () => {
      toast.success("Your service is live. People can now hire you.");
      setTitle(""); setDescription(""); setPrice(""); setHours("");
      qc.invalidateQueries({ queryKey: ["services"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <>
      {mode === "offer" && (
        <div className={`${styles.card} ${styles.form}`}>
          <strong>Offer a service</strong>
          <span className={styles.muted}>
            Say what you can do and your price. When someone hires you, Klassroot holds their payment in escrow. After they approve your work you receive
            {" "}{100 - SERVICE_FEE_PERCENT}% and Klassroot keeps {SERVICE_FEE_PERCENT}%.
          </span>
          <Input placeholder="Title, e.g. I will type your project into Word" maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} />
          <select className={styles.select} value={cat} onChange={(e) => setCat(e.target.value as (typeof SERVICE_CATEGORIES)[number])} aria-label="Category">
            {SERVICE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <Textarea rows={5} maxLength={3000} placeholder="Describe what you will do, what the buyer gets and what you need from them. Do not put phone numbers or emails here." value={description} onChange={(e) => setDescription(e.target.value)} />
          <div className={styles.row}>
            <div className={styles.grow}>
              <div className={styles.label}>Your price (₦)</div>
              <Input type="number" inputMode="decimal" placeholder="e.g. 5000" value={price} onChange={(e) => setPrice(e.target.value)} />
            </div>
            <div className={styles.grow}>
              <div className={styles.label}>Delivery time (hours)</div>
              <Input type="number" inputMode="numeric" placeholder="e.g. 48" value={hours} onChange={(e) => setHours(e.target.value)} />
            </div>
          </div>
          {split && (
            <div className={styles.money}>
              <div className={styles.moneyBox}><span className={styles.muted}>Buyer pays</span><b>{formatNaira(kobo)}</b></div>
              <div className={styles.moneyBox}><span className={styles.muted}>You receive</span><b>{formatNaira(split.workerKobo)}</b></div>
              <div className={styles.moneyBox}><span className={styles.muted}>Klassroot fee ({SERVICE_FEE_PERCENT}%)</span><b>{formatNaira(split.feeKobo)}</b></div>
            </div>
          )}
          <div>
            <Button
              disabled={create.isPending}
              onClick={() => {
                if (!valid) return toast.error("Enter a price between ₦500 and ₦500,000");
                const h = Math.round(Number(hours));
                if (!Number.isFinite(h) || h < 1 || h > MAX_SERVICE_HOURS) return toast.error("Delivery time must be between 1 and 720 hours");
                create.mutate({ title, description, category: cat, priceKobo: kobo, deliveryHours: h });
              }}
            >
              <Send size={14} /> {create.isPending ? "Posting…" : "Post my service"}
            </Button>
          </div>
          <strong>My services</strong>
        </div>
      )}

      {mode === "browse" && (
        <div className={styles.filters}>
          <Input className={styles.grow} placeholder="Search services" value={text} onChange={(e) => setText(e.target.value)} />
          <select className={styles.select} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
            <option value="">All categories</option>
            {SERVICE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      )}

      {list.isLoading && <Skeleton style={{ height: 120 }} />}
      {list.error && <div className={styles.alert}>{(list.error as Error).message}</div>}
      {list.data && list.data.services.length === 0 && (
        <div className={styles.card}><span className={styles.muted}>{mode === "offer" ? "You haven't offered a service yet." : "No services yet. Check again soon, or offer your own."}</span></div>
      )}
      <div className={styles.list}>
        {list.data?.services.map((s) => <ServiceItem key={s.id} s={s} onHired={onHired} />)}
      </div>
    </>
  );
};
