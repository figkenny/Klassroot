import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BackLink } from "./BackLink";
import { CalendarDays, ChevronDown, ChevronRight, ClipboardCheck, ExternalLink, FileText, Home, Megaphone, PenLine, Pencil, Plus, Search } from "lucide-react";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { Skeleton } from "./Skeleton";
import { ByKlassroot } from "./KlassrootBadge";
import { ClassroomComposer } from "./ClassroomComposer";
import { ClassroomLesson } from "./ClassroomLesson";
import { ClassroomEditPost } from "./ClassroomEditPost";
import { ExamStatusBadge } from "./ClassroomExam";
import { useRealtimeInvalidation, useRealtimePresenceAnnounce, useRealtimePresenceCount, useRealtimeResync } from "./FlootRealtimeProvider";
import { channels } from "../helpers/realtimeChannels";
import { formatChatTime } from "../helpers/formatChatTime";
import { LESSON_KINDS, LESSON_LABEL, asLessonKind, groupByDate, groupBySubject, groupByTopic, type Group, type LessonKind } from "../helpers/classroomLessons";
import { getClassLessons, type LessonItem } from "../endpoints/class/lessons_GET.schema";
import boardStyles from "./ClassroomBoard.module.css";
import styles from "./Classroom.module.css";

type Mode = "date" | "subject" | "topic";
const MODES: { value: Mode; label: string }[] = [
  { value: "date", label: "By date" },
  { value: "subject", label: "By subject" },
  { value: "topic", label: "By topic" },
];

const KIND_ICON: Record<LessonKind, typeof FileText> = { notes: FileText, classwork: PenLine, test: ClipboardCheck, homework: Home, other: Megaphone };
const KIND_CLASS: Record<LessonKind, string> = { notes: "", classwork: styles.iconWork, test: styles.iconTest, homework: styles.iconHome, other: "" };

const Row = ({ it, mode, onOpen, onEdit }: { it: LessonItem; mode: Mode; onOpen: () => void; onEdit?: () => void }) => {
  const kind = asLessonKind(it.kind);
  const Icon = KIND_ICON[kind];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "stretch" }}>
    <button type="button" className={styles.item} onClick={onOpen}>
      <span className={`${styles.icon} ${KIND_CLASS[kind]}`}><Icon size={18} /></span>
      <span className={styles.itemBody}>
        <span className={styles.itemTitle}>{it.title}</span>
        <span className={styles.badges}>
          <Badge variant="secondary">{LESSON_LABEL[kind]}</Badge>
          {mode !== "subject" && <Badge variant="outline">{it.subject}</Badge>}
          {mode !== "topic" && <Badge variant="outline">{it.topic}</Badge>}
          {it.assessment && (
            <>
              <Badge variant="outline">{it.assessment.questionCount} questions{it.assessment.timeLimitMinutes ? ` · ${it.assessment.timeLimitMinutes} min` : ""}</Badge>
              <ExamStatusBadge a={it.assessment} />
            </>
          )}
          <span className={styles.muted}>{mode === "date" ? new Date(it.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : formatChatTime(it.createdAt)}</span>
          {it.commentCount > 0 && <span className={styles.muted}>{it.commentCount} comment{it.commentCount === 1 ? "" : "s"}</span>}
        </span>
        {it.authorName && <span className={styles.muted}>Posted by {it.authorName}</span>}
        {it.commenters && it.commenters.length > 0 && (
          <span className={styles.muted}>
            Comments by {it.commenters.join(", ")}{it.commentCount > it.commenters.length && it.commenters.length >= 3 ? " and others" : ""}
          </span>
        )}
        {!it.assessment && it.snippet && <span className={styles.snippet}>{it.snippet}</span>}
      </span>
    </button>
    {onEdit && (
      <div>
        <Button size="sm" variant="outline" onClick={onEdit}><Pencil size={13} /> Edit this {LESSON_LABEL[kind].toLowerCase()}</Button>
      </div>
    )}
    </div>
  );
};

