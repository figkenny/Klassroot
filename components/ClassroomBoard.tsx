import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BackLink } from "./BackLink";
import { BookMarked, CalendarDays, CheckCircle2, ChevronDown, ChevronRight, ClipboardCheck, ExternalLink, FileText, Home, Library, Megaphone, PenLine, Pencil, Plus, Search } from "lucide-react";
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
import { GENERAL_TOPIC, LESSON_KINDS, LESSON_LABEL, asLessonKind, groupByDate, groupBySubject, groupByTopic, type Group, type LessonKind } from "../helpers/classroomLessons";
import { getClassLessons, type LessonItem } from "../endpoints/class/lessons_GET.schema";
import boardStyles from "./ClassroomBoard.module.css";
import styles from "./Classroom.module.css";

type Mode = "shelf" | "date" | "subject" | "topic";
const MODES: { value: Mode; label: string }[] = [
  { value: "shelf", label: "Topics" },
  { value: "date", label: "By date" },
];

// The order a student works through a topic; announcements come last.
const SHELF_ORDER: LessonKind[] = ["notes", "classwork", "test", "homework", "other"];
const SECTION_LABEL: Record<LessonKind, string> = { notes: "Lessons", classwork: "Classwork", test: "Tests", homework: "Homework", other: "Announcements" };
type ShelfTopic = { topic: string; items: LessonItem[]; first: string; counts: Partial<Record<LessonKind, number>>; exams: number; done: number; waiting: number };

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
  const [mode, setMode] = useState<Mode>("shelf");
  const [topicSel, setTopicSel] = useState<string | null>(null);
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
    () => (mode === "subject" ? groupBySubject(shown) : mode === "topic" ? groupByTopic(shown) : mode === "date" ? groupByDate(shown) : []),
    [shown, mode]
  );
  const subjects = useMemo(() => Array.from(new Set(items.map((i) => i.subject))).sort(), [items]);
  const topics = useMemo(() => Array.from(new Set(items.map((i) => i.topic))).sort(), [items]);
  const todo = items.filter((i) => (i.assessment?.myStatus === "not_started" && !i.assessment.lockedReason) || i.assessment?.myStatus === "in_progress");

  // the shelf: one entry per topic, in the order the tutor started them (like a syllabus); "General" goes last
  const shelf: ShelfTopic[] = useMemo(() => {
    const s = search.trim().toLowerCase();
    const map = new Map<string, LessonItem[]>();
    for (const it of items) {
      if (s && !`${it.title} ${it.topic} ${it.snippet}`.toLowerCase().includes(s)) continue;
      map.set(it.topic, [...(map.get(it.topic) ?? []), it]);
    }
    return [...map.entries()]
      .map(([topic, list]) => {
        const counts: Partial<Record<LessonKind, number>> = {};
        for (const it of list) { const k = asLessonKind(it.kind); counts[k] = (counts[k] ?? 0) + 1; }
        const exams = list.filter((i) => i.assessment);
        return {
          topic,
          items: list,
          first: list.reduce((m, i) => (i.createdAt < m ? i.createdAt : m), list[0].createdAt),
          counts,
          exams: exams.length,
          done: exams.filter((i) => i.assessment?.myStatus === "submitted").length,
          waiting: exams.filter((i) => (i.assessment?.myStatus === "not_started" && !i.assessment.lockedReason) || i.assessment?.myStatus === "in_progress").length,
        };
      })
      .sort((a, b) => (a.topic === GENERAL_TOPIC ? 1 : 0) - (b.topic === GENERAL_TOPIC ? 1 : 0) || a.first.localeCompare(b.first));
  }, [items, search]);
  // the open topic: the one the student picked, else the first with work waiting, else the first on the shelf
  const current = shelf.find((t) => t.topic === topicSel) ?? shelf.find((t) => t.waiting > 0) ?? shelf[0];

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
        <div style={{ display: 'flex', gap: '10px' }}>
  <Button onClick={() => setComposing(true)}>✨ AI Draft</Button>
  <a href="/manual-draft"><Button variant="secondary">✍️ Manual Draft</Button></a>
