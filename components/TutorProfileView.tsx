import { useQuery } from "@tanstack/react-query";
import { BackLink } from "./BackLink";
import { BadgeCheck, ExternalLink } from "lucide-react";
import { Button } from "./Button";
import { Skeleton } from "./Skeleton";
import { UserAvatar } from "./UserAvatar";
import { formatNaira } from "../helpers/formatNaira";
import { getTutorProfile } from "../endpoints/tutor/profile_GET.schema";
import styles from "./Study.module.css";

type Sample = { title: string; kind: "text" | "link" | "file"; text: string | null; url: string | null; fileUrl: string | null; fileType: string | null };

// The tutor's own teaching sample: a written lesson, a link, or an uploaded PDF or video, shown as a preview.
export const SamplePreview = ({ sample }: { sample: Sample }) => (
  <div className={styles.stack}>
    <strong>{sample.title}</strong>
    {sample.kind === "text" && <div className={styles.sampleText}>{sample.text}</div>}
    {sample.kind === "link" && sample.url && (
      <Button asChild variant="outline" size="sm"><a href={sample.url} target="_blank" rel="noreferrer noopener"><ExternalLink size={14} /> Open the sample (opens another website)</a></Button>
    )}
    {sample.kind === "file" && sample.fileUrl && sample.fileType === "pdf" && (
      <>
        <iframe className={styles.sampleFrame} src={sample.fileUrl} title={sample.title} />
        <Button asChild variant="outline" size="sm"><a href={sample.fileUrl} target="_blank" rel="noreferrer noopener"><ExternalLink size={14} /> Open the PDF</a></Button>
      </>
    )}
    {sample.kind === "file" && sample.fileUrl && sample.fileType !== "pdf" && (
      <video src={sample.fileUrl} controls preload="metadata" playsInline style={{ width: "100%", borderRadius: "var(--radius-md)", background: "#000" }} />
    )}
    {sample.kind === "file" && !sample.fileUrl && <p className={styles.muted}>The sample file isn't available right now.</p>}
  </div>
);

// A tutor's public profile. Klassroot only vouches that the tutor was approved; everything else is the tutor's own claim.
export const TutorProfileView = ({ tutorId, onBack, onOpenCourse }: { tutorId: number; onBack?: () => void; onOpenCourse?: (courseId: number) => void }) => {
  const q = useQuery({ queryKey: ["tutor", "profile", tutorId], queryFn: () => getTutorProfile(tutorId) });
  if (!q.data) {
    return q.error ? (
      <div className={styles.card}>
        <p className={styles.muted}>{(q.error as Error).message}</p>
        {onBack && <Button variant="outline" onClick={onBack}>Back</Button>}
      </div>
    ) : (
      <Skeleton style={{ height: 220 }} />
    );
  }
  const t = q.data;
  const p = t.profile;
  return (
    <div className={styles.stack}>
      {onBack && <BackLink onClick={onBack} tone="green">Back</BackLink>}
      <div className={styles.card}>
        <div className={styles.row} style={{ gap: "var(--spacing-3)" }}>
          <UserAvatar name={t.name} url={t.avatarUrl} className={styles.avatarBig} />
          <div className={styles.lineMain}>
            <strong className={styles.title}>{t.name}</strong>
            <span className={styles.muted}>{p.headline}</span>
          </div>
        </div>
        <div className={styles.verified}><BadgeCheck size={14} /> Approved by Klassroot as a tutor{t.approvedAt ? ` on ${new Date(t.approvedAt).toLocaleDateString()}` : ""}</div>
        <div className={styles.stats}>
          <div className={styles.stat}><b>{t.stats.courses}</b><span>Published courses</span></div>
          <div className={styles.stat}><b>{t.stats.learners}</b><span>Enrolled learners</span></div>
          <div className={styles.stat}><b>{t.stats.ratingAvg ?? "-"}</b><span>Average rating</span></div>
          <div className={styles.stat}><b>{t.stats.ratingCount}</b><span>Verified reviews</span></div>
        </div>
        <div className={styles.unverified}>
          <b>Provided by the tutor.</b> The biography, experience, qualifications and sample below are written by the tutor and have not been independently verified by Klassroot. Ratings come only from learners enrolled in the tutor's courses.
        </div>
      </div>

      <div className={styles.card}>
        <strong>About</strong>
        <p className={styles.muted} style={{ whiteSpace: "pre-wrap" }}>{p.bio}</p>
        <strong>Subjects</strong>
        <p className={styles.muted}>{p.subjects}</p>
        <strong>Experience</strong>
        <p className={styles.muted} style={{ whiteSpace: "pre-wrap" }}>
          {p.experienceYears !== null ? `${p.experienceYears} year${p.experienceYears === 1 ? "" : "s"} of teaching experience (tutor's claim). ` : ""}
          {p.experience || (p.experienceYears === null ? "Not provided." : "")}
        </p>
        <strong>Qualifications</strong>
        <p className={styles.muted} style={{ whiteSpace: "pre-wrap" }}>{p.qualifications || "Not provided."}</p>
      </div>

      <div className={styles.card}>
        <strong>Teaching sample</strong>
        {t.sample ? <SamplePreview sample={t.sample} /> : <p className={styles.muted}>This tutor hasn't added a teaching sample yet.</p>}
      </div>

      {t.courses.length > 0 && (
        <div className={styles.card}>
          <strong>Courses by {t.name}</strong>
          {t.courses.map((c) => (
            <div key={c.id} className={styles.line}>
              <div className={styles.lineMain}>
                <span><b>{c.title}</b></span>
                <span className={`${styles.muted} ${styles.small}`}>{c.lessonCount} lessons · {c.priceKobo === 0 ? "Free" : formatNaira(c.priceKobo)}{c.rating ? ` · ★ ${c.rating.avg} (${c.rating.count})` : ""}</span>
              </div>
              {onOpenCourse && <Button size="sm" variant="outline" onClick={() => onOpenCourse(c.id)}>View course</Button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};