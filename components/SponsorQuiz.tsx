import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Heart, ImagePlus, Megaphone, ShieldCheck, Sparkles, Trophy, Users, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { Textarea } from "./Textarea";
import { AddFundsPanel } from "./AddFundsPanel";
import { useMe } from "../helpers/useMe";
import { formatNaira } from "../helpers/formatNaira";
import { compressImage } from "../helpers/compressImage";
import { MAX_SPONSOR_FUND_NAIRA, MIN_SPONSOR_FUND_NAIRA, SPONSOR_ADMIN_PERCENT, SPONSOR_POOL_PERCENT } from "../helpers/quizRules";
import { postSponsorRequest } from "../endpoints/sponsor/request_POST.schema";
import { postSponsorLogoUpload } from "../endpoints/sponsor/logo_upload_POST.schema";
import { getMySponsorships } from "../endpoints/sponsor/mine_GET.schema";
import { getAdminSponsors } from "../endpoints/admin/sponsors_GET.schema";
import { postAdminSponsor } from "../endpoints/admin/sponsor_POST.schema";
import styles from "./SponsorQuiz.module.css";

const statusBadge = (s: string) =>
  s === "approved" ? <Badge variant="success">Live</Badge> : s === "rejected" ? <Badge variant="destructive">Not approved</Badge> : <Badge variant="warning">Waiting for approval</Badge>;

// What a fund is split into: shown before anyone pays
const Split = ({ naira }: { naira: number }) => {
  const total = Number.isFinite(naira) && naira > 0 ? naira * 100 : 0;
  const keep = Math.floor((total * SPONSOR_ADMIN_PERCENT) / 100);
  return (
    <div className={styles.split}>
      <div className={`${styles.splitBox} ${styles.win}`}>Prizes for winners ({SPONSOR_POOL_PERCENT}%)<b>{formatNaira(total - keep)}</b></div>
      <div className={`${styles.splitBox} ${styles.keep}`}>Klassroot service fee ({SPONSOR_ADMIN_PERCENT}%)<b>{formatNaira(keep)}</b></div>
    </div>
  );
};

const useRefresh = () => {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["quiz"] });
    qc.invalidateQueries({ queryKey: ["sponsor"] });
    qc.invalidateQueries({ queryKey: ["me"] });
  };
};

