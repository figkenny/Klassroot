import { Helmet } from "react-helmet";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AppHeader } from "../components/AppHeader";
import { Button } from "../components/Button";
import { Panel } from "../components/Panel";
import { Skeleton } from "../components/Skeleton";
import { UserAvatar } from "../components/UserAvatar";
import { KlassrootBadge } from "../components/KlassrootBadge";
import { useMe } from "../helpers/useMe";
import { roleLabel } from "../helpers/roleLabel";
import { getPublicProfile } from "../endpoints/profile/public_GET.schema";
import styles from "./profile.module.css";

export default function PublicProfilePage() {
  const { id } = useParams();
  const userId = Number(id);
  const { data: me } = useMe();
  const q = useQuery({
    queryKey: ["profile", "public", userId],
    queryFn: () => getPublicProfile(userId),
    enabled: Number.isInteger(userId) && userId > 0,
  });
  const p = q.data;
  const isMe = me?.id === userId;

  return (
    <div className={styles.page}>
      <Helmet>
        <title>{p ? `${p.displayName} | Klassroot` : "Profile | Klassroot"}</title>
      </Helmet>
      <AppHeader />

      {q.error && !p ? (
        <p className={styles.muted}>We couldn't find that profile.</p>
      ) : !p ? (
        <Skeleton style={{ height: 240 }} />
      ) : (
        <>
          <div className={styles.hero}>
            <UserAvatar name={p.displayName} url={p.avatarUrl} className={styles.bigAvatar} />
            <div className={styles.heroText}>
              <h1 className={styles.name}>{p.displayName} {p.role === "admin" && <KlassrootBadge size={22} />}</h1>
              <span className={styles.sub}>
                {p.role === "admin" ? "Verified" : roleLabel(p.role, p.accountType)}
                {p.username ? ` · @${p.username}` : ""}
              </span>
              {p.credibilityLevel && <span className={styles.sub}><strong>Klassroot credibility: {p.credibilityLevel}</strong></span>}
              {p.occupation && <span className={styles.sub}>{p.occupation}</span>}
              {(p.state || p.location) && (
                <span className={styles.sub}>{[p.location, p.state].filter(Boolean).join(", ")}</span>
              )}
              <div className={styles.pictureActions}>
                {isMe ? (
                  <Button asChild size="sm"><Link to="/profile">Edit my profile</Link></Button>
                ) : (
                  <Button asChild size="sm"><Link to={`/messages?with=${p.id}`}>Message</Link></Button>
                )}
              </div>
            </div>
          </div>

          <div className={styles.stats}>
            <div className={styles.stat}>
              <span className={styles.statValue}>{p.stats.certificates}</span>
              <span className={styles.statLabel}>Certificates</span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statValue}>{p.stats.coursesEnrolled}</span>
              <span className={styles.statLabel}>Courses</span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statValue}>{p.stats.classesJoined}</span>
              <span className={styles.statLabel}>Classes joined</span>
            </div>
          </div>

          {(p.bio || p.skills || p.languages || p.experience || p.phone) && (
            <Panel title="About">
              {p.bio && <p>{p.bio}</p>}
              {p.skills && <p className={styles.sub}><strong>Skills:</strong> {p.skills}</p>}
              {p.languages && <p className={styles.sub}><strong>Languages:</strong> {p.languages}</p>}
              {p.experience && <p className={styles.sub}><strong>Experience:</strong> {p.experience}</p>}
              {p.phone && <p className={styles.sub}><strong>Phone:</strong> {p.phone}</p>}
            </Panel>
          )}

          <Panel title="Reviews">
            {p.reviews.length === 0 ? (
              <p className={styles.muted}>No reviews yet.</p>
            ) : (
              p.reviews.map((r, i) => (
                <div key={i} className={styles.review}>
                  <span className={styles.stars}>{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span>
                  {r.comment && <span>{r.comment}</span>}
                  <span className={styles.sub}>{r.reviewerName}</span>
                </div>
              ))
            )}
          </Panel>
        </>
      )}
    </div>
  );
}