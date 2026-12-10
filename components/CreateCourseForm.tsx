import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Sparkles, Trash2, Video } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Skeleton } from "./Skeleton";
import { Textarea } from "./Textarea";
import { MAX_VIDEO_BYTES, type VideoType } from "../helpers/classroomRules";
import { COURSE_CATEGORIES } from "../helpers/courseRules";
import { postCourseCreate } from "../endpoints/course/create_POST.schema";
import { postCourseUpdate } from "../endpoints/course/update_POST.schema";
import { getCourseForEdit } from "../endpoints/course/edit_GET.schema";
import { postVideoUpload } from "../endpoints/course/video_upload_POST.schema";
import { postAiLesson } from "../endpoints/ai/lesson_POST.schema";
import { postAiQuestions } from "../endpoints/ai/questions_POST.schema";
import { aiErrorHandler } from "../helpers/aiError";
import styles from "./CoursesView.module.css";

type LessonDraft = { id?: number; title: string; content: string; videoUrl: string; videoKey: string | null; videoName: string };
type QuestionDraft = { id?: number; question: string; options: string[]; correctIndex: number };

const emptyLesson = (): LessonDraft => ({ title: "", content: "", videoUrl: "", videoKey: null, videoName: "" });
const emptyQuestion = (): QuestionDraft => ({ question: "", options: ["", "", "", ""], correctIndex: 0 });
const kobo = (naira: string) => Math.round(Number(naira || "0") * 100);
const naira = (k: number) => (k === 0 ? "" : String(k / 100));

const videoTypeOf = (name: string): VideoType | null => {
  const e = name.toLowerCase().split(".").pop();
  return e === "mp4" || e === "webm" || e === "mov" ? e : null;
};