// Picks a logo or picture, shrinks it and uploads it to storage. `key` is what the request sends; `preview` is shown on screen.
const useLogoUpload = () => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [key, setKey] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const pick = async (file: File) => {
    setUploading(true);
    try {
      const blob = await compressImage(file, 600, 0.88);
      const slot = await postSponsorLogoUpload({ sizeBytes: blob.size });
      const put = await fetch(slot.presignedUrl, { method: "PUT", headers: slot.headers, body: blob });
      if (!put.ok) throw new Error("The picture couldn't be uploaded. Check your connection and try again.");
      setKey(slot.photoKey);
      setPreview((old) => {
        if (old) URL.revokeObjectURL(old);
        return URL.createObjectURL(blob);
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not upload the picture");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  const clear = () => {
    setKey(null);
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
  };
  return { fileRef, key, preview, uploading, pick, clear };
};

const LogoField = ({ logo }: { logo: ReturnType<typeof useLogoUpload> }) => (
  <div className={styles.field}>
    <span className={styles.label}>Your logo or picture (optional, but it makes you shine)</span>
    <div className={styles.logoRow}>
      {logo.preview ? (
        <span className={styles.logoWrap}>
          <img className={styles.logoPreview} src={logo.preview} alt="Your logo" />
          <button type="button" className={styles.logoX} aria-label="Remove picture" onClick={logo.clear}><X size={12} /></button>
        </span>
      ) : (
        <span className={styles.logoEmpty}><ImagePlus size={22} /></span>
      )}
      <input ref={logo.fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => e.target.files?.[0] && logo.pick(e.target.files[0])} />
      <Button type="button" size="sm" variant="outline" disabled={logo.uploading} onClick={() => logo.fileRef.current?.click()}>
        <ImagePlus size={14} /> {logo.uploading ? "Uploading…" : logo.preview ? "Change picture" : "Add your logo"}
      </Button>
    </div>
  </div>
);

// How the sponsor will look to students, shown live while they fill in the form.
const SponsorPreview = ({ name, topic, logo }: { name: string; topic: string; logo: string | null }) => (
  <div className={styles.preview}>
    <span className={styles.previewTag}>How students will see you</span>
    <strong className={styles.previewTopic}>{topic.trim() || "Your quiz topic"}</strong>
    <span className={styles.previewBy}>
      {logo && <img className={styles.previewLogo} src={logo} alt="" />}
      Sponsored by <b>{name.trim() || "Your name or brand"}</b>
    </span>
  </div>
);

// Members: register as a sponsor and fund a quiz from the wallet.
export const SponsorPanel = () => {
  const { data: me } = useMe();
  const refresh = useRefresh();
  const [open, setOpen] = useState(false);
  const [needFunds, setNeedFunds] = useState(false);
  const [f, setF] = useState({ sponsorName: "", title: "", description: "", amount: "" });
  const logo = useLogoUpload();
  const mine = useQuery({ queryKey: ["sponsor", "mine"], queryFn: getMySponsorships, enabled: open, staleTime: 15 * 1000 });
  const amount = Number(f.amount);
  const valid = f.sponsorName.trim().length >= 2 && f.title.trim().length >= 3 && Number.isInteger(amount) && amount >= MIN_SPONSOR_FUND_NAIRA && amount <= MAX_SPONSOR_FUND_NAIRA;

  const send = useMutation({
    mutationFn: () => postSponsorRequest({ sponsorName: f.sponsorName, title: f.title, description: f.description, amountNaira: amount, logoKey: logo.key ?? undefined }),
    onSuccess: (r) => {
      toast.success(r.message);
      setF({ sponsorName: "", title: "", description: "", amount: "" });
      logo.clear();
      setNeedFunds(false);
      refresh();
    },
    onError: (e: Error) => {
      toast.error(e.message);
      if (e.message.startsWith("Insufficient Balance")) setNeedFunds(true);
    },
  });

  return (
    <Panel title="Sponsor a quiz">
      <div className={styles.hero}>
        <span className={styles.heroTag}><Sparkles size={13} /> Sponsors of Klassroot</span>
        <h3 className={styles.heroTitle}>Make your good deeds known.</h3>
        <p className={styles.heroText}>
          Somewhere in Nigeria, a student is one prize away from paying their fees, buying their books or starting their business.
          Fund a quiz and become the name they remember. Your brand, your story and your generosity, seen by every student who plays.
        </p>
        <div className={styles.perks}>
          <div className={styles.perk}><Users size={18} /><b>Seen by every player</b><span>Your name and logo sit right under the quiz topic and on the Quiz Arena home.</span></div>
          <div className={styles.perk}><Trophy size={18} /><b>{SPONSOR_POOL_PERCENT}% goes to winners</b><span>Your fund becomes real cash in the winners' wallets, with every kobo accounted for.</span></div>
          <div className={styles.perk}><Heart size={18} /><b>Free for students</b><span>Nobody pays to enter, so more young people play, learn and cheer your name.</span></div>
          <div className={styles.perk}><ShieldCheck size={18} /><b>Safe and refundable</b><span>Your money is held securely and returned in full if the quiz isn't approved or is cancelled.</span></div>
        </div>
        <Button className={styles.heroCta} onClick={() => setOpen(!open)}>
          <Megaphone size={16} /> {open ? "Close" : "Sponsor a quiz and be remembered"}
        </Button>
      </div>
      {open && (
        <div className={styles.form} style={{ marginTop: "var(--spacing-3)" }}>
          <div className={styles.field}>
            <span className={styles.label}>Your name or brand (shown to students)</span>
            <Input placeholder="e.g. Bright Future Foundation" maxLength={80} value={f.sponsorName} onChange={(e) => setF({ ...f, sponsorName: e.target.value })} />
          </div>
          <LogoField logo={logo} />
          <div className={styles.field}>
            <span className={styles.label}>Quiz topic</span>
            <Input placeholder="e.g. WAEC Mathematics Challenge" maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          </div>
          <div className={styles.field}>
            <span className={styles.label}>A short message to students (optional)</span>
            <Textarea rows={2} maxLength={500} placeholder="e.g. We believe every student deserves a chance. Play your best!" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          </div>
          <div className={styles.field}>
            <span className={styles.label}>Prize fund (₦{MIN_SPONSOR_FUND_NAIRA.toLocaleString("en-NG")} minimum)</span>
            <Input type="number" inputMode="numeric" placeholder="e.g. 100000" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          </div>
          <SponsorPreview name={f.sponsorName} topic={f.title} logo={logo.preview} />
          <Split naira={amount} />
          <p className={styles.muted}>
            Your balance: <b>{formatNaira(me?.balanceKobo ?? 0)}</b>. The fund is taken from your wallet now. If an admin does not approve the quiz, or it is cancelled, it is returned in full.
          </p>
          <Button
            disabled={!valid || send.isPending || logo.uploading}
            onClick={() =>
              window.confirm(`Fund "${f.title}" with ${formatNaira(amount * 100)} from your wallet?\n\n${SPONSOR_POOL_PERCENT}% goes to the winners and ${SPONSOR_ADMIN_PERCENT}% is Klassroot's fee.`) && send.mutate()
            }
          >
            {send.isPending ? "Funding…" : `Fund ${valid ? formatNaira(amount * 100) : "the quiz"} and inspire students`}
          </Button>
          {needFunds && <AddFundsPanel />}
          {mine.data && mine.data.items.length > 0 && (
            <div className={styles.list}>
              <span className={styles.label}>My sponsorships</span>
              {mine.data.items.map((s) => (
                <div key={s.id} className={styles.item}>
                  <div className={styles.itemHead}>
                    <p className={styles.itemTitle}>{s.title}</p>
                    {statusBadge(s.status)}
                  </div>
                  <span className={styles.muted}>As {s.sponsorName} · <span className={styles.money}>{formatNaira(s.amountKobo)}</span></span>
                  {s.adminNote && <span className={styles.muted}>Admin note: {s.adminNote}</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Panel>
  );
};

// Admin: approve or reject member requests, or set up a sponsored quiz for a member.
export const SponsorAdmin = () => {
  const refresh = useRefresh();
  const list = useQuery({ queryKey: ["sponsor", "admin"], queryFn: getAdminSponsors });
  const [f, setF] = useState({ email: "", sponsorName: "", title: "", description: "", amount: "" });
  const logo = useLogoUpload();
  const amount = Number(f.amount);
  const valid = /\S+@\S+\.\S+/.test(f.email) && f.sponsorName.trim().length >= 2 && f.title.trim().length >= 3 && Number.isInteger(amount) && amount >= MIN_SPONSOR_FUND_NAIRA && amount <= MAX_SPONSOR_FUND_NAIRA;

  const act = useMutation({
    mutationFn: postAdminSponsor,
    onSuccess: (r) => {
      toast.success(r.message);
      refresh();
      list.refetch();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const create = useMutation({
    mutationFn: () => postAdminSponsor({ action: "create", sponsorEmail: f.email, sponsorName: f.sponsorName, title: f.title, description: f.description, amountNaira: amount, logoKey: logo.key ?? undefined }),
    onSuccess: (r) => {
      toast.success(r.message);
      setF({ email: "", sponsorName: "", title: "", description: "", amount: "" });
      logo.clear();
      refresh();
      list.refetch();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Panel title="Sponsored quizzes">
      <p className={styles.muted}>
        Students enter free. The sponsor funds the prizes from their wallet and you keep {SPONSOR_ADMIN_PERCENT}% of the fund when the final is closed. The sponsor's name and picture appear under the quiz topic.
      </p>

      <div className={styles.list}>
        {(list.data?.items ?? []).length === 0 && <p className={styles.muted}>No sponsorship requests yet.</p>}
        {(list.data?.items ?? []).map((s) => (
          <div key={s.id} className={styles.item}>
            <div className={styles.itemHead}>
              <div className={styles.itemWho}>
                {s.logoUrl && <img className={styles.previewLogo} src={s.logoUrl} alt="" />}
                <div>
                  <p className={styles.itemTitle}>{s.title}</p>
                  <span className={styles.muted}>Sponsor: <b>{s.sponsorName}</b> · {s.memberName} ({s.memberEmail})</span>
                </div>
              </div>
              {statusBadge(s.status)}
            </div>
            <span className={styles.money}>{formatNaira(s.amountKobo)}</span>
            {s.description && <span className={styles.muted}>{s.description}</span>}
            {s.status === "pending" && (
              <div className={styles.row}>
                <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ action: "approve", sponsorshipId: s.id })}>Approve and go live</Button>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={act.isPending}
                  onClick={() => {
                    const note = window.prompt("Reason for the sponsor (optional). Their money is returned to their wallet.", "");
                    if (note !== null) act.mutate({ action: "reject", sponsorshipId: s.id, note });
                  }}
                >
                  Reject and refund
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className={styles.form} style={{ marginTop: "var(--spacing-4)" }}>
        <span className={styles.label}>Add a sponsored quiz for a member</span>
        <Input placeholder="Sponsor's registered email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <Input placeholder="Sponsor name shown to students" maxLength={80} value={f.sponsorName} onChange={(e) => setF({ ...f, sponsorName: e.target.value })} />
        <LogoField logo={logo} />
        <Input placeholder="Quiz topic" maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <Textarea rows={2} placeholder="Short description (optional)" maxLength={500} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        <Input type="number" inputMode="numeric" placeholder={`Prize fund in naira (min ${MIN_SPONSOR_FUND_NAIRA})`} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
        <Split naira={amount} />
        <Button disabled={!valid || create.isPending || logo.uploading} onClick={() => window.confirm(`Take ${formatNaira(amount * 100)} from ${f.email}'s wallet and create this sponsored quiz?`) && create.mutate()}>
          Create sponsored quiz
        </Button>
      </div>
    </Panel>
  );
};
