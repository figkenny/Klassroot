import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Award, GraduationCap } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { CourseDetail } from "./CourseDetail";
import { InviteShare } from "./InviteShare";
import { CreateCourseForm } from "./CreateCourseForm";
import { AiAssistant } from "./AiAssistant";
import { StudyReview } from "./StudyReview";
import { CourseExtrasEditor } from "./CourseExtrasEditor";
import { TutorProfileEditor } from "./TutorProfileEditor";
import { TutorProfileView } from "./TutorProfileView";
import { useMe } from "../helpers/useMe";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { UserAvatar } from "./UserAvatar";
import { ByKlassroot } from "./KlassrootBadge";
import { formatNaira } from "../helpers/formatNaira";
import { getCourses } from "../endpoints/course/list_GET.schema";
import { getMyCourses } from "../endpoints/course/mine_GET.schema";
import { getTutorStatus } from "../endpoints/tutor/status_GET.schema";
import { postCourseRemove } from "../endpoints/course/remove_POST.schema";
import { positiveId, usePageQuery } from "../helpers/usePageQuery";
import styles from "./CoursesView.module.css";

export const CoursesView = () => {
  const { params, update } = usePageQuery();
  const requestedView = params.get("courseView");
  const view = requestedView === "learning" || requestedView === "review" || requestedView === "teach" ? requestedView : "browse";
  const setView = (value: "browse" | "learning" | "review" | "teach") => update({ courseView: value === "browse" ? null : value });
  const openId = positiveId(params.get("course"));
  const setOpenId = (id: number | null) => update({ course: id });
  const [extrasId, setExtrasId] = useState<number | null>(null);
  const [showMyProfile, setShowMyProfile] = useState(false);
  const { data: me } = useMe();
  const [search, setSearch] = useState("");
  const list = useQuery({ queryKey: ["courses", "list"], queryFn: getCourses, staleTime: 30 * 1000 });
  const mine = useQuery({ queryKey: ["courses", "mine"], queryFn: getMyCourses, staleTime: 30 * 1000 });
  const tutor = useQuery({ queryKey: ["tutor", "status"], queryFn: getTutorStatus });
  const qc = useQueryClient();
  const [editId, setEditId] = useState<number | null>(null);
  const remove = useMutation({
    mutationFn: postCourseRemove,
    onSuccess: (r) => {
      toast.success(r.result === "deleted" ? "Course deleted" : "Course removed from the shop. Students who already bought it keep access.");
      qc.invalidateQueries({ queryKey: ["courses"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (openId !== null) return <CourseDetail courseId={openId} onBack={() => setOpenId(null)} />;
  if (extrasId !== null) {
    return (
      <Panel title="Course details and lesson quizzes">
        <CourseExtrasEditor courseId={extrasId} onDone={() => setExtrasId(null)} />
      </Panel>
    );
  }
  if (editId !== null) {
    return (
      <Panel title="Edit course">
        <CreateCourseForm editId={editId} onDone={() => setEditId(null)} />
      </Panel>
    );
  }

  const items = (list.data?.items ?? []).filter((c) =>
    !search.trim() ? true : (c.title + " " + c.category + " " + c.creatorName).toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <div className={styles.wrap}>
      <div className={styles.seg}>
        <Button size="sm" variant={view === "browse" ? "primary" : "outline"} onClick={() => setView("browse")}>Browse</Button>
        <Button size="sm" variant={view === "learning" ? "primary" : "outline"} onClick={() => setView("learning")}>My learning</Button>
        <Button size="sm" variant={view === "review" ? "primary" : "outline"} onClick={() => setView("review")}>Review questions</Button>
        <Button size="sm" variant={view === "teach" ? "primary" : "outline"} onClick={() => setView("teach")}>Create</Button>
      </div>

      {view === "browse" && (
        <>
          <input
            className={styles.card}
            placeholder="Search courses"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search courses"
          />
          {!list.data ? (
            <Skeleton style={{ height: 160 }} />
          ) : items.length === 0 ? (
            <Panel><p className={styles.muted}>No courses yet. Approved tutors can create the first one.</p></Panel>
          ) : (
            <ul className={styles.list}>
              {items.map((c) => (
                <li key={c.id} className={styles.card}>
                  <div className={styles.top}>
                    <strong className={styles.title}>{c.title}</strong>
                    <span className={c.priceKobo === 0 ? styles.free : styles.price}>{c.priceKobo === 0 ? "Free" : formatNaira(c.priceKobo)}</span>
                  </div>
                  <div className={styles.by}>
                    <UserAvatar name={c.creatorName} url={c.creatorAvatarUrl} className={styles.avatar} />
                    {c.byKlassroot ? <ByKlassroot /> : <span>{c.creatorName}</span>}
                    <Badge variant="outline">{c.category}</Badge>
                  </div>
                  <p className={styles.muted}>{c.description.length > 140 ? c.description.slice(0, 140) + "…" : c.description}</p>
                  <div className={styles.meta}>
                    <span><GraduationCap size={14} /> {c.lessonCount} lessons</span>
                    <span><Award size={14} /> Exam + certificate</span>
                    <span>{c.enrolledCount} students</span>
                  </div>
                  <div className={styles.actions}>
                    <Button size="sm" onClick={() => setOpenId(c.id)}>{c.isEnrolled || c.isMine ? "Open course" : "View course"}</Button>
                    {c.isEnrolled && <Badge variant="success">Enrolled</Badge>}
                    {c.isMine && <Badge variant="secondary">Your course</Badge>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {view === "learning" &&
        (!mine.data ? (
          <Skeleton style={{ height: 160 }} />
        ) : mine.data.learning.length === 0 ? (
          <Panel><p className={styles.muted}>You haven't enrolled in a course yet.</p></Panel>
        ) : (
          <ul className={styles.list}>
            {mine.data.learning.map((l) => (
              <li key={l.courseId} className={styles.card}>
                <div className={styles.top}>
                  <strong className={styles.title}>{l.title}</strong>
                  {l.passed ? <Badge variant="success">Passed</Badge> : <Badge variant="outline">{l.lessonsDone}/{l.lessonsTotal} lessons</Badge>}
                </div>
                <div className={styles.bar}><span style={{ width: `${l.lessonsTotal ? Math.round((l.lessonsDone * 100) / l.lessonsTotal) : 0}%` }} /></div>
                <div className={styles.actions}>
                  <Button size="sm" onClick={() => setOpenId(l.courseId)}>Continue</Button>
                  {l.certificateCode && l.certificateUnlocked && (
                    <Button asChild size="sm" variant="outline"><Link to={`/certificate/${l.certificateCode}`}><Award size={14} /> Certificate</Link></Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ))}

      {view === "review" && <StudyReview />}

      {view === "teach" &&
        (tutor.data?.canTeach ? (
          <>
            {mine.data && mine.data.teaching.length > 0 && (
              <Panel title="My courses">
                <ul className={styles.list}>
                  {mine.data.teaching.map((t) => (
                    <li key={t.id} className={styles.card}>
                      <div className={styles.top}>
                        <strong className={styles.title}>{t.title}</strong>
                        <Badge variant={t.status === "published" ? "success" : t.status === "pending" ? "warning" : "destructive"}>
                          {t.status === "pending" ? "In review" : t.status === "archived" ? "Removed" : t.status}
                        </Badge>
                      </div>
                      <div className={styles.meta}><span>{t.enrolled} students</span><span>Earned {formatNaira(t.earnedKobo)}</span></div>
                      {t.adminNote && <p className={styles.reject}>Admin note: {t.adminNote}</p>}
                      {t.status === "published" && <InviteShare kind="course" id={t.id} title={t.title} owner />}
                      <div className={styles.actions}>
                        <Button size="sm" variant="outline" onClick={() => setOpenId(t.id)}>Preview</Button>
                        {t.status !== "archived" && (
                          <Button size="sm" variant="outline" onClick={() => setEditId(t.id)}>Edit</Button>
                        )}
                        {t.status !== "archived" && (
                          <Button size="sm" variant="outline" onClick={() => setExtrasId(t.id)}>Details &amp; quizzes</Button>
                        )}
                        {t.status !== "archived" && (
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={remove.isPending}
                            onClick={() =>
                              window.confirm("Remove this course? If nobody has bought it, it is deleted. If students already bought it, it is hidden from the shop but they keep access.") &&
                              remove.mutate({ courseId: t.id })
                            }
                          >
                            Remove
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
            <Panel title="My tutor profile">
              <div className={styles.actions} style={{ marginBottom: "var(--spacing-3)" }}>
                <Button size="sm" variant="outline" onClick={() => setShowMyProfile(!showMyProfile)}>{showMyProfile ? "Hide how learners see it" : "See how learners see my profile"}</Button>
              </div>
              {showMyProfile && me && <TutorProfileView tutorId={me.id} />}
              <TutorProfileEditor tutorId={me?.id} />
            </Panel>
            <Panel title="Create a course"><CreateCourseForm /></Panel>
            <Panel title="Tutor Assistant"><AiAssistant /></Panel>
          </>
        ) : (
          <Panel title="Create a course">
            <p className={styles.muted}>
              Only certified Klassroot tutors can create courses. Apply under Classes → Teach (a CV is optional). After you are approved,
              pass the free Introduction to Desktop Publishing exam to get your certificate, then pay the one-time platform fee to receive
              your appointment letter. Then you can publish courses here.
            </p>
          </Panel>
        ))}
    </div>
  );
};