import { useEffect, useState } from "react";
import { Helmet } from "react-helmet";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { toast } from "sonner";
import { BrandMark } from "../components/BrandMark";
import { Button } from "../components/Button";
import { Skeleton } from "../components/Skeleton";
import { clearPendingGroup, savePendingGroup } from "../helpers/groupInviteStore";
import { useAuth } from "../helpers/useAuth";
import { getGroupJoinPreview } from "../endpoints/group/join_preview_GET.schema";
import { postGroupJoin } from "../endpoints/group/join_POST.schema";
import styles from "./invite.module.css";

// The page a group link opens. Anyone can see the group's name; joining needs an account.
export default function JoinGroupPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { authState } = useAuth();
  const code = params.get("code") ?? "";
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ["group", "join-preview", code], queryFn: () => getGroupJoinPreview(code), enabled: code.length >= 6, retry: false });
  const signedIn = authState.type === "authenticated";

  // remember it, so it still works after they sign up or log in
  useEffect(() => {
    if (code.length >= 6) savePendingGroup(code);
  }, [code]);

  // a dead link must not keep sending people back here
  useEffect(() => {
    if (q.error) clearPendingGroup();
  }, [q.error]);

  const join = async () => {
    setBusy(true);
    try {
      const r = await postGroupJoin({ code });
      clearPendingGroup();
      if (!r.alreadyMember) toast.success("You joined the group");
      navigate(`/messages?group=${r.groupId}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const d = q.data;
  return (
    <div className={styles.page}>
      <Helmet>
        <title>Join a group | Klassroot</title>
      </Helmet>
      <div className={styles.top}>
        <Link to="/" className={styles.brand}><BrandMark /></Link>
      </div>
      {code.length < 6 ? (
        <div className={styles.card}><p className={styles.lead}>This group link isn't valid.</p><Button asChild><Link to="/">Go to Klassroot</Link></Button></div>
      ) : q.error ? (
        <div className={styles.card}><p className={styles.lead}>{(q.error as Error).message}</p><Button asChild><Link to="/">Go to Klassroot</Link></Button></div>
      ) : !d ? (
        <Skeleton style={{ height: 200 }} />
      ) : (
        <div className={styles.card}>
          <p className={styles.lead}>You're invited to join a chat group on Klassroot.</p>
          <h1 className={styles.title}>{d.name}</h1>
          <p className={styles.lead}><Users size={14} /> {d.memberCount} {d.memberCount === 1 ? "member" : "members"}</p>
          {d.full && <p className={styles.lead}>This group is full.</p>}
          {signedIn ? (
            <Button disabled={busy || d.full} onClick={join}>Join group</Button>
          ) : (
            <>
              <div className={styles.row}>
                <Button asChild><Link to="/register">Sign up to join</Link></Button>
                <Button asChild variant="outline"><Link to="/login">I already have an account</Link></Button>
              </div>
              <p className={styles.lead}>It's free to create an account. After you sign up or log in, we take you to this group.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
