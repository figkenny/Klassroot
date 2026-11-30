import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bold, Eye, EyeOff, FileText, Heading, List, ListOrdered, Paperclip, Plus, Send, Sparkles, Trash2, Underline, Video } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Switch } from "./Switch";
import { Textarea } from "./Textarea";
import { aiErrorHandler } from "./AiAssistant";
import { LessonText } from "./LessonText";
import { MAX_LESSON_CHARS, prefixLines, wrapSelection, type Edit } from "../helpers/lessonFormat";
import { LESSON_KINDS, LESSON_LABEL, MAX_QUESTIONS, canHaveAssessment, type LessonKind } from "../helpers/classroomLessons";
import { CLASS_FILE_TYPES, CLASS_PDF_MAX_BYTES, MAX_POST_ATTACHMENTS, MAX_VIDEO_BYTES, type ClassFileType } from "../helpers/classroomRules";
import { postClassAttachmentUpload } from "../endpoints/class/attachment_upload_POST.schema";
import { postClassPost } from "../endpoints/class/post_create_POST.schema";
import { postClassPostUpdate } from "../endpoints/class/post_update_POST.schema";
import { postAiClasswork } from "../endpoints/ai/classwork_POST.schema";
import { postAiClassQuestions } from "../endpoints/ai/class_questions_POST.schema";
import styles from "./Classroom.module.css";

export type Draft = { question: string; options: string[]; correct: number; marks: string; note: string; explanation: string };
const blankQuestion = (): Draft => ({ question: "", options: ["", "", "", ""], correct: 0, marks: "1", note: "", explanation: "" });

type CleanQ = { question: string; options: string[]; correctIndex: number; marks?: number; note?: string; explanation?: string };
const draftsToClean = (drafts: Draft[]): CleanQ[] =>
  drafts.map((q) => {
    const filled = q.options.map((o, idx) => ({ o: o.trim(), idx })).filter((x) => x.o);
    return {
      question: q.question.trim(),
      options: filled.map((x) => x.o),
      correctIndex: Math.max(0, filled.findIndex((x) => x.idx === q.correct)),
      marks: Math.min(10, Math.max(1, Math.round(Number(q.marks) || 1))),
      note: q.note.trim() || undefined,
      explanation: q.explanation.trim() || undefined,
    };
  });
const examSignature = (limit: number | null | undefined, qs: CleanQ[]) =>
  JSON.stringify({ t: limit ?? null, q: qs.map((q) => [q.question, q.options, q.correctIndex, q.marks ?? 1, q.note ?? "", q.explanation ?? ""]) });

// What the form starts with when a tutor edits a post they already made.
export type EditInit = {
  postId: number;
  kind: LessonKind;
  title: string;
  topic: string;
  body: string;
  attachments: { id: number; kind: "video" | "pdf"; fileName: string; sizeBytes: number }[];
  exam: { timeLimitMinutes: number | null; questions: Draft[] } | null;
  // a student has already started the exam, so its questions can't change
  examLocked: boolean;
};

