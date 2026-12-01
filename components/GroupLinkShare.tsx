import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy, Link2, MessageCircle, Share2, Twitter } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { groupLink } from "../helpers/groupInviteStore";
import { postGroupLink } from "../endpoints/group/link_POST.schema";
import styles from "./GroupThread.module.css";

// Group admins: make the group's join link and share it on WhatsApp, X (Twitter) and anywhere else.
export const GroupLinkShare = ({ groupId, groupName, code }: { groupId: number; groupName: string; code: string | null }) => {
  const qc = useQueryClient();
  const [current, setCurrent] = useState<string | null>(code);
  const change = useMutation({
    mutationFn: (action: "create" | "reset" | "disable") => postGroupLink({ groupId, action }),
    onSuccess: (r, action) => {
      setCurrent(r.code);
      qc.invalidateQueries({ queryKey: ["chat", "group", groupId] });
      if (action === "reset") toast.success("New link made. The old link no longer works.");
      if (action === "disable") toast.success("Link switched off. Nobody can join with it.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const link = current ? groupLink(current) : "";
  const text = `Join "${groupName}" on Klassroot: ${link}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Group link copied");
    } catch {
      toast.error("Couldn't copy. Please copy it by hand.");
    }
  };
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: `Join ${groupName} on Klassroot`, text: `Join "${groupName}" on Klassroot.`, url: link });
      } catch {
        // cancelled
      }
    } else {
      void copy();
    }
  };

  return (
    <div className={styles.linkBox}>
      <strong><Link2 size={14} /> Group link</strong>
      {!current ? (
        <>
          <span className={styles.linkHint}>Make a link that anyone can open to join this group.</span>
          <div>
            <Button size="sm" disabled={change.isPending} onClick={() => change.mutate("create")}>Make a group link</Button>
          </div>
        </>
      ) : (
        <>
          <div className={styles.linkText}>{link}</div>
          <div className={styles.row}>
            <Button size="sm" onClick={copy}><Copy size={14} /> Copy link</Button>
            <Button size="sm" variant="outline" asChild>
              <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer noopener"><MessageCircle size={14} /> WhatsApp</a>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <a href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(`Join "${groupName}" on Klassroot`)}&url=${encodeURIComponent(link)}`} target="_blank" rel="noreferrer noopener"><Twitter size={14} /> X / Twitter</a>
            </Button>
            <Button size="sm" variant="outline" onClick={share}><Share2 size={14} /> More</Button>
          </div>
          <div className={styles.row}>
            <Button
              size="sm"
              variant="outline"
              disabled={change.isPending}
              onClick={() => window.confirm("Make a new link? The old link will stop working.") && change.mutate("reset")}
            >
              Make a new link
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={change.isPending}
              onClick={() => window.confirm("Switch the link off? Nobody will be able to join with it.") && change.mutate("disable")}
            >
              Switch link off
            </Button>
          </div>
          <span className={styles.linkHint}>Anyone with this link can join as a member, up to 100 people.</span>
        </>
      )}
    </div>
  );
};