</div>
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
        {mode !== "shelf" && <div className={styles.chips}>
          <button type="button" className={`${styles.chip} ${kind === "all" ? styles.chipOn : ""}`} onClick={() => setKind("all")}>All</button>
          {LESSON_KINDS.map((k) => (
            <button key={k} type="button" className={`${styles.chip} ${kind === k ? styles.chipOn : ""}`} onClick={() => setKind(k)}>
              {k === "other" ? "Announcements" : `${LESSON_LABEL[k]}${k === "test" ? "s" : ""}`}
            </button>
          ))}
        </div>}
        <div className={styles.row}>
          <Search size={16} aria-hidden />
          <Input className={styles.grow} placeholder={mode === "shelf" ? "Search topics and titles" : "Search titles, subjects and topics"} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      {items.length === 0 ? (
        <div className={styles.card}>
          <p className={styles.muted}>{d.canPost ? "Nothing here yet. Add your first note, test or homework above." : "Your tutor hasn't posted yet. New posts will appear here."}</p>
        </div>
      ) : mode === "shelf" ? (
        !current ? (
          <div className={styles.card}><p className={styles.muted}>No topic matches your search.</p></div>
        ) : (
          <div className={boardStyles.shelfWrap}>
            <nav className={boardStyles.shelf} aria-label="Topics">
              <div className={boardStyles.shelfHead}><Library size={16} /> Topics <span className={boardStyles.shelfCount}>{shelf.length}</span></div>
              {shelf.map((t) => {
                const on = t.topic === current.topic;
                const allDone = !d.isTutor && t.exams > 0 && t.done === t.exams;
                return (
                  <button key={t.topic} type="button" className={`${boardStyles.book} ${on ? boardStyles.bookOn : ""}`} aria-current={on ? "true" : undefined} onClick={() => setTopicSel(t.topic)}>
                    <span className={boardStyles.spine} aria-hidden />
                    <span className={boardStyles.bookBody}>
                      <span className={boardStyles.bookTitle}>{t.topic}</span>
                      <span className={boardStyles.bookMeta}>
                        {SHELF_ORDER.filter((k) => t.counts[k]).map((k) => `${t.counts[k]} ${(t.counts[k] ?? 0) === 1 ? LESSON_LABEL[k].toLowerCase() : SECTION_LABEL[k].toLowerCase()}`).join(" · ")}
                      </span>
                      {!d.isTutor && t.exams > 0 && (
                        <span className={`${boardStyles.bookProgress} ${allDone ? boardStyles.bookDone : ""}`}>
                          {allDone ? <><CheckCircle2 size={12} /> All done</> : `${t.done} of ${t.exams} done${t.waiting ? ` · ${t.waiting} waiting` : ""}`}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </nav>

            <section className={boardStyles.pane} aria-label={`Topic: ${current.topic}`}>
              <div className={boardStyles.paneHead}>
                <BookMarked size={20} />
                <div>
                  <h3 className={boardStyles.paneTitle}>{current.topic}</h3>
                  <span className={styles.muted}>Study in this order: Lesson → Classwork → Test → Homework</span>
                </div>
              </div>
              {SHELF_ORDER.map((k) => {
                // oldest first inside a section, so Lesson 1 comes before Lesson 2
                const list = current.items.filter((i) => asLessonKind(i.kind) === k).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
                if (!list.length) return null;
                const Icon = KIND_ICON[k];
                return (
                  <div key={k} className={boardStyles.section}>
                    <h4 className={boardStyles.sectionHead}><span className={`${styles.icon} ${KIND_CLASS[k]} ${boardStyles.sectionIcon}`}><Icon size={14} /></span>{SECTION_LABEL[k]}</h4>
                    <div className={styles.list}>
                      {list.map((it) => <Row key={it.id} it={it} mode="topic" onOpen={() => setOpenId(it.id)} onEdit={d.isTutor ? () => setEditId(it.id) : undefined} />)}
                    </div>
                  </div>
                );
              })}
            </section>
          </div>
        )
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