export const CreateCourseForm = ({
  isAdmin = false,
  editId,
  onDone,
}: {
  isAdmin?: boolean;
  editId?: number;
  onDone?: () => void;
}) => {
  const qc = useQueryClient();
  const videoRef = useRef<HTMLInputElement>(null);
  const [uploadingFor, setUploadingFor] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<string>(COURSE_CATEGORIES[0]);
  const [price, setPrice] = useState("");
  const [examFee, setExamFee] = useState("");
  const [certFee, setCertFee] = useState("");
  const [passMark, setPassMark] = useState("70");
  const [attempts, setAttempts] = useState("3");
  const [minutes, setMinutes] = useState("30");
  const [lessons, setLessons] = useState<LessonDraft[]>([emptyLesson()]);
  const [questions, setQuestions] = useState<QuestionDraft[]>([emptyQuestion(), emptyQuestion(), emptyQuestion()]);
  const [loaded, setLoaded] = useState(!editId);

  // Editing: load the whole course (including correct answers) into the form
  const existing = useQuery({
    queryKey: ["courses", "edit", editId],
    queryFn: () => getCourseForEdit(editId as number),
    enabled: !!editId,
    staleTime: 0,
  });
  useEffect(() => {
    const d = existing.data;
    if (!d || loaded) return;
    setTitle(d.title);
    setDescription(d.description);
    setCategory(d.category);
    setPrice(naira(d.priceKobo));
    setExamFee(naira(d.examFeeKobo));
    setCertFee(naira(d.certificateFeeKobo));
    setPassMark(String(d.passMarkPercent));
    setAttempts(String(d.maxAttempts));
    setMinutes(String(d.examMinutes));
    setLessons(
      d.lessons.map((l) => ({
        id: l.id,
        title: l.title,
        content: l.content,
        videoUrl: l.videoUrl,
        videoKey: l.videoKey,
        videoName: l.videoKey ? "Uploaded video" : "",
      }))
    );
    setQuestions(
      d.questions.map((q) => ({
        id: q.id,
        question: q.question,
        options: [...q.options, "", "", "", ""].slice(0, Math.max(4, q.options.length)),
        correctIndex: q.correctIndex,
      }))
    );
    setLoaded(true);
  }, [existing.data, loaded]);

  const done = (msg: string) => {
    toast.success(msg);
    qc.invalidateQueries({ queryKey: ["courses"] });
    qc.invalidateQueries({ queryKey: ["admin"] });
    onDone?.();
  };
  const create = useMutation({
    mutationFn: postCourseCreate,
    onSuccess: (r) => {
      done(r.status === "published" ? "Course published. Students can enroll now." : "Course submitted. An admin will review it before it goes live.");
      setTitle("");
      setDescription("");
      setLessons([emptyLesson()]);
      setQuestions([emptyQuestion(), emptyQuestion(), emptyQuestion()]);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const update = useMutation({
    mutationFn: postCourseUpdate,
    onSuccess: (r) =>
      done(r.status === "pending" ? "Saved. Your changes are waiting for admin review." : "Course updated. Your changes are live, and students already enrolled keep their access."),
    onError: (e: Error) => toast.error(e.message),
  });

  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [aiCount, setAiCount] = useState("8");
  const [aiLessonFor, setAiLessonFor] = useState<number | null>(null);
  const aiLesson = useMutation({
    mutationFn: postAiLesson,
    onMutate: () => setAiNotice(null),
    onSuccess: (r) => {
      if (r.mode === "lesson" && aiLessonFor !== null) {
        const i = aiLessonFor;
        setLessons((ls) => ls.map((l, j) => (j === i ? { ...l, title: l.title.trim() ? l.title : r.title, content: r.content } : l)));
        toast.success("Lesson drafted. Please read and edit it before you submit.");
      }
    },
    onError: aiErrorHandler(setAiNotice),
    onSettled: () => setAiLessonFor(null),
  });
  const aiQuestions = useMutation({
    mutationFn: postAiQuestions,
    onMutate: () => setAiNotice(null),
    onSuccess: (r) => {
      setQuestions((qs) => {
        const kept = qs.filter((q) => q.question.trim());
        const added = r.questions.map((q) => ({
          question: q.question,
          options: [...q.options, "", "", "", ""].slice(0, Math.max(4, q.options.length)),
          correctIndex: q.correctIndex,
        }));
        return [...kept, ...added];
      });
      toast.success(`${r.questions.length} questions added. Please check every answer before you submit.`);
    },
    onError: aiErrorHandler(setAiNotice),
  });

  const setLesson = (i: number, p: Partial<LessonDraft>) => setLessons((ls) => ls.map((l, j) => (i === j ? { ...l, ...p } : l)));
  const setQuestion = (i: number, p: Partial<QuestionDraft>) => setQuestions((qs) => qs.map((q, j) => (i === j ? { ...q, ...p } : q)));

  const pickVideo = async (file: File) => {
    const i = uploadingFor;
    if (i === null) return;
    const type = videoTypeOf(file.name);
    if (!type) {
      toast.error("Videos must be MP4, WebM or MOV files.");
      setUploadingFor(null);
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      toast.error("That video is larger than 100 MB. Compress it, or paste a YouTube link instead.");
      setUploadingFor(null);
      return;
    }
    try {
      const slot = await postVideoUpload({ sizeBytes: file.size, fileType: type });
      const put = await fetch(slot.presignedUrl, { method: "PUT", headers: slot.headers, body: file });
      if (!put.ok) throw new Error("The video couldn't be uploaded. Check your connection and try again.");
      setLesson(i, { videoKey: slot.videoKey, videoName: file.name });
      toast.success("Video uploaded");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not upload the video");
    } finally {
      setUploadingFor(null);
    }
  };

  const submit = () => {
    const body = {
      title,
      description,
      category: category as (typeof COURSE_CATEGORIES)[number],
      priceKobo: kobo(price),
      examFeeKobo: kobo(examFee),
      certificateFeeKobo: kobo(certFee),
      passMarkPercent: Math.round(Number(passMark)),
      maxAttempts: Math.round(Number(attempts)),
      examMinutes: Math.round(Number(minutes)),
      lessons: lessons.map((l) => ({ id: l.id, title: l.title, content: l.content, videoUrl: l.videoUrl, videoKey: l.videoKey })),
      // blank options are dropped; the "correct" marker follows the option it was on
      questions: questions.map((q) => {
        const kept = q.options.map((o, i) => ({ o: o.trim(), i })).filter((x) => x.o);
        const newCorrect = Math.max(0, kept.findIndex((x) => x.i === q.correctIndex));
        return { id: q.id, question: q.question, options: kept.map((x) => x.o), correctIndex: newCorrect };
      }),
    };
    if (editId) update.mutate({ ...body, id: editId });
    else create.mutate(body);
  };

  if (editId && !loaded) {
    return existing.error ? <p className={styles.reject}>{(existing.error as Error).message}</p> : <Skeleton style={{ height: 200 }} />;
  }
  const busy = create.isPending || update.isPending || uploadingFor !== null;

  return (
    <div className={styles.form}>
      <p className={styles.muted}>
        {isAdmin
          ? "Courses you create or edit go live immediately."
          : editId
            ? "Your changes go live as soon as you save. Students who already enrolled keep their access and progress, and prices they paid don't change."
            : "Your course goes live as soon as you publish it. Klassroot may edit or remove courses that break the rules."}{" "}
        Prices of ₦0 make that part free; otherwise the minimum is ₦500. Klassroot keeps its service fee from the course price,
        the exam fee and the certificate fee, and you receive the rest.
      </p>
      <Input placeholder="Course title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} />
      <Textarea rows={4} placeholder="What will students learn? (at least 30 characters)" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
      <select className={styles.row2} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
        {COURSE_CATEGORIES.map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
      </select>
      <div className={styles.row2}>
        <div><label className={styles.label}>Course price (₦)</label><Input type="number" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0 = free" /></div>
        <div><label className={styles.label}>Exam fee (₦)</label><Input type="number" inputMode="decimal" value={examFee} onChange={(e) => setExamFee(e.target.value)} placeholder="0 = free" /></div>
        <div><label className={styles.label}>Certificate fee (₦)</label><Input type="number" inputMode="decimal" value={certFee} onChange={(e) => setCertFee(e.target.value)} placeholder="0 = free" /></div>
        <div><label className={styles.label}>Pass mark (%)</label><Input type="number" inputMode="numeric" value={passMark} onChange={(e) => setPassMark(e.target.value)} /></div>
        <div><label className={styles.label}>Exam attempts</label><Input type="number" inputMode="numeric" value={attempts} onChange={(e) => setAttempts(e.target.value)} /></div>
        <div><label className={styles.label}>Exam time (minutes)</label><Input type="number" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} /></div>
      </div>

      <input
        ref={videoRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          e.target.value = "";
          if (f) void pickVideo(f);
          else setUploadingFor(null);
        }}
      />

      <strong>Lessons</strong>
      {lessons.map((l, i) => (
        <div key={l.id ?? `new-${i}`} className={styles.block}>
          <div className={styles.lessonHead}>
            <span className={styles.label}>Lesson {i + 1}</span>
            {lessons.length > 1 && (
              <Button size="sm" variant="ghost" aria-label="Remove lesson" onClick={() => setLessons((ls) => ls.filter((_, j) => j !== i))}><Trash2 size={14} /></Button>
            )}
          </div>
          <Input placeholder="Lesson title" value={l.title} onChange={(e) => setLesson(i, { title: e.target.value })} maxLength={120} />
          <Textarea rows={5} placeholder="Lesson content (at least 20 characters)" value={l.content} onChange={(e) => setLesson(i, { content: e.target.value })} maxLength={8000} />
          <div className={styles.actions}>
            <Button
              size="sm"
              variant="outline"
              disabled={aiLesson.isPending || l.title.trim().length < 3}
              onClick={() => {
                setAiLessonFor(i);
                aiLesson.mutate({ mode: "lesson", topic: `${title ? title + ": " : ""}${l.title}`, level: "beginner", length: "medium", notes: l.content.slice(0, 900) });
              }}
            >
              <Sparkles size={14} /> {aiLesson.isPending && aiLessonFor === i ? "Writing…" : "Write with AI"}
            </Button>
            <span className={styles.muted}>Fill in the lesson title first. Any notes you typed above guide the draft.</span>
          </div>
          <div className={styles.actions}>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setUploadingFor(i);
                videoRef.current?.click();
              }}
            >
              <Video size={14} /> {uploadingFor === i ? "Uploading…" : l.videoKey ? "Replace uploaded video" : "Upload a video (MP4, WebM, MOV · up to 100 MB)"}
            </Button>
            {l.videoKey && (
              <>
                <span className={styles.muted}>✓ {l.videoName || "Uploaded video"}</span>
                <Button size="sm" variant="ghost" onClick={() => setLesson(i, { videoKey: null, videoName: "" })}>Remove video</Button>
              </>
            )}
          </div>
          <Input placeholder="Or paste a video link (YouTube, Vimeo… https://)" value={l.videoUrl} onChange={(e) => setLesson(i, { videoUrl: e.target.value })} />
        </div>
      ))}
      <Button variant="outline" size="sm" onClick={() => setLessons((ls) => [...ls, emptyLesson()])}><Plus size={14} /> Add lesson</Button>

      <strong>Exam questions (multiple choice)</strong>
      <div className={styles.actions}>
        <Button
          size="sm"
          variant="outline"
          disabled={aiQuestions.isPending}
          onClick={() => {
            const material = lessons.map((l) => `${l.title}\n${l.content}`).join("\n\n").slice(0, 12000);
            aiQuestions.mutate({ material, count: Math.min(20, Math.max(3, Math.round(Number(aiCount) || 8))), difficulty: "medium" });
          }}
        >
          <Sparkles size={14} /> {aiQuestions.isPending ? "Preparing…" : "Generate questions with AI"}
        </Button>
        <Input style={{ maxWidth: 90 }} type="number" inputMode="numeric" value={aiCount} onChange={(e) => setAiCount(e.target.value)} aria-label="How many questions" />
        <span className={styles.muted}>questions from your lessons</span>
      </div>
      {aiNotice && <p className={styles.reject}>{aiNotice}</p>}
      {questions.map((q, i) => (
        <div key={q.id ?? `new-${i}`} className={styles.block}>
          <div className={styles.lessonHead}>
            <span className={styles.label}>Question {i + 1}</span>
            {questions.length > 3 && (
              <Button size="sm" variant="ghost" aria-label="Remove question" onClick={() => setQuestions((qs) => qs.filter((_, j) => j !== i))}><Trash2 size={14} /></Button>
            )}
          </div>
          <Input placeholder="Question" value={q.question} onChange={(e) => setQuestion(i, { question: e.target.value })} maxLength={400} />
          {q.options.map((o, k) => (
            <div key={k} className={styles.optRow}>
              <input type="radio" name={`correct-${q.id ?? "n"}-${i}`} checked={q.correctIndex === k} onChange={() => setQuestion(i, { correctIndex: k })} aria-label={`Option ${k + 1} is correct`} />
              <Input placeholder={`Option ${k + 1}${k < 2 ? "" : " (optional)"}`} value={o} onChange={(e) => setQuestion(i, { options: q.options.map((x, j) => (j === k ? e.target.value : x)) })} maxLength={200} />
            </div>
          ))}
          <span className={styles.muted}>Tick the circle next to the correct answer.</span>
        </div>
      ))}
      <Button variant="outline" size="sm" onClick={() => setQuestions((qs) => [...qs, emptyQuestion()])}><Plus size={14} /> Add question</Button>

      <div className={styles.actions}>
        <Button disabled={busy} onClick={submit}>
          {editId ? "Save changes" : "Publish course"}
        </Button>
        {editId && onDone && <Button variant="outline" disabled={busy} onClick={onDone}>Cancel</Button>}
      </div>
    </div>
  );
};
