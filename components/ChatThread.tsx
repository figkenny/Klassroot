import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Copy, Flag, ImagePlus, Pencil, Reply, Send, Trash2, X } from "lucide-react";
import { CHAT_REACTIONS, replyPreview, type ChatMessage } from "../helpers/chatTypes";
import { postChatReact } from "../endpoints/chat/react_POST.schema";
import { postChatDelete } from "../endpoints/chat/delete_POST.schema";
import { postChatEdit } from "../endpoints/chat/edit_POST.schema";
import { toast } from "sonner";
import { UserAvatar } from "./UserAvatar";
import { KlassrootBadge } from "./KlassrootBadge";
import { Button } from "./Button";
import { Skeleton } from "./Skeleton";
import { Textarea } from "./Textarea";
import { PresenceLabel } from "./PresenceLabel";
import { useMe } from "../helpers/useMe";
import { useOnlineIds } from "../helpers/useOnlineIds";
import { roleLabel } from "../helpers/roleLabel";
import { formatChatTime } from "../helpers/formatChatTime";
import { getChatMessages, type OutputType as ThreadData } from "../endpoints/chat/messages_GET.schema";
import { postChatSend } from "../endpoints/chat/send_POST.schema";
import { postChatRead } from "../endpoints/chat/read_POST.schema";
import { postChatReport } from "../endpoints/chat/report_POST.schema";
import { uploadChatMedia, CHAT_ACCEPT } from "../helpers/chatMedia";
import { activeChat } from "../helpers/activeChat";
import styles from "./ChatThread.module.css";

