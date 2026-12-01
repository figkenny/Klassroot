import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BackLink } from "./BackLink";
import { Award, CheckCircle2, ExternalLink, GraduationCap } from "lucide-react";
import { toast } from "sonner";
import { AddFundsPanel } from "./AddFundsPanel";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { ExamRunner } from "./ExamRunner";
import { Skeleton } from "./Skeleton";
import { UserAvatar } from "./UserAvatar";
import { ByKlassroot } from "./KlassrootBadge";
import { RefundRequestForm } from "./RefundRequestForm";
import { LessonQuiz, QuizAttempts } from "./LessonQuiz";
import { LearnerProgress } from "./LearnerProgress";
import { CourseReviews } from "./CourseReviews";
import { TutorProfileView } from "./TutorProfileView";
import { InviteShare } from "./InviteShare";
import { settleInvites } from "../helpers/inviteStore";
import studyStyles from "./Study.module.css";
import { formatNaira } from "../helpers/formatNaira";
import { getCourse } from "../endpoints/course/get_GET.schema";
import { postCourseEnroll } from "../endpoints/course/enroll_POST.schema";
import { postLessonComplete } from "../endpoints/course/lesson_complete_POST.schema";
import { postExamPay } from "../endpoints/course/exam_pay_POST.schema";
import { postCertificatePay } from "../endpoints/course/certificate_pay_POST.schema";
import styles from "./CoursesView.module.css";

