import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowRight, Snowflake } from "lucide-react";
import { getHolidayPrograms } from "../endpoints/holiday/programs_GET.schema";
import styles from "./HolidayBanner.module.css";

// Points parents (on the website and in the Klassroot app) to the holiday classes for children. Shown only while
// at least one holiday class is open for sign-up.
export const HolidayBanner = ({ className }: { className?: string }) => {
  const q = useQuery({ queryKey: ["holiday", "programs"], queryFn: getHolidayPrograms, staleTime: 5 * 60 * 1000, retry: false });
  const open = q.data?.programs.filter((p) => p.seatsLeft > 0) ?? [];
  if (open.length === 0) return null;
  const ages = `${Math.min(...open.map((p) => p.ageMin))} to ${Math.max(...open.map((p) => p.ageMax))}`;
  return (
    <Link className={`${styles.banner} ${className ?? ""}`} to="/holiday">
      <img className={styles.pic} src="/_cdn/static/holiday-banner.svg" alt="" loading="lazy" />
      <span className={styles.icon}><Snowflake size={24} strokeWidth={2.5} /></span>
      <span className={styles.text}>
        <span className={styles.title}>Holiday classes for children</span>
        <span className={styles.sub}>
          {open.length} live online {open.length === 1 ? "class" : "classes"} for ages {ages}. Register and pay here.
        </span>
      </span>
      <span className={styles.go}>Register <ArrowRight size={16} /></span>
    </Link>
  );
};
