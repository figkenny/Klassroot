import { useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Library, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { useRealtimeInvalidation, useRealtimeResync } from "./FlootRealtimeProvider";
import { channels } from "../helpers/realtimeChannels";
import { endLiveSession, getLiveMessages, getLiveSessions, sendLiveMessage, startLiveSession, type LiveSession } from "../endpoints/class/live.schema";
import styles from "./Classroom.module.css";
import boardStyles from "./ClassroomBoard.module.css";
import liveStyles from "./ClassroomLive.module.css";

const sessionDate = (date: string) => new Date(date).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const sessionTime = (date: string) => new Date(date).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

function Conversation({ classId, session, isTutor, canComment, onClose }: {
  classId: number;
  session: LiveSession;
  isTutor: boolean;
  canComment: boolean;
  onClose?: () => void;
}) {
  const [body, setBody] = useState("");
  const qc = useQueryClient();
  const key = ["classes", "board", classId, "live"];
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const messages = useInfiniteQuery({
    queryKey: [...key, "messages", session.id], initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => getLiveMessages(classId, session.id, pageParam),
    getNextPageParam: (p) => p.nextBefore ?? undefined,
    refetchInterval: session.endedAt ? false : 60000,
  });
  const end = useMutation({
    mutationFn: endLiveSession,
    onSuccess: refresh,
    onError: (e: Error) => { toast.error(e.message); refresh(); },
  });
  const send = useMutation({
    mutationFn: sendLiveMessage,
    onSuccess: () => { setBody(""); refresh(); },
    onError: (e: Error) => { toast.error(e.message); refresh(); },
  });
  const rows = messages.data?.pages.flatMap((p) => p.items).slice().reverse() ?? [];

  return <section className={liveStyles.conversation} aria-label={session.endedAt ? "Archived class conversation" : "Live class conversation"}>
    <div className={liveStyles.conversationHead}>
      <div>
        <h3>{session.title}</h3>
        <span className={styles.muted}>{sessionDate(session.startedAt)} · {sessionTime(session.startedAt)} · {session.endedAt ? "Ended" : "Live"}</span>
      </div>
      {onClose && <Button size="sm" variant="outline" onClick={onClose}><X size={14} /> Close</Button>}
      {isTutor && !session.endedAt && <Button size="sm" variant="outline" disabled={end.isPending} onClick={() => { if (window.confirm("End this live class? The conversation will be saved on the history shelf.")) end.mutate({ classId, sessionId: session.id }); }}>End live class</Button>}
    </div>
    {messages.isError && <p role="alert">Could not load messages: {(messages.error as Error).message}</p>}
    {messages.isPending && <p>Loading messages…</p>}
    {messages.hasNextPage && <Button size="sm" variant="outline" disabled={messages.isFetchingNextPage} onClick={() => messages.fetchNextPage()}>Load older messages</Button>}
    {!messages.isPending && !messages.isError && rows.length === 0 && <p className={styles.muted}>No messages in this session.</p>}
    <div className={liveStyles.messages} aria-live={session.endedAt ? "off" : "polite"} aria-label={session.endedAt ? "Saved class messages" : "Live class messages"}>
      {rows.map((m) => <div key={m.id} className={boardStyles.comment}><div className={`${boardStyles.bubble} ${m.isTutor ? boardStyles.bubbleTutor : ""}`}><div className={boardStyles.who}><strong>{m.authorName}{m.isTutor ? " · Tutor" : ""}</strong><span className={boardStyles.time}>{new Date(m.createdAt).toLocaleString()}</span></div><div className={boardStyles.body}>{m.body}</div></div></div>)}
    </div>
    {!session.endedAt && canComment && <form className={liveStyles.messageForm} onSubmit={(e) => { e.preventDefault(); if (body.trim() && !send.isPending) send.mutate({ classId, sessionId: session.id, body }); }}>
      <label htmlFor={`live-message-${classId}`}>{isTutor ? "Teach or respond" : "Ask a question or comment"}</label>
      <textarea id={`live-message-${classId}`} value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} disabled={send.isPending} rows={3} />
      <Button type="submit" disabled={!body.trim() || send.isPending}>Send</Button>
    </form>}
  </section>;
}

