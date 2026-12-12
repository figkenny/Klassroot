import { useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { endLiveSession, getLiveMessages, getLiveSessions, sendLiveMessage, startLiveSession, type LiveSession } from "../endpoints/class/live.schema";
import styles from "./Classroom.module.css";
import boardStyles from "./ClassroomBoard.module.css";

export function ClassroomLive({ classId, isTutor, canComment }: { classId: number; isTutor: boolean; canComment: boolean }) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const qc = useQueryClient();
  const key = ["classes", "board", classId, "live"];
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const sessions = useInfiniteQuery({
    queryKey: [...key, "sessions"], initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => getLiveSessions(classId, pageParam),
    getNextPageParam: (p) => p.nextBefore ?? undefined,
    refetchInterval: 15000,
  });
  const allSessions = sessions.data?.pages.flatMap((p) => p.items) ?? [];
  const active = allSessions.find((s) => !s.endedAt);
  const selected: LiveSession | undefined = selectedId === null ? active : allSessions.find((s) => s.id === selectedId);
  const messages = useInfiniteQuery({
    queryKey: [...key, "messages", selected?.id], initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => getLiveMessages(classId, selected!.id, pageParam),
    getNextPageParam: (p) => p.nextBefore ?? undefined,
    enabled: !!selected, refetchInterval: selected && !selected.endedAt ? 15000 : false,
  });
  const start = useMutation({
    mutationFn: startLiveSession,
    onSuccess: ({ id }) => { setTitle(""); setSelectedId(id); refresh(); },
    onError: (e: Error) => toast.error(e.message),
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

  return <section className={styles.card} aria-label="Text live classroom">
    <h2>Live classroom</h2>
    <p className={styles.muted}>Meet here by text. Messages and questions are saved after the session ends.</p>
    {sessions.isError && <p role="alert">Could not load live sessions: {(sessions.error as Error).message}</p>}
    {sessions.isPending && <p>Loading live sessions…</p>}
    {isTutor && !sessions.isPending && !sessions.isError && !active && <form className={styles.row} onSubmit={(e) => { e.preventDefault(); if (title.trim()) start.mutate({ classId, title }); }}>
      <Input aria-label="Live class title" placeholder="Live class title" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      <Button type="submit" disabled={!title.trim() || start.isPending}>Start live class</Button>
    </form>}
    {allSessions.length > 0 && <div>
      <label htmlFor={`live-session-${classId}`}>Choose a session </label>
      <select id={`live-session-${classId}`} value={selected?.id ?? ""} onChange={(e) => { setSelectedId(Number(e.target.value)); setBody(""); }}>
        {!selected && <option value="">Select a session</option>}
        {allSessions.map((s) => <option key={s.id} value={s.id}>{s.title} · {s.endedAt ? "Ended" : "Live"} · {new Date(s.startedAt).toLocaleString()}</option>)}
      </select>
      {sessions.hasNextPage && <Button variant="outline" size="sm" disabled={sessions.isFetchingNextPage} onClick={() => sessions.fetchNextPage()}>Load older sessions</Button>}
    </div>}
    {!sessions.isPending && !allSessions.length && <p className={styles.muted}>No live sessions yet.</p>}
    {selected && <>
      <div className={styles.row}><strong>{selected.title} · {selected.endedAt ? "Ended" : "Live"}</strong>
        {isTutor && !selected.endedAt && <Button size="sm" variant="outline" disabled={end.isPending} onClick={() => { if (window.confirm("End this live class? The conversation will remain available.")) end.mutate({ classId, sessionId: selected.id }); }}>End live class</Button>}
      </div>
      {messages.isError && <p role="alert">Could not load messages: {(messages.error as Error).message}</p>}
      {messages.isPending && <p>Loading messages…</p>}
      {messages.hasNextPage && <Button size="sm" variant="outline" disabled={messages.isFetchingNextPage} onClick={() => messages.fetchNextPage()}>Load older messages</Button>}
      <div aria-live="polite" aria-label="Live class messages">
        {rows.map((m) => <div key={m.id} className={boardStyles.comment}><div className={`${boardStyles.bubble} ${m.isTutor ? boardStyles.bubbleTutor : ""}`}><div className={boardStyles.who}><strong>{m.authorName}{m.isTutor ? " · Tutor" : ""}</strong><span className={boardStyles.time}>{new Date(m.createdAt).toLocaleString()}</span></div><div className={boardStyles.body} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{m.body}</div></div></div>)}
      </div>
      {!selected.endedAt && canComment && <form onSubmit={(e) => { e.preventDefault(); if (body.trim() && !send.isPending) send.mutate({ classId, sessionId: selected.id, body }); }}>
        <label htmlFor={`live-message-${classId}`}>{isTutor ? "Teach or respond" : "Ask a question or comment"}</label>
        <textarea id={`live-message-${classId}`} value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} disabled={send.isPending} rows={3} style={{ display: "block", width: "100%" }} />
        <Button type="submit" disabled={!body.trim() || send.isPending}>Send</Button>
      </form>}
    </>}
  </section>;
}