export const ChatThread = ({ userId, onBack }: { userId: number; onBack: () => void }) => {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const online = useOnlineIds();
  const [text, setText] = useState("");
  const [uploading, setUploading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastReadRef = useRef<number | null>(null);
  const threadKey = ["chat", "thread", userId];
  const scrollDownRef = useRef<() => void>(() => {});

  useEffect(() => {
    activeChat.userId = userId;
    document.body.classList.add("chat-open");
    return () => {
      if (activeChat.userId === userId) activeChat.userId = null;
      document.body.classList.remove("chat-open");
    };
  }, [userId]);

  // Live via ChatInbox (patches this cache); refetch on open to catch anything missed
  const thread = useQuery({
    queryKey: threadKey,
    queryFn: () => getChatMessages(userId),
    staleTime: Infinity,
    refetchOnMount: "always",
  });

  const send = useMutation({
    mutationFn: postChatSend,
    onSuccess: ({ message }) => {
      qc.setQueryData<ThreadData>(threadKey, (prev) =>
        !prev || prev.messages.some((m) => m.id === message.id)
          ? prev
          : { ...prev, messages: [...prev.messages, message] }
      );
      qc.invalidateQueries({ queryKey: ["chat", "people"] });
      setText("");
      setReplyingTo(null);
      scrollDownRef.current();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // edit, delete and react: the server answers with the updated message and also pushes it to both people
  const patch = (message: ChatMessage) =>
    qc.setQueryData<ThreadData>(threadKey, (prev) => (prev ? { ...prev, messages: prev.messages.map((x) => (x.id === message.id ? message : x)) } : prev));
  const done = ({ message }: { message: ChatMessage }) => {
    patch(message);
    qc.invalidateQueries({ queryKey: ["chat", "people"] });
  };
  const react = useMutation({ mutationFn: postChatReact, onSuccess: done, onError: (e: Error) => toast.error(e.message) });
  const del = useMutation({ mutationFn: postChatDelete, onSuccess: done, onError: (e: Error) => toast.error(e.message) });
  const edit = useMutation({
    mutationFn: postChatEdit,
    onSuccess: (r) => {
      done(r);
      setEditing(null);
      setText("");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const [menuId, setMenuId] = useState<number | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const jumpTo = (id: number) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.add(styles.flash);
    window.setTimeout(() => el.classList.remove(styles.flash), 1300);
  };

  const messages = thread.data?.messages;
  const lastIncomingId = messages
    ? [...messages].reverse().find((m) => m.senderId === userId)?.id ?? null
    : null;

  // Opening the conversation (or receiving a new message in it) marks it read
  useEffect(() => {
    if (lastIncomingId === null || lastReadRef.current === lastIncomingId) return;
    lastReadRef.current = lastIncomingId;
    postChatRead({ withUserId: userId })
      .then(() => qc.invalidateQueries({ queryKey: ["chat", "people"] }))
      .catch(() => {});
  }, [lastIncomingId, userId, qc]);

  // Keep the newest message in view: after the screen has drawn it, and again once photos have loaded
  const scrollDown = () => {
    const go = () => bottomRef.current?.scrollIntoView({ block: "end" });
    requestAnimationFrame(go);
    window.setTimeout(go, 150);
    window.setTimeout(go, 500);
  };
  scrollDownRef.current = scrollDown;
  const lastIsMine = (id: number) => !!messages && messages[messages.length - 1]?.id === id;
  useEffect(() => {
    scrollDown();
  }, [messages?.length]);

  const submit = () => {
    const body = text.trim();
    if (!body || send.isPending || uploading || edit.isPending) return;
    if (editing) {
      edit.mutate({ messageId: editing.id, body });
      return;
    }
    send.mutate({ toUserId: userId, body, replyToId: replyingTo?.id });
  };

  const sendPhoto = async (file: File) => {
    setUploading(true);
    try {
      const media = await uploadChatMedia(file);
      await send.mutateAsync({ toUserId: userId, body: text.trim(), replyToId: replyingTo?.id, ...media });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send the file");
    } finally {
      setUploading(false);
    }
  };

  const person = thread.data?.person;

  return (
    <div className={styles.thread}>
      <div className={styles.head}>
        <button type="button" className={styles.back} onClick={onBack} aria-label="Back to chats">
          <ArrowLeft size={24} strokeWidth={2.5} />
        </button>
        {person ? (
          <>
            <Link to={`/u/${person.id}`} aria-label={`View ${person.displayName}'s profile`}>
              <UserAvatar name={person.displayName} url={person.avatarUrl} />
            </Link>
            <div className={styles.who}>
              <span className={styles.name}>{person.displayName}</span>
              {person.role === "admin" && <KlassrootBadge size={16} />}
              <span className={styles.role}>{person.role === "admin" ? "Verified" : roleLabel(person.role, person.accountType)}</span>
              <PresenceLabel connected={online.has(String(person.id))} lastSeenAt={person.lastSeenAt} />
            </div>
          </>
        ) : (
          <div className={styles.who}>
            <span className={styles.name}>Conversation</span>
          </div>
        )}
      </div>

      <div className={styles.messages}>
        {thread.error && !thread.data ? (
          <p className={styles.muted}>{(thread.error as Error).message}</p>
        ) : !thread.data ? (
          <Skeleton style={{ height: 160 }} />
        ) : thread.data.messages.length === 0 ? (
          <p className={styles.muted}>No messages yet. Say hello to {thread.data.person.displayName}.</p>
        ) : (
          thread.data.messages.map((m) => {
            const mine = m.senderId === me?.id;
            const open = menuId === m.id && !m.deleted;
            const myReaction = m.reactions?.find((r) => me && r.userIds.includes(me.id))?.emoji;
            return (
              <div key={m.id} id={`msg-${m.id}`} className={`${styles.bubbleRow} ${mine ? styles.mineRow : ""}`}>
                <div className={`${styles.col} ${mine ? styles.colMine : ""}`}>
                  <div
                    className={`${styles.bubble} ${mine ? styles.mine : styles.theirs} ${m.deleted ? styles.deleted : ""} ${m.deleted ? "" : styles.tappable}`}
                    onClick={() => !m.deleted && setMenuId(open ? null : m.id)}
                  >
                    {m.deleted ? (
                      <span className={styles.body}>This message was deleted</span>
                    ) : (
                      <>
                        {m.replyTo && (
                          <button
                            type="button"
                            className={styles.quote}
                            onClick={(e) => {
                              e.stopPropagation();
                              jumpTo(m.replyTo!.id);
                            }}
                          >
                            <span className={styles.quoteName}><Reply size={11} /> {m.replyTo.senderId === me?.id ? "You" : m.replyTo.senderName}</span>
                            <span className={styles.quoteText}>{m.replyTo.preview}</span>
                          </button>
                        )}
                        {m.photoUrl && (
                          <a href={m.photoUrl} target="_blank" rel="noreferrer" className={styles.photoLink} onClick={(e) => e.stopPropagation()}>
                            <img src={m.photoUrl} alt="Shared photo" className={styles.photo} loading="lazy" onLoad={() => lastIsMine(m.id) && scrollDown()} />
                          </a>
                        )}
                        {m.videoUrl && (
                          <video src={m.videoUrl} controls preload="metadata" playsInline className={styles.photo} onClick={(e) => e.stopPropagation()} />
                        )}
                        {m.body && <span className={styles.body}>{m.body}</span>}
                      </>
                    )}
                    <span className={styles.stamp}>
                      {m.editedAt && !m.deleted ? "edited · " : ""}
                      {formatChatTime(m.createdAt)}
                    </span>
                  </div>

                  {!m.deleted && m.reactions && m.reactions.length > 0 && (
                    <div className={styles.reactions}>
                      {m.reactions.map((r) => {
                        const iReacted = !!me && r.userIds.includes(me.id);
                        return (
                          <button
                            key={r.emoji}
                            type="button"
                            className={`${styles.reactChip} ${iReacted ? styles.reactChipOn : ""}`}
                            onClick={() => react.mutate({ messageId: m.id, emoji: r.emoji as (typeof CHAT_REACTIONS)[number] })}
                            aria-label={`${r.emoji} ${r.userIds.length}`}
                          >
                            {r.emoji} {r.userIds.length > 1 ? r.userIds.length : ""}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {open && (
                    <div className={styles.menu}>
                      <div className={styles.emojiRow}>
                        {CHAT_REACTIONS.map((e) => (
                          <button
                            key={e}
                            type="button"
                            className={`${styles.emojiBtn} ${myReaction === e ? styles.emojiOn : ""}`}
                            onClick={() => {
                              react.mutate({ messageId: m.id, emoji: e });
                              setMenuId(null);
                            }}
                            aria-label={`React ${e}`}
                          >
                            {e}
                          </button>
                        ))}
                      </div>
                      <div className={styles.menuActions}>
                        <button
                          type="button"
                          className={styles.menuBtn}
                          onClick={() => {
                            setReplyingTo(m);
                            setEditing(null);
                            setMenuId(null);
                          }}
                        >
                          <Reply size={14} /> Reply
                        </button>
                        {m.body && (
                          <button
                            type="button"
                            className={styles.menuBtn}
                            onClick={() => {
                              navigator.clipboard?.writeText(m.body).then(() => toast.success("Copied"), () => {});
                              setMenuId(null);
                            }}
                          >
                            <Copy size={14} /> Copy
                          </button>
                        )}
                        {mine && m.body && (
                          <button
                            type="button"
                            className={styles.menuBtn}
                            onClick={() => {
                              setEditing(m);
                              setText(m.body);
                              setMenuId(null);
                            }}
                          >
                            <Pencil size={14} /> Edit
                          </button>
                        )}
                        {!mine && (
                          <button
                            type="button"
                            className={styles.menuBtn}
                            onClick={() => {
                              setMenuId(null);
                              const reason = window.prompt("Why are you reporting this message? (for example: adult content)");
                              if (reason === null) return;
                              postChatReport({ kind: "message", messageId: m.id, reason }).then(
                                () => toast.success("Reported. Our team will review it."),
                                (e: Error) => toast.error(e.message),
                              );
                            }}
                          >
                            <Flag size={14} /> Report
                          </button>
                        )}
                        {mine && (
                          <button
                            type="button"
                            className={`${styles.menuBtn} ${styles.danger}`}
                            onClick={() => {
                              setMenuId(null);
                              if (window.confirm("Delete this message for everyone?")) del.mutate({ messageId: m.id });
                            }}
                          >
                            <Trash2 size={14} /> Delete
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {replyingTo && !editing && (
        <div className={styles.replyBar}>
          <Reply size={14} />
          <span className={styles.replyText}>
            Replying to <strong>{replyingTo.senderId === me?.id ? "yourself" : thread.data?.person.displayName}</strong>: <em>{replyPreview(replyingTo.body, !!replyingTo.photoUrl, !!replyingTo.videoUrl)}</em>
          </span>
          <button type="button" className={styles.editCancel} onClick={() => setReplyingTo(null)} aria-label="Cancel reply">
            <X size={14} />
          </button>
        </div>
      )}
      {editing && (
        <div className={styles.editBar}>
          <Pencil size={14} /> Editing message
          <button
            type="button"
            className={styles.editCancel}
            onClick={() => {
              setEditing(null);
              setText("");
            }}
          >
            <X size={14} /> Cancel
          </button>
        </div>
      )}
      <div className={styles.composer}>
        <input
          ref={fileRef}
          type="file"
          accept={CHAT_ACCEPT}
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void sendPhoto(file);
          }}
        />
        <Button
          variant="outline"
          size="icon-lg"
          onClick={() => fileRef.current?.click()}
          disabled={uploading || send.isPending || !!editing}
          aria-label="Send a photo or video"
        >
          <ImagePlus size={20} />
        </Button>
        <Textarea
          rows={1}
          disableResize
          placeholder="Type a message"
          value={text}
          maxLength={2000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          className={styles.input}
        />
        <Button size="icon-lg" onClick={submit} disabled={!text.trim() || send.isPending || uploading || edit.isPending} aria-label={editing ? "Save changes" : "Send message"}>
          <Send size={20} />
        </Button>
      </div>
    </div>
  );
};