export const CourseDetail = ({ courseId, onBack }: { courseId: number; onBack: () => void }) => {
  const qc = useQueryClient();
  const [examOpen, setExamOpen] = useState(false);
  const [needFunds, setNeedFunds] = useState(false);
  const [quizLesson, setQuizLesson] = useState<number | null>(null);
  const [showTutor, setShowTutor] = useState(false);
  const q = useQuery({ queryKey: ["courses", "detail", courseId], queryFn: () => getCourse(courseId) });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["courses"] });
    qc.invalidateQueries({ queryKey: ["me"] });
    qc.invalidateQueries({ queryKey: ["wallet"] });
  };
  const onError = (e: Error) => {
    toast.error(e.message);
    if (e.message.startsWith("Insufficient Balance")) setNeedFunds(true);
  };

  const enroll = useMutation({
    mutationFn: postCourseEnroll,
    onSuccess: () => {
      toast.success("You're enrolled. Happy learning!");
      refresh();
      settleInvites(() => qc.invalidateQueries({ queryKey: ["invite"] }));
    },
    onError,
  });
  const complete = useMutation({ mutationFn: postLessonComplete, onSuccess: refresh, onError });
  const payExam = useMutation({ mutationFn: postExamPay, onSuccess: () => { toast.success("Exam fee paid"); refresh(); }, onError });
  const payCert = useMutation({ mutationFn: postCertificatePay, onSuccess: () => { toast.success("Certificate unlocked"); refresh(); }, onError });

  if (!q.data) {
    return q.error ? (
      <div className={styles.card}>
        <p className={styles.muted}>{(q.error as Error).message}</p>
        <Button variant="outline" onClick={onBack}>Back</Button>
      </div>
    ) : (
      <Skeleton style={{ height: 200 }} />
    );
  }
  const c = q.data;
  const e = c.exam;

  return (
    <div className={styles.wrap}>
      <div className={styles.actions}>
        <BackLink onClick={onBack} tone="green">All courses</BackLink>
        {c.status !== "published" && <Badge variant={c.status === "pending" ? "warning" : "destructive"}>{c.status === "pending" ? "Awaiting admin review" : "Not approved"}</Badge>}
      </div>

      <div className={styles.card}>
        <div className={styles.top}>
          <strong className={styles.title}>{c.title}</strong>
          <span className={c.priceKobo === 0 ? styles.free : styles.price}>{c.priceKobo === 0 ? "Free" : formatNaira(c.priceKobo)}</span>
        </div>
        <div className={styles.by}>
          <UserAvatar name={c.creatorName} url={c.creatorAvatarUrl} className={styles.avatar} />
          {c.byKlassroot ? <ByKlassroot /> : <span>{c.creatorName}</span>}
          <Badge variant="outline">{c.category}</Badge>
        </div>
        <p className={styles.muted}>{c.description}</p>
        <div className={styles.meta}>
          <span><GraduationCap size={14} /> {c.lessonCount} lessons</span>
          <span><Award size={14} /> Exam: {c.questionCount} questions, pass mark {c.passMarkPercent}%</span>
          <span>{c.enrolledCount} students</span>
          {c.estimatedMinutes ? <span>About {c.estimatedMinutes >= 60 ? `${Math.floor(c.estimatedMinutes / 60)} h ${c.estimatedMinutes % 60 ? `${c.estimatedMinutes % 60} min` : ""}` : `${c.estimatedMinutes} min`} (tutor's estimate)</span> : null}
          {c.rating ? <span>★ {c.rating.avg} ({c.rating.count} verified review{c.rating.count === 1 ? "" : "s"})</span> : null}
        </div>
        {c.adminNote && c.isMine && <p className={styles.reject}>Admin note: {c.adminNote}</p>}
      </div>

      {/* what you get, before you pay */}
      {(c.outcomes.length > 0 || c.requirements) && (
        <div className={studyStyles.card}>
          {c.outcomes.length > 0 && (
            <>
              <strong>What you'll be able to do</strong>
              <ul className={studyStyles.list}>{c.outcomes.map((o, i) => <li key={i}>{o}</li>)}</ul>
            </>
          )}
          {c.requirements && (
            <>
              <strong>Requirements</strong>
              <p className={studyStyles.muted} style={{ whiteSpace: "pre-wrap" }}>{c.requirements}</p>
            </>
          )}
          <p className={`${studyStyles.muted} ${studyStyles.small}`}>Outcomes, requirements and time are provided by the tutor and are not verified by Klassroot.</p>
        </div>
      )}

      <div className={studyStyles.card}>
        <div className={studyStyles.between}>
          <div className={studyStyles.me}>
            <UserAvatar name={c.creatorName} url={c.creatorAvatarUrl} className={styles.avatar} />
            <div className={studyStyles.lineMain}>
              {c.byKlassroot ? <ByKlassroot size={18} /> : <b>{c.creatorName}</b>}
              <span className={`${studyStyles.muted} ${studyStyles.small}`}>
                {c.byKlassroot ? "Published and verified by Klassroot" : c.tutorHeadline ? `${c.tutorHeadline} (written by the tutor)` : "Approved tutor"}
              </span>
            </div>
          </div>
          {!c.byKlassroot && (
            <Button size="sm" variant="outline" onClick={() => setShowTutor(!showTutor)}>{showTutor ? "Hide tutor profile" : c.hasSample ? "View profile and teaching sample" : "View tutor profile"}</Button>
          )}
        </div>
        {showTutor && !c.byKlassroot && <TutorProfileView tutorId={c.creatorId} />}
      </div>

      {!c.access && (
        <div className={studyStyles.card}>
          <strong>Price and refunds</strong>
          <span className={studyStyles.price}>{c.priceKobo === 0 ? "Free" : formatNaira(c.priceKobo)}</span>
          <p className={studyStyles.muted}>
            Later, if you choose to take the exam: exam fee {c.examFeeKobo === 0 ? "free" : formatNaira(c.examFeeKobo)}, certificate {c.certificateFeeKobo === 0 ? "free" : formatNaira(c.certificateFeeKobo)}. Both are paid only when you reach them.
          </p>
          <div className={studyStyles.unverified}>
            <b>Refund terms:</b> you can ask for a refund of the course price within {c.refundDays} days of buying it, as long as you haven't paid for or taken the exam. Exam and certificate fees are not refundable. An admin reviews every request.
          </div>
          <Button
            disabled={enroll.isPending}
            onClick={() =>
              window.confirm(
                `Pay ${c.priceKobo === 0 ? "nothing (free)" : formatNaira(c.priceKobo)} from your balance to enroll in "${c.title}"?\n\nRefunds: within ${c.refundDays} days, before you pay for or take the exam. Exam and certificate fees are not refundable.`
              ) && enroll.mutate({ courseId: c.id })
            }
          >
            {c.priceKobo === 0 ? "Enroll for free" : `Enroll for ${formatNaira(c.priceKobo)}`}
          </Button>
        </div>
      )}

      {needFunds && <AddFundsPanel />}

      {c.status === "published" && <InviteShare kind="course" id={c.id} title={c.title} free={c.priceKobo <= 0} owner={c.isMine} />}

      {c.isEnrolled && c.priceKobo > 0 && e && e.attemptsUsed === 0 && !(c.examFeeKobo > 0 && e.examPaid) && (
        <RefundRequestForm kind="course" targetId={c.id} title={c.title} />
      )}

      {c.isEnrolled && <LearnerProgress courseId={c.id} />}

      <strong>Course outline: {c.lessons.length} lesson{c.lessons.length === 1 ? "" : "s"}</strong>
      {c.lessons.map((l) => (
        <div key={l.id} className={`${styles.lesson} ${l.completed ? styles.lessonDone : ""}`}>
          <div className={styles.lessonHead}>
            <strong>{l.position}. {l.title}</strong>
            {l.completed && <CheckCircle2 size={18} color="var(--success)" />}
          </div>
          {c.access ? (
            <>
              <div className={styles.lessonBody}>{l.content}</div>
              {l.videoPlayUrl && (
                <video src={l.videoPlayUrl} controls preload="metadata" playsInline style={{ width: "100%", borderRadius: "var(--radius-md)", background: "#000" }} />
              )}
              {l.videoUrl && (
                <Button asChild size="sm" variant="outline"><a href={l.videoUrl} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Watch video</a></Button>
              )}
              {c.isEnrolled && !l.completed && (
                <Button size="sm" disabled={complete.isPending} onClick={() => complete.mutate({ courseId: c.id, lessonId: l.id })}>Mark as complete</Button>
              )}
              {c.isEnrolled && l.completed && l.quizQuestions > 0 && (
                quizLesson === l.id ? (
                  <LessonQuiz courseId={c.id} lessonId={l.id} title={l.title} onClose={() => setQuizLesson(null)} />
                ) : (
                  <Button size="sm" variant="outline" onClick={() => setQuizLesson(l.id)}>Take the lesson quiz ({l.quizQuestions} question{l.quizQuestions === 1 ? "" : "s"})</Button>
                )
              )}
              {c.isEnrolled && l.quizQuestions > 0 && <QuizAttempts courseId={c.id} lessonId={l.id} />}
              {c.isEnrolled && !l.completed && l.quizQuestions > 0 && <span className={styles.muted}>A short quiz unlocks when you finish this lesson.</span>}
            </>
          ) : (
            <span className={styles.muted}>
              Enroll to unlock this lesson.{l.quizQuestions > 0 ? ` Includes a ${l.quizQuestions}-question quiz.` : ""}
            </span>
          )}
        </div>
      ))}

      {c.isEnrolled && e && (
        <div className={styles.card}>
          <strong>Exam and certificate</strong>
          <p className={styles.muted}>
            {c.questionCount} questions · {c.examMinutes} minutes · pass mark {c.passMarkPercent}% · {e.attemptsUsed}/{c.maxAttempts} attempts used
            {e.bestScore !== null ? ` · best score ${e.bestScore}%` : ""}
          </p>

          {examOpen ? (
            <ExamRunner courseId={c.id} onClose={() => { setExamOpen(false); refresh(); }} />
          ) : e.passed ? (
            <>
              <Badge variant="success">Exam passed</Badge>
              {e.certificateCode && e.certificateUnlocked ? (
                <Button asChild><Link to={`/certificate/${e.certificateCode}`}><Award size={16} /> View certificate</Link></Button>
              ) : (
                <Button disabled={payCert.isPending} onClick={() => payCert.mutate({ courseId: c.id })}>
                  Unlock certificate for {formatNaira(c.certificateFeeKobo)}
                </Button>
              )}
            </>
          ) : !e.allLessonsDone ? (
            <p className={styles.muted}>Complete all lessons to unlock the exam.</p>
          ) : !e.examPaid ? (
            <Button disabled={payExam.isPending} onClick={() => payExam.mutate({ courseId: c.id })}>Pay exam fee {formatNaira(c.examFeeKobo)}</Button>
          ) : (
            <Button onClick={() => window.confirm(`Start the exam now? You'll have ${c.examMinutes} minutes and the timer can't be paused.`) && setExamOpen(true)}>
              {e.attemptsUsed > 0 ? "Try the exam again" : "Start exam"}
            </Button>
          )}
        </div>
      )}

      {c.status === "published" && <CourseReviews courseId={c.id} />}
    </div>
  );
};