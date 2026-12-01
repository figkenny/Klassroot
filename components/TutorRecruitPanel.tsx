import { useQuery } from "@tanstack/react-query";
import { Copy, GraduationCap, MessageCircle, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { ShareBanners } from "./ShareBanners";
import { formatNaira } from "../helpers/formatNaira";
import { recruitPercentLabel } from "../helpers/tutorRecruitRules";
import { getMyTutorRecruits } from "../endpoints/referrals/tutor_recruits_GET.schema";
import styles from "./TutorRecruitPanel.module.css";

const copy = async (text: string, done: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error("Couldn't copy. Please copy it by hand.");
  }
};

const stageBadge = { tutor: "success", applied: "warning", member: "secondary" } as const;
const stageText = { tutor: "Tutor", applied: "Applied", member: "Not a tutor yet" } as const;

// Invite someone to teach on Klassroot and earn a share of everything they earn, for life.
export const TutorRecruitPanel = () => {
  const q = useQuery({ queryKey: ["referrals", "tutor-recruits"], queryFn: getMyTutorRecruits, staleTime: 30 * 1000 });
  const d = q.data;
  const percent = recruitPercentLabel(d?.bps);

  const link = d ? `${window.location.origin}/register?ref=${d.code}&tutor=1` : "";
  const message = `Teach on Klassroot and earn from your classes and courses. Join with my link: ${link}`;

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: "Teach on Klassroot", text: "Teach on Klassroot and earn from your classes and courses.", url: link });
      } catch {
        // cancelled
      }
    } else {
      copy(link, "Tutor invite link copied");
    }
  };

  return (
    <Panel
      title="Recruit tutors and earn"
      icon={GraduationCap}
      tone="gold"
      description={`Earn ${percent} of everything the tutors you bring in earn, for life.`}
    >
      {!d ? (
        <Skeleton style={{ height: 120 }} />
      ) : (
        <>
          <div className={styles.hero}>
            <span className={styles.heroLabel}>Earned from your tutors</span>
            <span className={styles.heroBig}>{formatNaira(d.totalKobo)}</span>
            <p className={styles.heroText}>
              {d.bps > 0
                ? `${percent} of every student payment your tutors receive goes to you, plus 10% of the one-time platform fee each tutor pays to become certified. The ${percent} is taken from the tutor's own earnings; the 10% on the platform fee is paid by Klassroot.`
                : "Tutor recruiting commissions are switched off right now. Commissions you already earned stay in your balance."}
            </p>
          </div>

          <ol className={styles.steps}>
            <li className={styles.step}><span className={styles.stepNo}>1</span><span>Send your link to a teacher or anyone with something to teach.</span></li>
            <li className={styles.step}><span className={styles.stepNo}>2</span><span>They sign up and apply under Classes, then Teach. When they pay the tutor platform fee, 10% of it lands in your balance.</span></li>
            <li className={styles.step}><span className={styles.stepNo}>3</span><span>Every time a student pays them, {percent} lands in your balance.</span></li>
          </ol>

          <div className={styles.linkBox}>
            <span className={styles.linkText}>{link}</span>
            <Button size="sm" variant="outline" onClick={() => copy(link, "Tutor invite link copied")}><Copy size={14} /> Copy link</Button>
            <Button size="sm" variant="secondary" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener")}>
              <MessageCircle size={14} /> WhatsApp
            </Button>
            <Button size="sm" onClick={share}><Share2 size={14} /> Share</Button>
          </div>

          <strong>Share a banner with your link</strong>
          <ShareBanners code={d.code} tutor />

          {d.items.length === 0 ? (
            <p className={styles.muted}>No one has joined with your link yet. Anyone who signs up with it and becomes a tutor will appear here.</p>
          ) : (
            <ul className={styles.list}>
              {d.items.map((r, i) => (
                <li key={i} className={styles.item}>
                  <span className={styles.who}>
                    <span className={styles.name}>{r.name}</span>
                    {r.sales > 0 && <span className={styles.muted}>{r.sales} {r.sales === 1 ? "payment" : "payments"}</span>}
                  </span>
                  <span className={styles.right}>
                    {r.commissionKobo > 0 && <span className={styles.earn}>{formatNaira(r.commissionKobo)}</span>}
                    <Badge variant={stageBadge[r.stage]}>{stageText[r.stage]}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Panel>
  );
};
