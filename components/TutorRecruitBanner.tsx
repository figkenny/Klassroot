import { useQuery } from "@tanstack/react-query";
import { ArrowRight, GraduationCap } from "lucide-react";
import { recruitPercentLabel } from "../helpers/tutorRecruitRules";
import { getMyTutorRecruits } from "../endpoints/referrals/tutor_recruits_GET.schema";
import styles from "./TutorRecruitBanner.module.css";

// A bold call to action on the home page: invite tutors and earn a share of what they earn, for life.
export const TutorRecruitBanner = () => {
  const q = useQuery({ queryKey: ["referrals", "tutor-recruits"], queryFn: getMyTutorRecruits, staleTime: 30 * 1000 });
  // hidden while the admin has the commission switched off
  if (q.data && q.data.bps <= 0) return null;
  const percent = recruitPercentLabel(q.data?.bps);
  return (
    <a className={styles.banner} href="/dashboard?tab=recruit">
      <span className={styles.icon}><GraduationCap size={26} strokeWidth={2.5} /></span>
      <span className={styles.text}>
        <span className={styles.title}>Recruit tutors, earn {percent} for life</span>
        <span className={styles.sub}>Share your link. You earn {percent} of everything each tutor you bring in earns.</span>
      </span>
      <span className={styles.go}>Start <ArrowRight size={16} /></span>
    </a>
  );
};