export function ClassroomLive({ classId, isTutor, canComment }: { classId: number; isTutor: boolean; canComment: boolean }) {
  const [archiveId, setArchiveId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const qc = useQueryClient();
  const key = ["classes", "board", classId, "live"];
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const sessions = useInfiniteQuery({
    queryKey: [...key, "sessions"], initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => getLiveSessions(classId, pageParam),
    getNextPageParam: (p) => p.nextBefore ?? undefined,
    refetchInterval: 60000,
  });
  useRealtimeInvalidation(channels.classroom(classId), [...key], 100);
  useRealtimeResync([key]);
  const allSessions = sessions.data?.pages.flatMap((p) => p.items) ?? [];
  const active = allSessions.find((s) => !s.endedAt);
  const archived = allSessions.filter((s) => s.endedAt);
  const selected = archived.find((s) => s.id === archiveId);
  const groups = archived.reduce<{ date: string; sessions: LiveSession[] }[]>((result, session) => {
    const date = sessionDate(session.startedAt);
    const group = result.find((item) => item.date === date);
    if (group) group.sessions.push(session);
    else result.push({ date, sessions: [session] });
    return result;
  }, []);
  const start = useMutation({
    mutationFn: startLiveSession,
    onSuccess: () => { setTitle(""); refresh(); },
    onError: (e: Error) => { toast.error(e.message); refresh(); },
  });

  return <section className={liveStyles.wrap} aria-label="Text live classroom">
    <nav className={`${boardStyles.shelf} ${liveStyles.shelf}`} aria-label="Live class history">
      <div className={boardStyles.shelfHead}><Library size={16} /> Class history</div>
      <p className={liveStyles.shelfHint}>Past conversations, arranged by date.</p>
      {sessions.isPending && <p className={styles.muted}>Loading history…</p>}
      {sessions.isError && <p role="alert">Could not load history: {(sessions.error as Error).message}</p>}
      {!sessions.isPending && !sessions.isError && archived.length === 0 && <p className={styles.muted}>Ended classes will appear here.</p>}
      {groups.map((group) => <div key={group.date} className={liveStyles.dateGroup}>
        <h3>{group.date}</h3>
        {group.sessions.map((session) => <button key={session.id} type="button" className={`${boardStyles.book} ${selected?.id === session.id ? boardStyles.bookOn : ""}`} aria-current={selected?.id === session.id ? "true" : undefined} onClick={() => setArchiveId(session.id)}>
          <span className={boardStyles.spine} aria-hidden />
          <span className={boardStyles.bookBody}><span className={boardStyles.bookTitle}>{session.title}</span><span className={boardStyles.bookMeta}>{sessionTime(session.startedAt)}</span></span>
        </button>)}
      </div>)}
      {sessions.hasNextPage && <Button variant="outline" size="sm" disabled={sessions.isFetchingNextPage} onClick={() => sessions.fetchNextPage()}>{sessions.isFetchingNextPage ? "Loading…" : "Load older classes"}</Button>}
    </nav>
    <div className={liveStyles.content}>
      <section className={styles.card}>
        <h2 className={liveStyles.heading}>Live classroom</h2>
        <p className={styles.muted}>Meet here by text. Ended conversations are saved on the class history shelf.</p>
        {sessions.isError && <p role="alert">Could not load live sessions: {(sessions.error as Error).message}</p>}
        {sessions.isPending && <p>Loading live sessions…</p>}
        {isTutor && !sessions.isPending && !sessions.isError && !active && <form className={liveStyles.startForm} onSubmit={(e) => { e.preventDefault(); if (title.trim()) start.mutate({ classId, title }); }}>
          <Input aria-label="Live class title" placeholder="Live class title" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
          <Button type="submit" disabled={!title.trim() || start.isPending}>Start live class</Button>
        </form>}
        {!isTutor && !sessions.isPending && !sessions.isError && !active && <p className={styles.muted}>There is no live class right now.</p>}
        {active && <Conversation key={`live-${active.id}`} classId={classId} session={active} isTutor={isTutor} canComment={canComment} />}
      </section>
      {selected && <div className={boardStyles.pane}>
        <div className={boardStyles.paneHead}><BookOpen size={20} /><div><h2 className={boardStyles.paneTitle}>Class history</h2><span className={styles.muted}>Read-only conversation</span></div></div>
        <Conversation key={`archive-${selected.id}`} classId={classId} session={selected} isTutor={isTutor} canComment={false} onClose={() => setArchiveId(null)} />
      </div>}
    </div>
  </section>;
}
