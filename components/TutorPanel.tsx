import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Check, Circle, FileText } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { AddFundsPanel } from "./AddFundsPanel";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { formatNaira } from "../helpers/formatNaira";
import { postTrainingStart } from "../endpoints/tutor/training_start_POST.schema";
import { postTutorFeePay } from "../endpoints/tutor/fee_pay_POST.schema";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./Select";
import { CLASS_SUBJECTS } from "../helpers/classSubjects";
import { Skeleton } from "./Skeleton";
import { Textarea } from "./Textarea";
import { TutorCredentials } from "./TutorCredentials";
import { MAX_CLASS_PRICE_KOBO, MAX_CV_BYTES, MIN_CLASS_PRICE_KOBO, type CvType } from "../helpers/classroomRules";
import { getTutorStatus } from "../endpoints/tutor/status_GET.schema";
import { postCvUpload } from "../endpoints/tutor/cv_upload_POST.schema";
import { postTutorApply } from "../endpoints/tutor/apply_POST.schema";
import { CLASS_LIMITS, firstClassProblem, postClassCreate } from "../endpoints/class/create_POST.schema";
import { useRealtimeRefreshGrants } from "./FlootRealtimeProvider";
import { TutorGuides } from "./TutorGuides";
import styles from "./TutorPanel.module.css";

const extOf = (name: string): CvType | null => {
  const e = name.toLowerCase().split(".").pop();
  return e === "pdf" || e === "doc" || e === "docx" ? e : null;
};

