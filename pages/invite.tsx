import { useEffect, useState } from "react";
import { Helmet } from "react-helmet";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BrandMark } from "../components/BrandMark";
import { Button } from "../components/Button";
import { Skeleton } from "../components/Skeleton";
import { formatNaira } from "../helpers/formatNaira";
import { clearPendingInvite, invitePath, savePendingInvite } from "../helpers/inviteStore";
import { useAuth } from "../helpers/useAuth";
import { getInvitePreview } from "../endpoints/invite/preview_GET.schema";
import { postInviteTouch } from "../endpoints/invite/touch_POST.schema";
import styles from "./invite.module.css";

const noun = { class: "class", course: "course", quiz: "quiz competition" } as const;

// The page an invite link opens. Anyone can see what they are invited to; joining needs an account.
export default function InvitePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { authState } = useAuth();
  const ref = params.get("ref") ?? "";
  const kind = params.get("kind") ?? "";
  const id = Number(params.get("id"));
  const valid = ["class", "course", "quiz"].includes(kind) && Number.isInteger(id) && id > 0;
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ["invite", "preview", kind, id, ref], queryFn: () => getInvitePreview({ kind, id, ref }), enabled: valid, retry: false });

  // remember it, so it still counts after they sign up or log in
  useEffect(() => {
    if (valid && ref) savePendingInvite({ code: ref, kind: kind as "class" | "course" | "quiz", id });
  }, [valid, ref, kind, id]);

  const open = async () => {
    if (!valid) return;
    setBusy(true);
    try {
      const r = await postInviteTouch({ code: ref, kind: kind as "class" | "course" | "quiz", id });
      if (!r.recorded) setNote(r.reason ?? null);
      clearPendingInvite();
      navigate(invitePath(kind as "class" | "course" | "quiz", id));
    } catch {
      navigate(invitePath(kind as "class" | "course" | "quiz", id));
    } finally {
      setBusy(false);
    }
  };

  const d = q.data;
  const signedIn = authState.type === "authenticated";
  return (
    <div className={styles.page}>
      <Helmet>
        <title>You're invited | Klassroot</title>
      </Helmet>
      <div className={styles.top}>
        <Link to="/" className={styles.brand}><BrandMark /></Link>
      </div>
      {!valid ? (
        <div className={styles.card}><p className={styles.lead}>This invitation link isn't valid.</p><Button asChild><Link to="/">Go to Klassroot</Link></Button></div>
      ) : q.error ? (
        <div className={styles.card}><p className={styles.lead}>{(q.error as Error).message}</p><Button asChild><Link to="/">Go to Klassroot</Link></Button></div>
      ) : !d ? (
        <Skeleton style={{ height: 220 }} />
      ) : (
        <div className={styles.card}>
          <p className={styles.lead}>{d.inviterName ? `${d.inviterName} invited you to join this ${noun[d.kind]} on Klassroot.` : `You're invited to join this ${noun[d.kind]} on Klassroot.`}</p>
          <h1 className={styles.title}>{d.title}</h1>
          <p className={styles.lead}>Run by {d.by}</p>
          <span className={styles.price}>{d.priceKobo === 0 ? "Free" : formatNaira(d.priceKobo)}</span>
          {d.kind !== "quiz" && d.open && (
            <p className={styles.lead}>
              {d.priceKobo === 0
                ? `It's free. Once you've signed up or logged in, you can join it straight away.`
                : `You pay ${formatNaira(d.priceKobo)} to join. Once you've signed up or logged in, pay from your Klassroot balance to get in.`}
            </p>
          )}
          {!d.open && <p className={styles.lead}>This is no longer open for new members.</p>}
          {note && <p className={styles.lead}>{note}</p>}
          {signedIn ? (
            <Button disabled={busy} onClick={open}>{d.open ? "See it and join" : "Open"}</Button>
          ) : (
            <>
              <div className={styles.row}>
                <Button asChild><Link to={`/register?ref=${encodeURIComponent(ref)}`}>Sign up to join</Link></Button>
                <Button asChild variant="outline"><Link to="/login">I already have an account</Link></Button>
              </div>
              <p className={styles.lead}>It's free to create an account. After you sign up or log in, we take you straight to this {noun[d.kind]}.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}