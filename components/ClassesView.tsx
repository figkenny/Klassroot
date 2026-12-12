import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, ExternalLink, Landmark, PlusCircle, Send, Users, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { TutorPanel } from "./TutorPanel";
import { ClassroomBoard } from "./ClassroomBoard";
import { ClassLiveCount } from "./ClassLiveCount";
import { ByKlassroot } from "./KlassrootBadge";
import { useRealtimeRefreshGrants } from "./FlootRealtimeProvider";
import { AddFundsPanel } from "./AddFundsPanel";
import { TutorRecruitBanner } from "./TutorRecruitBanner";
import { StudentInviteBanner } from "./StudentInviteBanner";
import { useMe } from "../helpers/useMe";
import { UserAvatar } from "./UserAvatar";
import { formatNaira } from "../helpers/formatNaira";
import type { ClassItem } from "../helpers/classTypes";
import { getClasses } from "../endpoints/class/list_GET.schema";
import { getMyClasses } from "../endpoints/class/mine_GET.schema";
import { getTutorStatus } from "../endpoints/tutor/status_GET.schema";
import { postClassEnroll } from "../endpoints/class/enroll_POST.schema";
import { getKpSummary } from "../endpoints/kp/summary_GET.schema";
import { kpDiscount } from "../helpers/kpRules";
import { splitClassroomPrice } from "../helpers/classroomRules";
import { postClassClose } from "../endpoints/class/close_POST.schema";
import { postClassReopen } from "../endpoints/class/reopen_POST.schema";
import { RescheduleForm } from "./RescheduleForm";
import { RefundRequestForm } from "./RefundRequestForm";
import { ClassRoster } from "./ClassRoster";
import { InviteShare } from "./InviteShare";
import { settleInvites } from "../helpers/inviteStore";
import { positiveId, usePageQuery } from "../helpers/usePageQuery";
import styles from "./ClassesView.module.css";

