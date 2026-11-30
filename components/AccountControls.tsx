import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./Select";
import { Textarea } from "./Textarea";
import { SUSPENSION_PRESETS, untilFromDays, validSuspensionEnd, type AccountState } from "../helpers/accountStatus";
import { postUserStatus } from "../endpoints/admin/user_status_POST.schema";
import styles from "./AccountControls.module.css";

export type AccountStatusInfo = {
  state: AccountState;
  suspendedUntil: string | null;
  suspensionReason?: string | null;
  removedAt?: string | null;
};

const fmt = (iso: string) => new Date(iso).toLocaleString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

export const AccountStateBadge = ({ state, until }: { state: AccountState; until?: string | null }) => {
  if (state === "removed") return <Badge variant="destructive">Removed</Badge>;
  if (state === "suspended") return <Badge variant="warning">Suspended{until ? ` until ${new Date(until).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short" })}` : ""}</Badge>;
  return null;
};

// Admin: suspend an account for a chosen time, lift a suspension, or remove the account for good.
export const AccountControls = ({ userId, name, email, status, onChanged }: { userId: number; name: string; email: string; status: AccountStatusInfo; onChanged?: () => void }) => {
  const qc = useQueryClient();
  const [days, setDays] = useState("7");
  const [customUntil, setCustomUntil] = useState("");
  const [reason, setReason] = useState("");
  const [removeReason, setRemoveReason] = useState("");
  const [confirmEmail, setConfirmEmail] = useState("");
  const [showRemove, setShowRemove] = useState(false);

  const act = useMutation({
    mutationFn: postUserStatus,
    onSuccess: (r) => {
      toast.success(r.state === "removed" ? `${name}'s account was removed` : r.state === "suspended" ? `${name} is suspended` : `${name}'s suspension was lifted`);
      setReason("");
      setRemoveReason("");
      setConfirmEmail("");
      setShowRemove(false);
      qc.invalidateQueries({ queryKey: ["admin"] });
      onChanged?.();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (status.state === "removed") {
    return (
      <div className={styles.box}>
        <AccountStateBadge state="removed" />
        <span className={styles.muted}>This account was permanently removed{status.removedAt ? ` on ${fmt(status.removedAt)}` : ""}. The person is signed out, can't sign in or sign up again with this email, and their name and photo are cleared. Money records are kept.</span>
      </div>
    );
  }

  const suspend = () => {
    const until = days === "custom" ? (customUntil ? new Date(customUntil) : null) : untilFromDays(Number(days));
    if (!until || !validSuspensionEnd(until)) return toast.error("Choose an end time in the future (up to 2 years).");
    if (!window.confirm(`Suspend ${name} until ${fmt(until.toISOString())}? They will be signed out right away.`)) return;
    act.mutate({ action: "suspend", userId, until: until.toISOString(), reason });
  };

  return (
    <div className={styles.box}>
      {status.state === "suspended" ? (
        <>
          <div className={styles.row}>
            <AccountStateBadge state="suspended" until={status.suspendedUntil} />
            <span className={styles.muted}>until {status.suspendedUntil ? fmt(status.suspendedUntil) : "-"} (Nigeria time)</span>
          </div>
          {status.suspensionReason && <span className={styles.muted}>Reason: {status.suspensionReason}</span>}
          <div className={styles.row}>
            <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ action: "lift", userId })}>
              <ShieldCheck size={14} /> Lift the suspension now
            </Button>
          </div>
        </>
      ) : (
        <>
          <strong>Suspend for a while</strong>
          <span className={styles.muted}>They are signed out at once and can't sign in until the time is up. Their classes and courses are hidden from new students meanwhile.</span>
          <div className={styles.row}>
            <Select value={days} onValueChange={setDays}>
              <SelectTrigger aria-label="How long" style={{ minWidth: 150 }}><SelectValue /></SelectTrigger>
              <SelectContent>
                {SUSPENSION_PRESETS.map((p) => <SelectItem key={p.days} value={String(p.days)}>{p.label}</SelectItem>)}
                <SelectItem value="custom">Until a date…</SelectItem>
              </SelectContent>
            </Select>
            {days === "custom" && <Input type="datetime-local" value={customUntil} onChange={(e) => setCustomUntil(e.target.value)} aria-label="Suspended until" />}
          </div>
          <Textarea rows={2} maxLength={300} placeholder="Reason (the person sees this when they try to sign in)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className={styles.row}>
            <Button size="sm" variant="secondary" disabled={act.isPending || reason.trim().length < 3} onClick={suspend}><Ban size={14} /> Suspend</Button>
          </div>
        </>
      )}

      <div className={styles.danger}>
        {!showRemove ? (
          <Button size="sm" variant="ghost" onClick={() => setShowRemove(true)}><Trash2 size={14} /> Remove this account permanently…</Button>
        ) : (
          <>
            <strong>Remove for good</strong>
            <span className={styles.muted}>
              This can't be undone. {name} is signed out, can never sign in or sign up again with {email}, and their name and photo are cleared. Their classes are closed. Money records are kept for the books. It is refused while they have a withdrawal waiting or an upcoming class with paid students.
            </span>
            <Textarea rows={2} maxLength={300} placeholder="Reason (kept in the audit log)" value={removeReason} onChange={(e) => setRemoveReason(e.target.value)} />
            <Input placeholder={`Type ${email} to confirm`} value={confirmEmail} onChange={(e) => setConfirmEmail(e.target.value)} aria-label="Type the email to confirm" />
            <div className={styles.row}>
              <Button
                size="sm"
                variant="destructive"
                disabled={act.isPending || removeReason.trim().length < 3 || confirmEmail.trim().toLowerCase() !== email.toLowerCase()}
                onClick={() => act.mutate({ action: "remove", userId, reason: removeReason, confirmEmail })}
              >
                <Trash2 size={14} /> Remove permanently
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setShowRemove(false)}>Cancel</Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