// The classroom: lessons, notes, classwork, tests and homework that students browse by date, subject or topic, instead
// of one long feed. The tutor posts here; tests, classwork and homework can be computer-based exams.
export const ClassroomBoard = ({ classId, onBack }: { classId: number; onBack: () => void }) => {
  // topic first: each topic keeps its lesson, classwork, test and homework together, in that order
  const [mode, setMode] = useState<Mode>("topic");
  const [kind, setKind] = useState<LessonKind | "all">("all");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const [composing, setComposing] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const key = ["classes", "board", classId, "lessons"];

  const qc = useQueryClient();
  const q = useQuery({ queryKey: key, queryFn: () => getClassLessons(classId) });
  // instant updates: the server pings this class's channel whenever someone posts, comments, hands in or deletes
  useRealtimeInvalidation(channels.classroom(classId), ["classes", "board", classId], 100);
  useRealtimeResync([["classes", "board", classId]]);
  // live headcount: everyone with this classroom open announces themselves
  useRealtimePresenceAnnounce(channels.presenceIn(classId));
  const online = useRealtimePresenceCount(channels.presenceBatchOf(classId));

  const items = q.data?.items ?? [];
  const shown = useMemo(() => {
    const s = search.trim().toLowerCase();
    return items.filter((i) => (kind === "all" || i.kind === kind) && (!s || `${i.title} ${i.subject} ${i.topic} ${i.snippet}`.toLowerCase().includes(s)));
  }, [items, kind, search]);
  const groups: Group<LessonItem>[] = useMemo(
    () => (mode === "subject" ? groupBySubject(shown) : mode === "topic" ? groupByTopic(shown) : groupByDate(shown)),
    [shown, mode]
  );
  const subjects = useMemo(() => Array.from(new Set(items.map((i) => i.subject))).sort(), [items]);
  const topics = useMemo(() => Array.from(new Set(items.map((i) => i.topic))).sort(), [items]);
  const todo = items.filter((i) => (i.assessment?.myStatus === "not_started" && !i.assessment.lockedReason) || i.assessment?.myStatus === "in_progress");

  if (openId !== null) {
    return (
      <ClassroomLesson
        classId={classId}
        postId={openId}
        onBack={() => {
          setOpenId(null);
          // reading a lesson can unlock the classwork, test or homework after it
          qc.invalidateQueries({ queryKey: ["classes", "assessment"] });
          qc.invalidateQueries({ queryKey: key });
        }}
      />
    );
  }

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
  const d = q.data;
  if (editId !== null) {
    return (
      <ClassroomEditPost
        classId={classId}
        postId={editId}
        subject={d.classSubject}
        topics={topics}
        onCancel={() => setEditId(null)}
        onDone={() => {
          setEditId(null);
          qc.invalidateQueries({ queryKey: ["classes", "board", classId] });
        }}
      />
    );
  }
  const toggle = (k: string) => setClosed((c) => { const n = new Set(c); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const header = (g: Group<LessonItem>) => (
    <button type="button" className={styles.groupHead} onClick={() => toggle(`${mode}:${g.key}`)} aria-expanded={!closed.has(`${mode}:${g.key}`)}>
      {closed.has(`${mode}:${g.key}`) ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
      {mode === "date" ? <CalendarDays size={16} /> : null}
      <span>{g.label}</span>
      <span className={styles.count}>{g.items.length}</span>
    </button>
  );

  return (
    <div className={styles.wrap}>
      <BackLink onClick={onBack} tone="brand">Back to classes</BackLink>

      <div className={boardStyles.head}>
        <h2 className={boardStyles.title}>{d.classTitle}</h2>
        <span className={boardStyles.meta}>
          {d.byKlassroot ? <ByKlassroot /> : <>Tutor: {d.tutorName}</>} · {d.classSubject} · {d.durationMinutes > 0 ? `${new Date(d.startsAt).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · ${d.durationMinutes} min` : "Always open"}
        </span>
        <span className={boardStyles.meta}>
          <span className={boardStyles.dot} aria-hidden /> {Math.max(online, 1)} in class now · {d.enrolledCount + 1} total members ({d.enrolledCount} student{d.enrolledCount === 1 ? "" : "s"} + tutor)
        </span>
        {d.joinLink && (
          <div>
            <Button asChild size="sm" variant="secondary"><a href={d.joinLink} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Join live class</a></Button>
          </div>
        )}
      </div>

      {d.canPost && !composing && (
        <div><Button onClick={() => setComposing(true)}><Plus size={16} /> New post, test or homework</Button></div>
      )}
      {d.canPost && composing && (
        <ClassroomComposer
          classId={classId}
          defaultSubject={d.classSubject}
          subjects={subjects.length ? subjects : [d.classSubject]}
          topics={topics}
          onDone={() => setComposing(false)}
          onCancel={() => setComposing(false)}
        />
      )}

      {!d.isTutor && todo.length > 0 && (
        <div className={styles.todo}>
          <ClipboardCheck size={18} /> {todo.length} test{todo.length === 1 ? "" : "s"} or assignment{todo.length === 1 ? "" : "s"} waiting for you
          <span className={styles.spacer} />
          <Button size="sm" variant="outline" onClick={() => { setKind("all"); setSearch(""); setOpenId(todo[0].id); }}>Open the first</Button>
        </div>
      )}

      <div className={styles.card}>
        <div className={styles.modes}>
          {MODES.map((m) => (
            <Button key={m.value} size="sm" variant={mode === m.value ? "primary" : "outline"} onClick={() => setMode(m.value)}>{m.label}</Button>
          ))}
        </div>
        <div className={styles.chips}>
          <button type="button" className={`${styles.chip} ${kind === "all" ? styles.chipOn : ""}`} onClick={() => setKind("all")}>All</button>
          {LESSON_KINDS.map((k) => (
            <button key={k} type="button" className={`${styles.chip} ${kind === k ? styles.chipOn : ""}`} onClick={() => setKind(k)}>
              {k === "other" ? "Announcements" : `${LESSON_LABEL[k]}${k === "test" ? "s" : ""}`}
            </button>
          ))}
        </div>
        <div className={styles.row}>
          <Search size={16} aria-hidden />
          <Input className={styles.grow} placeholder="Search titles, subjects and topics" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      {items.length === 0 ? (
        <div className={styles.card}>
          <p className={styles.muted}>{d.canPost ? "Nothing here yet. Add your first note, test or homework above." : "Your tutor hasn't posted yet. New posts will appear here."}</p>
        </div>
      ) : shown.length === 0 ? (
        <div className={styles.card}><p className={styles.muted}>Nothing matches. Try another filter.</p></div>
      ) : (
        groups.map((g) => (
          <section key={g.key} className={styles.group}>
            {header(g)}
            {!closed.has(`${mode}:${g.key}`) &&
              (g.children ? (
                g.children.map((c) => (
                  <div key={c.key} className={styles.sub}>
                    <h4 className={styles.subHead}>{c.label}</h4>
                    <div className={styles.list}>
                      {c.items.map((it) => <Row key={it.id} it={it} mode={mode} onOpen={() => setOpenId(it.id)} onEdit={d.isTutor ? () => setEditId(it.id) : undefined} />)}
                    </div>
                  </div>
                ))
              ) : (
                <div className={styles.list}>
                  {g.items.map((it) => <Row key={it.id} it={it} mode={mode} onOpen={() => setOpenId(it.id)} onEdit={d.isTutor ? () => setEditId(it.id) : undefined} />)}
                </div>
              ))}
          </section>
        ))
      )}
    </div>
  );
};