const when = (iso: string) =>
  new Date(iso).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export const ClassesView = () => {
  const qc = useQueryClient();
  const { params, update } = usePageQuery();
  const requestedView = params.get("view");
  const view = requestedView === "mine" || requestedView === "teach" ? requestedView : "browse";
  const setView = (value: "browse" | "mine" | "teach") => update({ view: value === "browse" ? null : value });
  const [showFunds, setShowFunds] = useState(false);
  const boardId = positiveId(params.get("class"));
  const setBoardId = (id: number | null) => update({ class: id, lesson: null });
  const [reschedId, setReschedId] = useState<number | null>(null);
  const [rosterId, setRosterId] = useState<number | null>(null);
  const { data: me } = useMe();
  const refreshGrants = useRealtimeRefreshGrants();
  const browse = useQuery({ queryKey: ["classes", "list"], queryFn: getClasses, staleTime: 30 * 1000 });
  const mine = useQuery({ queryKey: ["classes", "mine"], queryFn: getMyClasses, staleTime: 30 * 1000 });
  const tutorStatus = useQuery({ queryKey: ["tutor", "status"], queryFn: getTutorStatus });
  // not applied yet: "Apply to Teach"; verified tutor: "Teach"; anyone mid-way (reviewing, course, fee): "Teaching status"
  const teachStage = tutorStatus.data?.stage;
  const teachLabel = teachStage === "active" ? "Teach" : teachStage === "none" || teachStage === "rejected" || !teachStage ? "Apply to Teach" : "Teaching status";

  const enroll = useMutation({
    mutationFn: postClassEnroll,
    onSuccess: () => {
      toast.success("You're enrolled! Find the class link under My classes.");
      refreshGrants(); // start receiving this class's live updates right away
      qc.invalidateQueries({ queryKey: ["classes"] });
      qc.invalidateQueries({ queryKey: ["kp"] });
      qc.invalidateQueries({ queryKey: ["me"] });
      qc.invalidateQueries({ queryKey: ["worker"] });
      qc.invalidateQueries({ queryKey: ["employer"] });
      settleInvites(() => qc.invalidateQueries({ queryKey: ["invite"] }));
    },
    onError: (e: Error) => {
      toast.error(e.message);
      if (e.message.startsWith("Insufficient Balance")) setShowFunds(true);
    },
  });
  const close = useMutation({
    mutationFn: postClassClose,
    onSuccess: () => {
      toast.success("Class closed to new students");
      qc.invalidateQueries({ queryKey: ["classes"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const reopen = useMutation({
    mutationFn: postClassReopen,
    onSuccess: () => {
      toast.success("Class reopened. Students can enroll again while seats are free.");
      qc.invalidateQueries({ queryKey: ["classes"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Klassroot Points can cover part of Klassroot's own fee on a class
  const kp = useQuery({ queryKey: ["kp", "summary"], queryFn: getKpSummary, staleTime: 60 * 1000, retry: false });
  const buy = (c: ClassItem) => {
    const d = c.priceKobo > 0 ? kpDiscount(kp.data?.available ?? 0, splitClassroomPrice(c.priceKobo).feeKobo) : { discountKobo: 0, kpUsed: 0 };
    const useKp = d.discountKobo > 0;
    const message = useKp
      ? `Pay ${formatNaira(c.priceKobo - d.discountKobo)} from your balance plus ${d.kpUsed.toLocaleString()} Klassroot Points (saves ${formatNaira(d.discountKobo)}) to join "${c.title}"?`
      : `Pay ${formatNaira(c.priceKobo)} from your balance to join "${c.title}"?`;
    // free classes: no payment and no question, you just join
    if (c.priceKobo <= 0 || window.confirm(message)) {
      enroll.mutate({ classId: c.id, useKp });
    }
  };

  const card = (c: ClassItem, extra?: React.ReactNode) => (
    <li key={c.id} id={`class-${c.id}`} className={styles.card}>
      <div className={styles.top}>
        <strong className={styles.title}>{c.title}</strong>
        <span className={styles.price}>{c.priceKobo <= 0 ? "Free" : formatNaira(c.priceKobo)}</span>
      </div>
      <div className={styles.tutor}>
        <UserAvatar name={c.tutorName} url={c.tutorAvatarUrl} className={styles.avatar} />
        {c.byKlassroot ? <ByKlassroot /> : <span>{c.tutorName}</span>}
        <Badge variant="outline">{c.subject}</Badge>
      </div>
      <p className={styles.desc}>{c.description}</p>
      <div className={styles.meta}>
        <span><CalendarClock size={14} /> {c.durationMinutes > 0 ? `${when(c.startsAt)} · ${c.durationMinutes} min` : "Always open · no start time"}</span>
        <span><Users size={14} /> {c.capacity > 0 ? `${c.seatsLeft} of ${c.capacity} seats left` : `${c.enrolled} ${c.enrolled === 1 ? "student" : "students"} · open to all`}</span>
        {(c.isMine || c.isEnrolled) && <ClassLiveCount classId={c.id} />}
        {c.status === "published" && c.durationMinutes > 0 && new Date(c.startsAt).getTime() < Date.now() && <Badge variant="warning">Started. Still open to join</Badge>}
        {c.enrollUntil && <span>Enrollment closes {when(c.enrollUntil)}</span>}
      </div>
      {extra}
      {c.status === "published" && <InviteShare kind="class" id={c.id} title={c.title} free={c.priceKobo <= 0} owner={c.isMine} />}
      {(c.isMine || c.isEnrolled) && (
        <div>
          <Button size="sm" variant="outline" onClick={() => setBoardId(c.id)}>Open classroom discussion</Button>
        </div>
      )}
      {c.isEnrolled && !c.isMine && c.priceKobo > 0 && new Date(c.startsAt).getTime() > Date.now() && (
        <RefundRequestForm kind="class" targetId={c.id} title={c.title} />
      )}
    </li>
  );

  if (boardId !== null) return <ClassroomBoard classId={boardId} onBack={() => setBoardId(null)} />;

  return (
    <div className={styles.wrap}>
      <div className={styles.seg}>
        <Button size="sm" variant={view === "browse" ? "primary" : "outline"} onClick={() => setView("browse")}>Browse</Button>
        <Button size="sm" variant={view === "mine" ? "primary" : "outline"} onClick={() => setView("mine")}>My classes</Button>
        <Button size="sm" variant={view === "teach" ? "primary" : "outline"} onClick={() => setView("teach")}>{teachLabel}</Button>
      </div>

      {view === "browse" && (
        <div className={styles.balanceBar}>
          <div className={styles.balanceIcon}><Wallet size={24} strokeWidth={2.5} /></div>
          <div className={styles.balanceText}>
            <span className={styles.balanceLabel}>AVAILABLE BALANCE</span>
            <span className={styles.balanceAmount}>{formatNaira(me?.balanceKobo ?? 0)}</span>
            <span className={styles.balanceSub}>To spend on Klassroot</span>
          </div>
          <div className={styles.withdrawBox}>
            <span className={styles.withdrawLabel}>WITHDRAWABLE</span>
            <span className={styles.withdrawAmount}>{formatNaira(me?.withdrawableKobo ?? 0)}</span>
            <span className={styles.balanceSub}>Earnings you can cash out</span>
          </div>
          <div className={styles.balanceActions}>
            <Button size="sm" variant="secondary" className={styles.balanceBtn} onClick={() => setShowFunds((v) => !v)}>
              <PlusCircle size={16} /> {showFunds ? "Hide" : "Add funds"}
            </Button>
            <Button asChild size="sm" variant="secondary" className={styles.balanceBtn}>
              <a href="/dashboard?tab=wallet#send"><Send size={16} /> Send</a>
            </Button>
            <Button asChild size="sm" variant="secondary" className={styles.balanceBtn}>
              <a href="/dashboard?tab=wallet#withdraw"><Landmark size={16} /> Withdraw</a>
            </Button>
          </div>
        </div>
      )}
      {view === "browse" && showFunds && <AddFundsPanel />}
      {view === "browse" && <TutorRecruitBanner />}
      {view === "browse" && <StudentInviteBanner />}

      {view === "browse" &&
        (!browse.data ? (
          <Skeleton style={{ height: 160 }} />
        ) : browse.data.items.length === 0 ? (
          <Panel><p className={styles.muted}>No classes are open right now. Check back soon, or apply to teach.</p></Panel>
        ) : (
          <ul className={styles.list}>
            {browse.data.items.map((c) =>
              card(
                c,
                c.isMine ? (
                  <Badge variant="secondary">Your class</Badge>
                ) : c.isEnrolled ? (
                  <div className={styles.actions}>
                    <Badge variant="success">Enrolled</Badge>
                    {c.joinLink && (
                      <Button asChild size="sm"><a href={c.joinLink} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Join class</a></Button>
                    )}
                  </div>
                ) : (
                  <Button
                    disabled={enroll.isPending || c.seatsLeft === 0 || (!!c.enrollUntil && new Date(c.enrollUntil).getTime() <= Date.now())}
                    onClick={() => buy(c)}
                  >
                    {c.seatsLeft === 0
                      ? "Class full"
                      : c.enrollUntil && new Date(c.enrollUntil).getTime() <= Date.now()
                        ? "Enrollment closed"
                        : c.priceKobo <= 0
                          ? "Join for free"
                          : `Pay ${formatNaira(c.priceKobo)} to join`}
                  </Button>
                )
              )
            )}
          </ul>
        ))}

      {view === "mine" &&
        (!mine.data ? (
          <Skeleton style={{ height: 160 }} />
        ) : (
          <>
            <Panel title="Classes I joined">
              {mine.data.learning.length === 0 ? (
                <p className={styles.muted}>You haven't joined a class yet.</p>
              ) : (
                <ul className={styles.list}>
                  {mine.data.learning.map((c) =>
                    card(
                      c,
                      c.joinLink ? (
                        <Button asChild size="sm"><a href={c.joinLink} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Join class</a></Button>
                      ) : (
                        <p className={styles.muted}>Your tutor hasn't added the class link yet. Message them in Chat.</p>
                      )
                    )
                  )}
                </ul>
              )}
            </Panel>
            {mine.data.teaching.length > 0 && (
              <Panel title="Classes I teach">
                <ul className={styles.list}>
                  {mine.data.teaching.map((c) =>
                    card(
                      c,
                      <>
                        <div className={styles.actions}>
                          <Badge variant="outline">{c.enrolled} enrolled</Badge>
                          <Badge variant="success">Earned {formatNaira(c.earnedKobo)}</Badge>
                          <Badge variant={c.status === "published" ? "secondary" : "outline"}>{c.status === "published" ? "open for enrollment" : "closed"}</Badge>
                          <Button size="sm" variant="outline" onClick={() => setReschedId(reschedId === c.id ? null : c.id)}>
                            Reschedule
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setRosterId(rosterId === c.id ? null : c.id)}>
                            Students
                          </Button>
                          {c.status === "published" ? (
                            <Button size="sm" variant="outline" disabled={close.isPending} onClick={() => close.mutate({ classId: c.id })}>
                              Close to new students
                            </Button>
                          ) : (
                            <Button size="sm" variant="outline" disabled={reopen.isPending} onClick={() => reopen.mutate({ classId: c.id })}>
                              Reopen enrollment
                            </Button>
                          )}
                        </div>
                        {reschedId === c.id && <RescheduleForm item={c} onDone={() => setReschedId(null)} />}
                        {rosterId === c.id && <ClassRoster classId={c.id} />}
                      </>
                    )
                  )}
                </ul>
              </Panel>
            )}
          </>
        ))}

      {view === "teach" && <TutorPanel />}
    </div>
  );
};