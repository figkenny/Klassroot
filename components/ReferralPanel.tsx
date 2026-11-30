import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Copy, Image as ImageIcon, Share2, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Panel } from "./Panel";
import { Badge } from "./Badge";
import { ShareBanners } from "./ShareBanners";
import { formatNaira } from "../helpers/formatNaira";
import { getMyReferrals } from "../endpoints/referrals/mine_GET.schema";
import styles from "./ReferralPanel.module.css";

// `campaign` is the student enrolment campaign on the dashboard: banners are open from the start and use the
// student banners (everything except the tutor hiring poster).
export const ReferralPanel = ({ campaign = false }: { campaign?: boolean }) => {
  const q = useQuery({ queryKey: ["referrals", "mine"], queryFn: getMyReferrals });
  const [showBanners, setShowBanners] = useState(campaign);
  const d = q.data;
  if (!d) return null;

  const link = `${window.location.origin}/register?ref=${d.code}`;
  const copy = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(msg);
    } catch {
      toast.error("Couldn't copy. Please copy it by hand.");
    }
  };
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: "Join me on Klassroot", text: "Join live classes, courses and quizzes on Klassroot.", url: link });
      } catch {
        // cancelled
      }
    } else {
      copy(link, "Invite link copied");
    }
  };

  return (
    <Panel title={campaign ? "Invite students and earn" : "Invite friends"} icon={campaign ? Users : undefined} tone={campaign ? "green" : undefined}>
      <p className={styles.muted}>
        {d.rewardKobo > 0
          ? `Earn ${formatNaira(d.rewardKobo)} when a friend you invite makes their first paid enrollment or a deposit of ₦1,000 or more.`
          : "Invite friends to Klassroot. Rewards are not switched on right now, but your invites are still recorded."}
      </p>
      <div className={styles.code}>
        <span className={styles.codeText}>{d.code}</span>
        <Button size="sm" variant="outline" onClick={() => copy(d.code, "Code copied")}><Copy size={14} /> Copy code</Button>
        <Button size="sm" onClick={share}><Share2 size={14} /> Share link</Button>
        <Button size="sm" variant="outline" onClick={() => setShowBanners(!showBanners)}><ImageIcon size={14} /> {showBanners ? "Hide banners" : "Share with banners"}</Button>
      </div>
      {showBanners && <ShareBanners code={d.code} students={campaign} />}
      <p className={styles.muted}>
        {d.items.length} invited · {formatNaira(d.totalEarnedKobo)} earned
      </p>
      {d.items.length > 0 && (
        <ul className={styles.list}>
          {d.items.map((r, i) => (
            <li key={i} className={styles.item}>
              <span>{r.name}</span>
              <Badge variant={r.status === "rewarded" ? "success" : "warning"}>
                {r.status === "rewarded" ? (r.rewardKobo > 0 ? `Rewarded ${formatNaira(r.rewardKobo)}` : "Completed") : "Pending"}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
};