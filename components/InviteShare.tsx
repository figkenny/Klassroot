import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy, Download, Gift, Image as ImageIcon, MessageCircle, Send, Share2, Twitter } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { PersonPicker, type PickedPerson } from "./PersonPicker";
import { postChatSend } from "../endpoints/chat/send_POST.schema";
import { useMe } from "../helpers/useMe";
import { inviteLink } from "../helpers/inviteStore";
import type { InviteKind } from "../helpers/inviteRules";
import { renderShareCard } from "../helpers/shareCard";
import { downloadBlob, shareBanner } from "../helpers/shareActions";
import { getMyReferrals } from "../endpoints/referrals/mine_GET.schema";
import styles from "./InviteShare.module.css";

const noun: Record<InviteKind, string> = { class: "class", course: "course", quiz: "quiz competition" };

// "Invite friends and earn": a personal link for ONE class, course or quiz competition. Whoever pays to join through it earns
// the inviter a percentage of what they paid.
// `owner`: the tutor who runs this class or course shares it. They earn no invite commission on their own work, so the
// "earn" wording is replaced by a plain "Share" button, and the link is the same.
export const InviteShare = ({ kind, id, title, free = false, owner = false }: { kind: InviteKind; id: number; title: string; free?: boolean; owner?: boolean }) => {
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);
  const percent = free || owner ? 0 : (me?.invitePercent ?? 0);
  const [making, setMaking] = useState(false);
  const [people, setPeople] = useState<PickedPerson[]>([]);
  const [sending, setSending] = useState(false);
  const refs = useQuery({ queryKey: ["referrals", "mine"], queryFn: getMyReferrals, enabled: open });
  if (!owner && !free && percent <= 0) return null;
  const plain = free || owner;

  const link = refs.data ? inviteLink(refs.data.code, kind, id) : "";
  const text = `Join "${title}" on Klassroot: ${link}`;
  const sendToPeople = async () => {
    setSending(true);
    try {
      const results = await Promise.allSettled(people.map((p) => postChatSend({ toUserId: p.id, body: text })));
      const ok = results.filter((r) => r.status === "fulfilled").length;
      if (ok) toast.success(`Sent to ${ok} ${ok === 1 ? "person" : "people"} in Klassroot chat`);
      if (ok < people.length) toast.error(`${people.length - ok} could not be sent`);
      setPeople([]);
    } finally {
      setSending(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Invite link copied");
    } catch {
      toast.error("Couldn't copy. Please copy it by hand.");
    }
  };
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: `Join ${title} on Klassroot`, text: `Join "${title}" on Klassroot.`, url: link });
      } catch {
        // cancelled
      }
    } else {
      copy();
    }
  };

  const banner = async (mode: "share" | "save") => {
    if (!refs.data) return;
    setMaking(true);
    try {
      const blob = await renderShareCard({ kind, title, code: refs.data.code });
      if (mode === "save") downloadBlob(blob, `klassroot-${kind}-${id}.png`);
      else await shareBanner(blob, `klassroot-${kind}-${id}`, text, `Join ${title} on Klassroot`);
    } catch (e) {
      toast.error((e as Error).message || "Couldn't make the banner");
    } finally {
      setMaking(false);
    }
  };

  return (
    <div className={styles.wrap}>
      <div>
        <Button size="sm" variant="outline" onClick={() => setOpen(!open)}>
          <Gift size={14} /> {open ? "Hide share options" : plain ? `Share this ${noun[kind]}` : `Invite friends, earn ${percent}%`}
        </Button>
      </div>
      {open && (
        <div className={styles.panel}>
          <p className={styles.muted}>
            {owner ? (
              <>Share your {noun[kind]} on WhatsApp, X (Twitter), anywhere, or send it to people on Klassroot. People who open the link land on it and can join. New members who sign up through your link are counted as your invites.</>
            ) : free ? (
              <>Share this {noun[kind]} as a banner or as a plain link. New members who sign up through your link are counted as your invites.</>
            ) : (
              <>Share this link to invite people to this {noun[kind]}. When someone you invited pays to join it, you earn <b>{percent}%</b> of what they pay, in your balance. It works for new members too, who sign up through your link.</>
            )}
          </p>
          {!refs.data ? (
            <p className={styles.muted}>Getting your link…</p>
          ) : (
            <>
              <div className={styles.link}>{link}</div>
              <div className={styles.row}>
                <Button size="sm" onClick={copy}><Copy size={14} /> Copy link</Button>
                <Button size="sm" variant="outline" asChild>
                  <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer noopener"><MessageCircle size={14} /> WhatsApp</a>
                </Button>
                <Button size="sm" variant="outline" asChild>
                  <a href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(`Join "${title}" on Klassroot`)}&url=${encodeURIComponent(link)}`} target="_blank" rel="noreferrer noopener"><Twitter size={14} /> X / Twitter</a>
                </Button>
                <Button size="sm" variant="outline" onClick={share}><Share2 size={14} /> More</Button>
              </div>
              <strong className={styles.muted}>Send to people on Klassroot</strong>
              <PersonPicker picked={people} onChange={setPeople} />
              {people.length > 0 && (
                <div>
                  <Button size="sm" disabled={sending} onClick={sendToPeople}>
                    <Send size={14} /> {sending ? "Sending…" : `Send to ${people.length} ${people.length === 1 ? "person" : "people"}`}
                  </Button>
                </div>
              )}
              <div className={styles.row}>
                <Button size="sm" disabled={making} onClick={() => banner("share")}><ImageIcon size={14} /> {making ? "Making banner…" : "Share as banner"}</Button>
                <Button size="sm" variant="outline" disabled={making} onClick={() => banner("save")}><Download size={14} /> Save banner</Button>
              </div>
              {!plain && <p className={styles.muted}>You can't earn on your own purchase or on something you run. If they are refunded, the commission is taken back.</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
};