const ApplyForm = ({ initial }: { initial: Record<string, string | number> | null }) => {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [headline, setHeadline] = useState(String(initial?.headline ?? ""));
  const [bio, setBio] = useState(String(initial?.bio ?? ""));
  const [subjects, setSubjects] = useState(String(initial?.subjects ?? ""));
  const [years, setYears] = useState(String(initial?.experienceYears ?? "0"));
  const [quals, setQuals] = useState(String(initial?.qualifications ?? ""));
  const [cv, setCv] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = useMutation({
    mutationFn: postTutorApply,
    onSuccess: () => {
      toast.success("Application sent. The Tutor Assistant will review it within 15 minutes.");
      qc.invalidateQueries({ queryKey: ["tutor"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = async () => {
    // the CV is optional; check it only when the applicant chose one
    const type = cv ? extOf(cv.name) : null;
    if (cv && !type) {
      toast.error("Your CV must be a PDF, DOC or DOCX file.");
      return;
    }
    if (cv && cv.size > MAX_CV_BYTES) {
      toast.error("Your CV is too large. Please upload a file under 5 MB.");
      return;
    }
    setBusy(true);
    try {
      let cvKey = "";
      if (cv && type) {
        const slot = await postCvUpload({ sizeBytes: cv.size, fileType: type });
        const put = await fetch(slot.presignedUrl, { method: "PUT", headers: slot.headers, body: cv });
        if (!put.ok) throw new Error("Your CV couldn't be uploaded. Check your connection and try again, or remove it and apply without a CV.");
        cvKey = slot.cvKey;
      }
      await apply.mutateAsync({
        headline,
        bio,
        subjects,
        experienceYears: Math.max(0, Math.round(Number(years) || 0)),
        qualifications: quals,
        cvKey,
        cvName: cv ? cv.name.slice(0, 120) : "",
      });
    } catch (e) {
      if (e instanceof Error && !apply.isError) toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.form}>
      <Input placeholder="Headline, e.g. WAEC Mathematics tutor with 5 years' experience" value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={100} />
      <Textarea rows={4} placeholder="About you and how you teach (at least 30 characters)" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={1000} />
      <Input placeholder="Subjects you can teach, e.g. Maths, Physics" value={subjects} onChange={(e) => setSubjects(e.target.value)} maxLength={200} />
      <Input type="number" inputMode="numeric" placeholder="Years of teaching experience" value={years} onChange={(e) => setYears(e.target.value)} />
      <Textarea rows={2} placeholder="Qualifications and certificates (optional)" value={quals} onChange={(e) => setQuals(e.target.value)} maxLength={500} />
      <input
        ref={fileRef}
        type="file"
        accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          e.target.value = "";
          if (f) setCv(f);
        }}
      />
      <div className={styles.cvRow}>
        <Button variant="outline" onClick={() => fileRef.current?.click()}>
          <FileText size={16} /> {cv ? "Change CV" : "Upload your CV (optional)"}
        </Button>
        {cv ? (
          <>
            <span className={styles.muted}>{cv.name}</span>
            <Button variant="ghost" size="sm" onClick={() => setCv(null)}>Remove</Button>
          </>
        ) : (
          <span className={styles.muted}>PDF or Word, under 5 MB. You can apply without one.</span>
        )}
      </div>
      <Button disabled={busy || apply.isPending} onClick={submit}>
        {busy ? "Sending…" : "Submit application"}
      </Button>
    </div>
  );
};

const CreateClassForm = () => {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const refreshGrants = useRealtimeRefreshGrants();
  const [subject, setSubject] = useState("");
  const [level, setLevel] = useState<"secondary" | "higher">("secondary");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [capacity, setCapacity] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [duration, setDuration] = useState("60");
  const [link, setLink] = useState("");
  const [until, setUntil] = useState("");

  const create = useMutation({
    mutationFn: postClassCreate,
    onSuccess: () => {
      toast.success("Your classroom is now open for enrollment");
      refreshGrants(); // start receiving this class's live updates right away
      setTitle("");
      setDescription("");
      setPrice("");
      setLink("");
      qc.invalidateQueries({ queryKey: ["classes"] });
    },
    // never show raw technical text: a form error is turned into a plain sentence
    onError: (e: Error) => toast.error(e.name === "ZodError" ? "Please check the form: one of the fields isn't filled in correctly." : e.message),
  });

  const submit = () => {
    if (!subject) {
      toast.error(level === "higher" ? "Enter the course, e.g. MAT 101: Elementary Mathematics I." : "Choose the subject this class teaches.");
      return;
    }
    const body = {
      title,
      level,
      subject,
      description,
      priceKobo: price.trim() ? Math.round(Number(price) * 100) : Number.NaN,
      capacity: capacity.trim() ? Math.floor(Number(capacity)) : 0,
      // no start time = an open class, always available
      startsAt: startsAt ? new Date(startsAt).toISOString() : undefined,
      durationMinutes: startsAt ? Math.floor(Number(duration)) : undefined,
      joinLink: link,
      enrollUntil: until ? new Date(until).toISOString() : undefined,
    };
    // say plainly which field is wrong before anything is sent
    const problem = firstClassProblem(body);
    if (problem) {
      toast.error(problem);
      return;
    }
    create.mutate(body);
  };

  const L = CLASS_LIMITS;
  const count = (n: number, min: number, max: number) => (
    <span className={styles.muted} style={{ fontSize: "0.8rem" }}>
      {n} / {max.toLocaleString("en-NG")} characters · write {min} to {max.toLocaleString("en-NG")}
    </span>
  );

  return (
    <div className={styles.form}>
      <div>
        <Input placeholder="Class title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={L.title.max} aria-label="Class title" />
        {count(title.length, L.title.min, L.title.max)}
      </div>
      <div>
        <label className={styles.muted}>Who do you teach?</label>
        <Select value={level} onValueChange={(v) => { setLevel(v === "higher" ? "higher" : "secondary"); setSubject(""); }}>
          <SelectTrigger aria-label="Teaching level"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="secondary">Senior secondary school (SS1 to SS3)</SelectItem>
            <SelectItem value="higher">University or other higher institution</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {level === "secondary" ? (
        <div>
          <label className={styles.muted}>Subject (one subject per class)</label>
          <Select value={subject} onValueChange={setSubject}>
            <SelectTrigger aria-label="Class subject"><SelectValue placeholder="Choose the subject this class teaches" /></SelectTrigger>
            <SelectContent>
              {CLASS_SUBJECTS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      ) : (
        <div>
          <label className={styles.muted}>Course (one course per class)</label>
          <Input placeholder="Course code and title, e.g. MAT 101: Elementary Mathematics I" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={L.subject.max} />
          {count(subject.length, L.subject.min, L.subject.max)}
        </div>
      )}
      <div>
        <Textarea rows={4} placeholder="What will students learn?" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={L.description.max} aria-label="Description" />
        {count(description.length, L.description.min, L.description.max)}
      </div>
      <div className={styles.row2}>
        <div>
          <Input type="number" inputMode="decimal" placeholder={`Price per student (₦, min ${MIN_CLASS_PRICE_KOBO / 100})`} value={price} onChange={(e) => setPrice(e.target.value)} aria-label="Price per student in naira" />
          <span className={styles.muted} style={{ fontSize: "0.8rem" }}>Price in naira, lowest ₦{(MIN_CLASS_PRICE_KOBO / 100).toLocaleString("en-NG")}, highest ₦{(MAX_CLASS_PRICE_KOBO / 100).toLocaleString("en-NG")}</span>
        </div>
        <div>
          <Input type="number" inputMode="numeric" placeholder="Student limit (optional, empty = no limit)" value={capacity} onChange={(e) => setCapacity(e.target.value)} aria-label="Student limit" />
          <span className={styles.muted} style={{ fontSize: "0.8rem" }}>Whole number up to {L.capacity.max.toLocaleString("en-NG")}, or empty for no limit</span>
        </div>
      </div>
      <label className={styles.muted}>Start time (optional). Leave empty for a class that is always open, with no start time.</label>
      <div className={styles.row2}>
        <Input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} aria-label="Start time (optional)" />
        {startsAt ? (
          <div>
            <Input type="number" inputMode="numeric" placeholder="Minutes" value={duration} onChange={(e) => setDuration(e.target.value)} aria-label="Class length in minutes" />
            <span className={styles.muted} style={{ fontSize: "0.8rem" }}>Length: {L.duration.min} to {L.duration.max} minutes</span>
          </div>
        ) : (
          <span />
        )}
      </div>
      <div>
        <Input placeholder="Class link (Zoom, Google Meet, video…) shown only to students who joined" value={link} onChange={(e) => setLink(e.target.value)} aria-label="Class link" />
        <span className={styles.muted} style={{ fontSize: "0.8rem" }}>Optional. Must start with https://</span>
      </div>
      <div>
        <label className={styles.muted}>Stop taking new students at (optional)</label>
        <Input type="datetime-local" value={until} onChange={(e) => setUntil(e.target.value)} aria-label="Stop enrolling at" />
      </div>
      <Button disabled={create.isPending} onClick={submit}>Open classroom</Button>
    </div>
  );
};

type TutorStatus = Awaited<ReturnType<typeof getTutorStatus>>;

// After approval: free training course -> appointment letter -> one-time platform fee -> can teach.
const Onboarding = ({ s }: { s: TutorStatus }) => {
  const qc = useQueryClient();
  const [showFunds, setShowFunds] = useState(false);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["tutor"] });
    qc.invalidateQueries({ queryKey: ["me"] });
    qc.invalidateQueries({ queryKey: ["courses"] });
  };

  const start = useMutation({
    mutationFn: postTrainingStart,
    onSuccess: (r) => {
      window.location.href = `/dashboard?tab=courses&course=${r.courseId}`;
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const payFee = useMutation({
    mutationFn: postTutorFeePay,
    onSuccess: () => {
      toast.success("Done. You're now a certified Klassroot tutor!");
      refresh();
    },
    onError: (e: Error) => {
      toast.error(e.message);
      if (e.message.startsWith("Insufficient Balance")) setShowFunds(true);
    },
  });

  const fee = s.fee.amountKobo;
  // the platform fee is only mentioned once the course exam is passed
  const passed = !!s.training?.passed;
  const steps = [
    { label: "Application approved", done: true },
    { label: "Pass the free Introduction to Desktop Publishing exam and get your certificate", done: passed },
    ...(passed
      ? [
          { label: `Pay the one-time platform fee (${formatNaira(fee)})`, done: s.fee.paid },
          { label: "Get your appointment letter and Klassroot teaching certification", done: !!s.appointment },
        ]
      : []),
    { label: "Open paid classes and create courses", done: s.canTeach },
  ];

  return (
    <>
      <Panel title="Become a certified Klassroot tutor">
        <p className={styles.muted}>
          <Badge variant="success">Approved</Badge> Congratulations! Finish these steps to start teaching.
        </p>
        <ol className={styles.steps}>
          {steps.map((st) => (
            <li key={st.label} className={st.done ? styles.stepDone : styles.step}>
              <span className={styles.tick}>{st.done ? <Check size={14} /> : <Circle size={14} />}</span>
              {st.label}
            </li>
          ))}
        </ol>

        {s.stage === "training" && (
          <>
            <p className={styles.muted}>
              The course is free. It has 2 short lessons and a 20-question exam that lasts 10 minutes (pass mark 70%). When you pass, you get a Klassroot
              certificate.
            </p>
            <Button disabled={start.isPending || !s.training?.courseId} onClick={() => start.mutate()}>
              {start.isPending ? "Opening…" : s.training?.enrolled ? "Continue the free course" : "Start the free course"}
            </Button>
          </>
        )}

        {s.stage === "fee" && (
          <>
            {s.training?.certificateCode && (
              <div className={styles.cvRow}>
                <Button asChild variant="outline">
                  <Link to={`/certificate/${s.training.certificateCode}`}><Award size={16} /> My course certificate</Link>
                </Button>
              </div>
            )}
            {fee === 0 ? (
              <p className={styles.muted}>
                Congratulations, you passed! Klassroot has waived your platform fee, so you pay <strong>{formatNaira(0)}</strong>. Press the button to
                get your appointment letter and start teaching.
              </p>
            ) : (
              <p className={styles.muted}>
                Congratulations, you passed! To get your appointment letter and start teaching, you need to pay the one-time platform fee of{" "}
                <strong>{formatNaira(fee)}</strong> from your balance. Until then you can't open paid classes or create courses.
                Your balance: <strong>{formatNaira(s.balanceKobo)}</strong>.
              </p>
            )}
            <div className={styles.cvRow}>
              <Button
                disabled={payFee.isPending}
                onClick={() => {
                  if (fee === 0) {
                    payFee.mutate();
                    return;
                  }
                  if (s.balanceKobo < fee) {
                    toast.error("Insufficient Balance, Add Funds to Your Account");
                    setShowFunds(true);
                    return;
                  }
                  if (window.confirm(`Pay ${formatNaira(fee)} from your balance to activate your teaching certification? This fee is one-time and not refundable.`)) {
                    payFee.mutate();
                  }
                }}
              >
                {payFee.isPending ? "Working…" : fee === 0 ? "Get my appointment letter" : `Pay ${formatNaira(fee)} to get my appointment letter`}
              </Button>
              {fee > 0 && <Button variant="outline" onClick={() => setShowFunds((v) => !v)}>{showFunds ? "Hide add funds" : "Add funds"}</Button>}
            </div>
          </>
        )}
      </Panel>
      {passed && <TutorCredentials s={s} />}
      {s.stage === "fee" && showFunds && <AddFundsPanel />}
    </>
  );
};

export const TutorPanel = () => {
  const q = useQuery({ queryKey: ["tutor", "status"], queryFn: getTutorStatus });
  const [editing, setEditing] = useState(false);
  useEffect(() => setEditing(false), [q.data?.status]);

  if (!q.data) return <Skeleton style={{ height: 160 }} />;
  const s = q.data;

  if (!s.eligible) {
    return (
      <Panel title="Teach on Klassroot">
        <p className={styles.muted}>Tutor accounts are available to worker accounts. Sign up as a worker to teach.</p>
      </Panel>
    );
  }

  if (s.status === "approved" && s.canTeach) {
    return (
    <>
      <Panel title="Open a paid classroom">
        <p className={styles.muted}>
          <Badge variant="success">Certified Klassroot tutor</Badge> Students pay from their balance and you're credited automatically
          after Klassroot's service fee.
        </p>
        <p className={styles.muted}>
          New to teaching here? <a href="#tutor-guides" style={{ fontWeight: 700 }}>Read the tutor guides</a>: how to create a class, a lesson, and classwork, tests or homework.
        </p>
        {s.appointment && (
          <Link to={`/appointment/${s.appointment.code}`} className={styles.letter}>
            <span className={styles.letterSeal}><Award size={30} strokeWidth={2.5} /></span>
            <span className={styles.letterText}>
              <strong>View your appointment letter</strong>
              <span>Your official Klassroot teaching certification. Open it to print or save as PDF.</span>
            </span>
            <span className={styles.letterGo}>Open</span>
          </Link>
        )}
        <CreateClassForm />
      </Panel>
      <div id="tutor-guides"><TutorGuides /></div>
      <TutorCredentials s={s} />
    </>
    );
  }

  if (s.status === "approved") return <Onboarding s={s} />;

  if (s.status === "pending" && !editing) {
    return (
      <Panel title="Tutor application">
        {s.reviewedByAssistant ? (
          <p className={styles.muted}>
            <Badge variant="warning">With an admin</Badge> The Tutor Assistant has passed your application to an admin for a closer look. You'll get a notification
            as soon as it is decided.
          </p>
        ) : (
          <p className={styles.muted}>
            <Badge variant="warning">Under review</Badge> The Tutor Assistant is reviewing your application. This normally takes a few minutes and never more
            than 15 minutes. You'll get a notification when it is done.
          </p>
        )}
        {s.application && <p className={styles.muted}><strong>{s.application.headline}</strong></p>}
        <div className={styles.cvRow}>
          <Button variant="outline" size="sm" onClick={() => q.refetch()}>Check status</Button>
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>Update my application</Button>
        </div>
      </Panel>
    );
  }

  return (
    <Panel title={s.status === "rejected" ? "Apply again" : "Apply to teach"}>
      {s.status === "rejected" && (
        <p className={styles.reject}>Your last application wasn't approved. {s.adminNote}</p>
      )}
      <p className={styles.muted}>
        Tell us what you teach (adding your CV is optional). The Tutor Assistant reviews every application within 15 minutes. Once approved you
        take a free course (Introduction to Desktop Publishing) and, when you pass, you get your certificate.
      </p>
      <ApplyForm initial={s.application as unknown as Record<string, string | number> | null} />
    </Panel>
  );
};