// The tutor's "new post" form: lessons, classwork, a test, homework or an announcement, filed under a subject and a topic.
// Classwork, tests and homework can carry questions that are marked automatically.
export const ClassroomComposer = ({
  classId,
  defaultSubject,
  subjects,
  topics,
  onDone,
  onCancel,
  edit,
}: {
  classId: number;
  defaultSubject: string;
  subjects: string[];
  topics: string[];
  onDone: () => void;
  onCancel: () => void;
  edit?: EditInit;
}) => {
  const qc = useQueryClient();
  const [kind, setKind] = useState<LessonKind>(edit?.kind ?? "notes");
  const [title, setTitle] = useState(edit?.title ?? "");
  const [topic, setTopic] = useState(edit?.topic ?? "");
  const [body, setBody] = useState(edit?.body ?? "");
  const [cbt, setCbt] = useState(!!edit?.exam);
  const [timed, setTimed] = useState(edit?.exam?.timeLimitMinutes ? String(edit.exam.timeLimitMinutes) : "");
  const [qs, setQs] = useState<Draft[]>(edit?.exam?.questions.length ? edit.exam.questions : [blankQuestion()]);
  // files already on the post (editing): tick off the ones to remove
  const [kept, setKept] = useState(edit?.attachments ?? []);
  const examLocked = !!edit?.examLocked;
  const [aiTopic, setAiTopic] = useState("");
  const [aiLevel, setAiLevel] = useState<"beginner" | "intermediate" | "advanced">("intermediate");
  const [aiCount, setAiCount] = useState("5");
  const [aiNotice, setAiNotice] = useState<string | null>(null);

  const [files, setFiles] = useState<{ fileKey: string; fileName: string; sizeBytes: number }[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const pickFile = async (file: File) => {
    const ext = file.name.toLowerCase().split(".").pop() ?? "";
    const type = (CLASS_FILE_TYPES as readonly string[]).includes(ext) ? (ext as ClassFileType) : null;
    if (!type) return toast.error("Attach an MP4, WebM or MOV video, or a PDF.");
    if (files.length + kept.length >= MAX_POST_ATTACHMENTS) return toast.error("You can attach up to 4 files to one post.");
    if (type === "pdf" ? file.size > CLASS_PDF_MAX_BYTES : file.size > MAX_VIDEO_BYTES) {
      return toast.error(type === "pdf" ? "A PDF must be 10 MB or smaller." : "A video must be 100 MB or smaller.");
    }
    setUploading(true);
    try {
      const slot = await postClassAttachmentUpload({ classId, fileType: type, sizeBytes: file.size });
      const put = await fetch(slot.presignedUrl, { method: "PUT", headers: slot.headers, body: file });
      if (!put.ok) throw new Error("The file couldn't be uploaded. Check your connection and try again.");
      setFiles((f) => [...f, { fileKey: slot.fileKey, fileName: file.name.slice(0, 150), sizeBytes: file.size }]);
      toast.success("File attached");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not upload the file");
    } finally {
      setUploading(false);
    }
  };

  const [preview, setPreview] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  // runs a formatting button on the part of the text the tutor selected, then puts the cursor back
  const applyEdit = (fn: (text: string, start: number, end: number) => Edit) => {
    const el = bodyRef.current;
    const start = el?.selectionStart ?? body.length;
    const end = el?.selectionEnd ?? body.length;
    const r = fn(body, start, end);
    if (r.text.length > MAX_LESSON_CHARS) return toast.error("That would make the post too long");
    setBody(r.text);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(r.selStart, r.selEnd);
    });
  };

  const exam = canHaveAssessment(kind);
  const updateQ = (i: number, patch: Partial<Draft>) => setQs((a) => a.map((q, j) => (j === i ? { ...q, ...patch } : q)));

  const writeText = useMutation({
    mutationFn: postAiClasswork,
    onSuccess: (r) => {
      if (r.title && !title.trim()) setTitle(r.title.slice(0, 120));
      setBody(r.text);
      toast.success("Draft written. Read it, edit it, then post.");
    },
    onError: aiErrorHandler(setAiNotice),
  });
  const writeQuestions = useMutation({
    mutationFn: postAiClassQuestions,
    onSuccess: (r) => {
      const fresh: Draft[] = r.questions.map((q) => ({
        question: q.question,
        options: [...q.options, "", "", "", ""].slice(0, Math.max(4, q.options.length)),
        correct: q.correctIndex,
        marks: "1",
        note: "",
        explanation: q.explanation ?? "",
      }));
      // replace the empty starter question, otherwise add to the list
      setQs((a) => [...a.filter((q) => q.question.trim() || q.options.some((o) => o.trim())), ...fresh].slice(0, MAX_QUESTIONS));
      toast.success(`${fresh.length} question${fresh.length === 1 ? "" : "s"} added. Check every answer before you post.`);
    },
    onError: aiErrorHandler(setAiNotice),
  });

  const post = useMutation({
    mutationFn: postClassPost,
    onSuccess: () => {
      toast.success("Posted to your class");
      qc.invalidateQueries({ queryKey: ["classes", "board", classId] });
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const update = useMutation({
    mutationFn: postClassPostUpdate,
    onSuccess: () => {
      toast.success("Changes saved");
      qc.invalidateQueries({ queryKey: ["classes", "board", classId] });
      qc.invalidateQueries({ queryKey: ["classes", "assessment"] });
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const send = () => {
    if (!title.trim()) return toast.error("Give the post a title");
    if (!body.trim()) return toast.error(cbt ? "Write the instructions students will see" : "Write the post");
    let assessment: Parameters<typeof postClassPost>[0]["assessment"];
    if (exam && cbt && !examLocked) {
      const cleaned = [];
      for (let i = 0; i < qs.length; i++) {
        const q = qs[i];
        const filled = q.options.map((o, idx) => ({ o: o.trim(), idx })).filter((x) => x.o);
        if (filled.length < 2) return toast.error(`Question ${i + 1}: fill in at least two answer options`);
        if (q.question.trim().length < 3) return toast.error(`Question ${i + 1}: write the question`);
        const right = filled.findIndex((x) => x.idx === q.correct);
        if (right < 0) return toast.error(`Question ${i + 1}: choose the correct answer (it can't be an empty option)`);
        const marks = Math.min(10, Math.max(1, Math.round(Number(q.marks) || 1)));
        cleaned.push({ question: q.question.trim(), options: filled.map((x) => x.o), correctIndex: right, marks, note: q.note.trim() || undefined, explanation: q.explanation.trim() || undefined });
      }
      const mins = timed.trim() ? Math.round(Number(timed)) : null;
      if (mins !== null && (!Number.isFinite(mins) || mins < 1 || mins > 240)) return toast.error("The time limit must be 1 to 240 minutes, or leave it empty");
      assessment = { timeLimitMinutes: mins, questions: cleaned };
    }
    if (edit) {
      // only send the exam when it really changed, so a student's recorded answers are never put at risk
      const examChanged =
        !examLocked && !!assessment && (!edit.exam || examSignature(assessment.timeLimitMinutes, assessment.questions) !== examSignature(edit.exam.timeLimitMinutes, draftsToClean(edit.exam.questions)));
      update.mutate({
        postId: edit.postId,
        title: title.trim(),
        topic: topic.trim(),
        body,
        keepAttachmentIds: kept.map((k) => k.id),
        newAttachments: files.length ? files : undefined,
        assessment: examChanged ? assessment : undefined,
        removeAssessment: !examLocked && exam && !cbt && !!edit.exam ? true : undefined,
      });
      return;
    }
    post.mutate({ classId, kind, title: title.trim(), subject: defaultSubject, topic: topic.trim() || undefined, body, assessment, attachments: files.length ? files : undefined });
  };

  return (
    <div className={styles.card}>
      <strong>{edit ? `Edit this ${LESSON_LABEL[kind].toLowerCase()}` : "New post for your class"}</strong>

      <div className={styles.kinds}>
        {LESSON_KINDS.map((k) => (
          <button key={k} type="button" disabled={!!edit && k !== kind} className={`${styles.chip} ${kind === k ? styles.chipOn : ""}`} onClick={() => { setKind(k); if (!canHaveAssessment(k)) setCbt(false); }}>
            {LESSON_LABEL[k]}
          </button>
        ))}
      </div>

      <Input placeholder="Title, e.g. Quadratic equations: Test 1" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      <div className={styles.row}>
        <Input className={styles.grow} value={defaultSubject} readOnly aria-label="Class subject (fixed)" title="This class teaches one subject only" />
        <Input className={styles.grow} list="class-topics" placeholder="Topic, e.g. Algebra" maxLength={80} value={topic} onChange={(e) => setTopic(e.target.value)} />
        <datalist id="class-topics">{topics.map((s) => <option key={s} value={s} />)}</datalist>
      </div>

      <div className={styles.ai}>
        <span className={styles.muted}>Tutor Assistant (only you can see this). Say the topic and it writes a draft for you to check.{kind === "notes" ? " Every lesson is at least 500 words." : ""}</span>
        <Input placeholder={kind === "notes" ? "Topic, e.g. Photosynthesis" : "Topic, e.g. Quadratic equations"} maxLength={300} value={aiTopic} onChange={(e) => setAiTopic(e.target.value)} />
        <div className={styles.row}>
          {(["beginner", "intermediate", "advanced"] as const).map((l) => (
            <button key={l} type="button" className={`${styles.chip} ${aiLevel === l ? styles.chipOn : ""}`} onClick={() => setAiLevel(l)}>{l[0].toUpperCase() + l.slice(1)}</button>
          ))}
          {exam && cbt && (
            <>
              <span className={styles.muted}>Questions</span>
              <Input className={styles.num} type="number" inputMode="numeric" value={aiCount} onChange={(e) => setAiCount(e.target.value)} />
            </>
          )}
        </div>
        {aiNotice && <p className={styles.muted}>{aiNotice}</p>}
        <div className={styles.row}>
          <Button
            size="sm"
            variant="outline"
            disabled={writeText.isPending || aiTopic.trim().length < 3}
            onClick={() => writeText.mutate({ classId, kind, topic: aiTopic, level: aiLevel, count: 5, withAnswers: false })}
          >
            <Sparkles size={14} /> {writeText.isPending ? "Writing…" : kind === "notes" ? "Write the lesson" : "Write the text"}
          </Button>
          {exam && cbt && (
            <Button
              size="sm"
              variant="outline"
              disabled={writeQuestions.isPending || aiTopic.trim().length < 3}
              onClick={() => writeQuestions.mutate({ classId, topic: aiTopic, level: aiLevel, count: Math.min(20, Math.max(1, Math.round(Number(aiCount) || 5))), material: body.slice(0, 4000) })}
            >
              <Sparkles size={14} /> {writeQuestions.isPending ? "Writing…" : "Write the questions"}
            </Button>
          )}
        </div>
      </div>

      <div className={styles.toolbar} role="toolbar" aria-label="Formatting">
        <Button type="button" size="sm" variant="outline" aria-label="Bold" title="Bold" onClick={() => applyEdit((t, s, e) => wrapSelection(t, s, e, "**"))}><Bold size={15} /></Button>
        <Button type="button" size="sm" variant="outline" aria-label="Underline" title="Underline" onClick={() => applyEdit((t, s, e) => wrapSelection(t, s, e, "__"))}><Underline size={15} /></Button>
        <Button type="button" size="sm" variant="outline" title="Topic heading (bold and underlined)" onClick={() => applyEdit((t, s, e) => prefixLines(t, s, e, "heading"))}><Heading size={15} /> Topic</Button>
        <Button type="button" size="sm" variant="outline" aria-label="Bullet list" title="Bullet list" onClick={() => applyEdit((t, s, e) => prefixLines(t, s, e, "ul"))}><List size={15} /></Button>
        <Button type="button" size="sm" variant="outline" aria-label="Numbered list" title="Numbered list" onClick={() => applyEdit((t, s, e) => prefixLines(t, s, e, "ol"))}><ListOrdered size={15} /></Button>
        <span className={styles.spacer} />
        <Button type="button" size="sm" variant={preview ? "primary" : "ghost"} onClick={() => setPreview((v) => !v)}>
          {preview ? <EyeOff size={15} /> : <Eye size={15} />} {preview ? "Edit" : "Preview"}
        </Button>
      </div>
      {preview ? (
        <div className={styles.preview}>{body.trim() ? <LessonText text={body} /> : <p className={styles.muted}>Nothing to preview yet.</p>}</div>
      ) : (
        <Textarea
          ref={bodyRef}
          rows={cbt ? 4 : 14}
          maxLength={MAX_LESSON_CHARS}
          placeholder={cbt ? "Instructions students see before they start, e.g. Answer all questions. No calculators." : "Write the lesson, instructions, a link or an announcement. Leave a blank line between paragraphs. Use the buttons above for bold, underline, topic headings and lists."}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      )}
      <span className={styles.muted}>{body.length} / {MAX_LESSON_CHARS} characters</span>

      <div className={styles.q}>
        <strong>Videos and PDFs</strong>
        <span className={styles.muted}>Attach a video (MP4, WebM, MOV · up to 100 MB) or a PDF (up to 10 MB). Only students who joined this class can watch or read them, and they cannot download them.</span>
        <input
          ref={fileRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime,application/pdf,.mp4,.webm,.mov,.pdf"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            e.target.value = "";
            if (f) void pickFile(f);
          }}
        />
        {kept.map((f) => (
          <div key={`old-${f.id}`} className={styles.row}>
            {f.kind === "pdf" ? <FileText size={14} /> : <Video size={14} />}
            <span className={styles.grow}>{f.fileName}</span>
            <Button size="sm" variant="ghost" aria-label={`Remove ${f.fileName}`} onClick={() => setKept((a) => a.filter((x) => x.id !== f.id))}><Trash2 size={14} /></Button>
          </div>
        ))}
        {files.map((f, i) => (
          <div key={f.fileKey} className={styles.row}>
            {f.fileKey.endsWith(".pdf") ? <FileText size={14} /> : <Video size={14} />}
            <span className={styles.grow}>{f.fileName}</span>
            <Button size="sm" variant="ghost" aria-label={`Remove ${f.fileName}`} onClick={() => setFiles((a) => a.filter((_, j) => j !== i))}><Trash2 size={14} /></Button>
          </div>
        ))}
        <div>
          <Button size="sm" variant="outline" disabled={uploading || files.length + kept.length >= MAX_POST_ATTACHMENTS} onClick={() => fileRef.current?.click()}>
            <Paperclip size={14} /> {uploading ? "Uploading…" : "Attach a video or PDF"}
          </Button>
        </div>
      </div>

      {exam && examLocked && (
        <p className={styles.muted}>A student has already started this exam, so its questions can't be changed. You can still edit the instructions, topic and files. To change the questions, let the students retake it from the results list first.</p>
      )}

      {exam && !examLocked && (
        <label className={styles.row}>
          <Switch checked={cbt} onCheckedChange={setCbt} />
          <span><strong>Computer-based and auto-marked.</strong> <span className={styles.muted}>Students answer on screen and see their score the moment they submit.</span></span>
        </label>
      )}

      {exam && cbt && !examLocked && (
        <>
          <div className={styles.row}>
            <span className={styles.muted}>Time limit (minutes, empty = no limit)</span>
            <Input className={styles.num} type="number" inputMode="numeric" placeholder="e.g. 30" value={timed} onChange={(e) => setTimed(e.target.value)} />
          </div>
          <p className={styles.muted}>Tick the circle beside the correct answer. After a student submits, they see their answer, the correct answer and your reason for it. Your private marking note stays with you.</p>
          {qs.map((q, i) => (
            <div key={i} className={styles.q}>
              <div className={styles.row}>
                <strong>Question {i + 1}</strong>
                <span className={styles.spacer} />
                <span className={styles.muted}>Marks</span>
                <Input className={styles.num} type="number" inputMode="numeric" value={q.marks} onChange={(e) => updateQ(i, { marks: e.target.value })} />
                <Button size="sm" variant="ghost" aria-label={`Remove question ${i + 1}`} disabled={qs.length === 1} onClick={() => setQs((a) => a.filter((_, j) => j !== i))}><Trash2 size={14} /></Button>
              </div>
              <Textarea rows={2} maxLength={500} placeholder="Write the question" value={q.question} onChange={(e) => updateQ(i, { question: e.target.value })} />
              {q.options.map((o, oi) => (
                <label key={oi} className={styles.opt}>
                  <input type="radio" name={`correct-${i}`} checked={q.correct === oi} onChange={() => updateQ(i, { correct: oi })} aria-label={`Option ${oi + 1} is correct`} />
                  <Input className={styles.grow} maxLength={200} placeholder={`Option ${"ABCDE"[oi]}`} value={o} onChange={(e) => updateQ(i, { options: q.options.map((x, k) => (k === oi ? e.target.value : x)) })} />
                </label>
              ))}
              <Textarea rows={2} maxLength={600} placeholder="Why this answer is correct (students read this after marking)" value={q.explanation} onChange={(e) => updateQ(i, { explanation: e.target.value })} />
              <Input maxLength={500} placeholder="Marking note for you only (optional)" value={q.note} onChange={(e) => updateQ(i, { note: e.target.value })} />
            </div>
          ))}
          <div>
            <Button size="sm" variant="outline" disabled={qs.length >= MAX_QUESTIONS} onClick={() => setQs((a) => [...a, blankQuestion()])}><Plus size={14} /> Add a question</Button>
          </div>
        </>
      )}

      <div className={styles.row}>
        <Button disabled={post.isPending || update.isPending} onClick={send}>
          <Send size={14} /> {edit ? (update.isPending ? "Saving…" : "Save changes") : post.isPending ? "Posting…" : "Post"}
        </Button>
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
};
