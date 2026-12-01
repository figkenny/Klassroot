import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Gift, X } from "lucide-react";
import { Button } from "./Button";
import { clearPendingInvite, invitePath, readPendingInvite, settleInvites, type PendingInvite } from "../helpers/inviteStore";
import { postInviteTouch } from "../endpoints/invite/touch_POST.schema";
import styles from "./InviteShare.module.css";

// Shown to a signed-in member who opened an invite link earlier (for example before signing up). It records the invitation
// against their account and takes them to what they were invited to.
export const InviteBanner = () => {
  const [invite, setInvite] = useState<PendingInvite | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const done = useRef(false);

  useEffect(() => {
    const pending = readPendingInvite();
    // also pays any commission that was missed earlier (for example a lost connection after joining)
    settleInvites();
    if (!pending || done.current) return;
    done.current = true;
    postInviteTouch({ code: pending.code, kind: pending.kind, id: pending.id })
      .then((r) => {
        if (r.recorded) {
          setInvite(pending);
          setTitle(r.title ?? null);
        } else {
          // not usable (already joined, closed, or your own link): forget it
          clearPendingInvite();
        }
      })
      .catch(() => undefined);
  }, []);

  if (!invite) return null;
  return (
    <div className={styles.panel} role="status">
      <p className={styles.muted} style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <Gift size={16} /> You were invited to <b>{title ?? "something on Klassroot"}</b>.
      </p>
      <div className={styles.row}>
        <Button size="sm" asChild onClick={() => { clearPendingInvite(); }}>
          <Link to={invitePath(invite.kind, invite.id)}>Take me there</Link>
        </Button>
        <Button size="sm" variant="ghost" onClick={() => { clearPendingInvite(); setInvite(null); }}><X size={14} /> Not now</Button>
      </div>
    </div>
  );
};