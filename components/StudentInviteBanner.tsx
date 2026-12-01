import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Users } from "lucide-react";
import { formatNaira } from "../helpers/formatNaira";
import { getMyReferrals } from "../endpoints/referrals/mine_GET.schema";
import styles from "./TutorRecruitBanner.module.css";

// Home page call to action for the student enrolment campaign: invite friends to learn and earn a reward.
export const StudentInviteBanner = () => {
  const q = useQuery({ queryKey: ["referrals", "mine"], queryFn: getMyReferrals, staleTime: 30 * 1000 });
  const reward = q.data && q.data.rewardKobo > 0 ? formatNaira(q.data.rewardKobo) : null;
  return (
    <a className={`${styles.banner} ${styles.blue}`} href="/dashboard?tab=invite">
      <span className={styles.icon}><Users size={26} strokeWidth={2.5} /></span>
      <span className={styles.text}>
        <span className={styles.title}>{reward ? `Invite students, earn ${reward} each` : "Invite students to Klassroot"}</span>
        <span className={styles.sub}>Share a banner with your link and get rewarded when they enrol.</span>
      </span>
      <span className={styles.go}>Share <ArrowRight size={16} /></span>
    </a>
  );
};
