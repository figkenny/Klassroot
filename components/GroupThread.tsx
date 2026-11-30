import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Copy, Flag, ImagePlus, Pencil, Reply, Send, Trash2, Users, X } from "lucide-react";
import { CHAT_REACTIONS, replyPreview } from "../helpers/chatTypes";
import { uploadChatMedia, CHAT_ACCEPT } from "../helpers/chatMedia";
import { postGroupReact } from "../endpoints/group/react_POST.schema";
import { postChatReport } from "../endpoints/chat/report_POST.schema";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Skeleton } from "./Skeleton";
import { Textarea } from "./Textarea";
import { UserAvatar } from "./UserAvatar";
import { PersonPicker, type PickedPerson } from "./PersonPicker";
import { GroupLinkShare } from "./GroupLinkShare";
import { useMe } from "../helpers/useMe";
import { formatChatTime } from "../helpers/formatChatTime";
import { activeChat } from "../helpers/activeChat";
import type { GroupMessage } from "../helpers/groupTypes";
import { getGroup, type OutputType as GroupData } from "../endpoints/group/detail_GET.schema";
import { postGroupSend } from "../endpoints/group/send_POST.schema";
import { postGroupMessage } from "../endpoints/group/message_POST.schema";
import { postGroupMembers, type InputType as MembersInput } from "../endpoints/group/members_POST.schema";
import chat from "./ChatThread.module.css";
import styles from "./GroupThread.module.css";

export const GroupThread = ({ groupId, onBack }: { groupId: number; onBack: () => void }) => {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const key = ["chat", "group", groupId];
  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollDownRef = useRef<() => void>(() => {});
  const [text, setText] = useState("");
  const [menuId, setMenuId] = useState<number | null>(null);
  const [editing, setEditing] = useState<GroupMessage | null>(null);
  const [replyingTo, setReplyingTo] = useState<GroupMessage | null>(null);
  const jumpTo = (id: number) => {
    const el = document.getElementById(`gmsg-${id}`);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.add(chat.flash);
    window.setTimeout(() => el.classList.remove(chat.flash), 1300);
  };
  const [showMembers, setShowMembers] = useState(false);
  const [adding, setAdding] = useState<PickedPerson[]>([]);
  const [newName, setNewName] = useState("");

  useEffect(() => {
    activeChat.groupId = groupId;
    document.body.classList.add("chat-open");
    return () => {
      if (activeChat.groupId === groupId) activeChat.groupId = null;
      document.body.classList.remove("chat-open");
    };
  }, [groupId]);

  const q = useQuery({ queryKey: key, queryFn: () => getGroup(groupId), staleTime: Infinity, refetchOnMount: "always" });

  const patch = (m: GroupMessage) =>
    qc.setQueryData<GroupData>(key, (prev) => {
      if (!prev) return prev;
      return prev.messages.some((x) => x.id === m.id) ? { ...prev, messages: prev.messages.map((x) => (x.id === m.id ? m : x)) } : { ...prev, messages: [...prev.messages, m] };
    });

  const send = useMutation({
    mutationFn: postGroupSend,
    onSuccess: ({ message }) => {
      patch(message);
      setText("");
      setReplyingTo(null);
      scrollDownRef.current();
      qc.invalidateQueries({ queryKey: ["chat", "groups"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const change = useMutation({
    mutationFn: postGroupMessage,
    onSuccess: ({ message }) => {
      patch(message);
      setEditing(null);
      setText("");
      qc.invalidateQueries({ queryKey: ["chat", "groups"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const react = useMutation({
    mutationFn: postGroupReact,
    onSuccess: ({ message }) => patch(message),
    onError: (e: Error) => toast.error(e.message),
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const sendFile = async (file: File) => {
    setUploading(true);
    try {
      const media = await uploadChatMedia(file);
      await send.mutateAsync({ groupId, body: text.trim(), replyToId: replyingTo?.id, ...media });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send the file");
    } finally {
      setUploading(false);
    }
  };
  const members = useMutation({
    mutationFn: (v: Omit<MembersInput, "groupId">) => postGroupMembers({ groupId, ...v }),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ["chat", "groups"] });
      if (v.action === "add") setAdding([]);
      if (v.action === "leave") onBack();
      if (v.action === "rename") setNewName("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const count = q.data?.messages.length;
  // Keep the newest message in view: after the screen has drawn it, and again once photos have loaded
  const scrollDown = () => {
    const go = () => bottomRef.current?.scrollIntoView({ block: "end" });
    requestAnimationFrame(go);
    window.setTimeout(go, 150);
    window.setTimeout(go, 500);
  };
  scrollDownRef.current = scrollDown;
  useEffect(() => {
    scrollDown();
  }, [count]);

  const submit = () => {
    const body = text.trim();
    if (!body || send.isPending || change.isPending) return;
    if (editing) change.mutate({ messageId: editing.id, action: "edit", body });
    else send.mutate({ groupId, body, replyToId: replyingTo?.id });
  };

  const backButton = (
    <button type="button" className={chat.back} onClick={onBack} aria-label="Back to groups">
      <ArrowLeft size={24} strokeWidth={2.5} />
    </button>
  );

  if (q.error && !q.data) {
    return (
      <div className={chat.thread}>
        <div className={chat.head}>{backButton}</div>
        <p className={`${chat.muted} ${chat.loading}`}>{(q.error as Error).message}</p>
      </div>
    );
  }
  if (!q.data) {
    return (
      <div className={chat.thread}>
        <div className={chat.head}>{backButton}</div>
        <div className={chat.loading}><Skeleton style={{ height: 200 }} /></div>
      </div>
    );
  }
  const d = q.data;
  const isAdmin = d.myRole === "admin";

  return (
    <div className={chat.thread}>
      <div className={chat.head}>
        {backButton}
        <div className={chat.who}>
          <span className={chat.name}>{d.group.name}</span>
          <span className={chat.role}>{d.members.length} members{isAdmin ? " · you are admin" : ""}</span>
        </div>
        <button
          type="button"
          className={`${chat.iconBtn} ${showMembers ? chat.iconBtnOn : ""}`}
          onClick={() => setShowMembers((v) => !v)}
          aria-label={showMembers ? "Hide members" : "Show members"}
          aria-pressed={showMembers}
        >
          <Users size={20} />
        </button>
      </div>

      {showMembers && (
        <div className={styles.panel}>
          <ul className={styles.members}>
            {d.members.map((m) => (
              <li key={m.userId} className={styles.member}>
                <Link to={`/u/${m.userId}`}><UserAvatar name={m.displayName} url={m.avatarUrl} /></Link>
                <span className={styles.mname}>{m.displayName}{m.userId === me?.id ? " (you)" : ""}</span>
                {m.role === "admin" && <span className={styles.tag}>Admin</span>}
                {isAdmin && m.userId !== me?.id && m.userId !== d.group.createdBy && (
                  <span className={styles.acts}>
                    {m.role === "admin" ? (
                      <button className={styles.small} disabled={members.isPending} onClick={() => members.mutate({ action: "remove_admin", userId: m.userId })}>Remove admin</button>
                    ) : (
                      <button className={styles.small} disabled={members.isPending} onClick={() => members.mutate({ action: "make_admin", userId: m.userId })}>Make admin</button>
                    )}
                    <button
                      className={`${styles.small} ${styles.dangerBtn}`}
                      disabled={members.isPending}
                      onClick={() => window.confirm(`Remove ${m.displayName} from the group?`) && members.mutate({ action: "remove", userId: m.userId })}
                    >
                      Remove
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>

          {isAdmin && <GroupLinkShare key={d.inviteCode ?? "none"} groupId={groupId} groupName={d.group.name} code={d.inviteCode ?? null} />}
          {isAdmin && (
            <>
              <strong>Add people</strong>
              <PersonPicker picked={adding} onChange={setAdding} exclude={d.members.map((m) => m.userId)} />
              <div>
                <Button size="sm" disabled={!adding.length || members.isPending} onClick={() => members.mutate({ action: "add", userIds: adding.map((p) => p.id) })}>
                  Add {adding.length || ""} {adding.length === 1 ? "person" : "people"}
                </Button>
              </div>
              <div className={styles.row}>
                <div className={styles.grow}>
                  <Input placeholder="Rename group" value={newName} maxLength={60} onChange={(e) => setNewName(e.target.value)} aria-label="New group name" />
                </div>
                <Button size="sm" variant="outline" disabled={newName.trim().length < 2 || members.isPending} onClick={() => members.mutate({ action: "rename", name: newName })}>
                  Rename
                </Button>
              </div>
            </>
          )}
          <div>
            <Button
              size="sm"
              variant="outline"
              disabled={members.isPending}
              onClick={() => window.confirm("Leave this group?") && members.mutate({ action: "leave" })}
            >
              Leave group
            </Button>
          </div>
        </div>
      )}

      <div className={chat.messages}>
        {d.messages.length === 0 ? (
          <p className={chat.muted}>No messages yet. Say hello to the group.</p>
        ) : (
          d.messages.map((m) => {
            const mine = m.senderId === me?.id;
            const open = menuId === m.id && !m.deleted;
            return (
              <div key={m.id} id={`gmsg-${m.id}`} className={`${chat.bubbleRow} ${mine ? chat.mineRow : ""}`}>
                <div className={`${chat.col} ${mine ? chat.colMine : ""}`}>
                  <div
                    className={`${chat.bubble} ${mine ? chat.mine : chat.theirs} ${m.deleted ? chat.deleted : chat.tappable}`}
                    onClick={() => !m.deleted && setMenuId(open ? null : m.id)}
                  >
                    <span className={styles.sender}>{mine ? "You" : m.senderName}{d.members.find((x) => x.userId === m.senderId)?.role === "admin" ? " · admin" : ""}</span>
                    {!m.deleted && m.replyTo && (
                      <button
                        type="button"
                        className={chat.quote}
                        onClick={(e) => {
                          e.stopPropagation();
                          jumpTo(m.replyTo!.id);
                        }}
                      >
                        <span className={chat.quoteName}><Reply size={11} /> {m.replyTo.senderId === me?.id ? "You" : m.replyTo.senderName}</span>
                        <span className={chat.quoteText}>{m.replyTo.preview}</span>
                      </button>
                    )}
                    {!m.deleted && m.photoUrl && (
                      <a href={m.photoUrl} target="_blank" rel="noreferrer" className={chat.photoLink} onClick={(e) => e.stopPropagation()}>
                        <img src={m.photoUrl} alt="Shared photo" className={chat.photo} loading="lazy" onLoad={() => m.id === d.messages[d.messages.length - 1]?.id && scrollDown()} />
                      </a>
                    )}
                    {!m.deleted && m.videoUrl && (
                      <video src={m.videoUrl} controls preload="metadata" playsInline className={chat.photo} onClick={(e) => e.stopPropagation()} />
                    )}
                    {(m.deleted || m.body) && <span className={chat.body}>{m.deleted ? "This message was deleted" : m.body}</span>}
                    <span className={chat.stamp}>
                      {m.editedAt && !m.deleted ? "edited · " : ""}
                      {formatChatTime(m.createdAt)}
                    </span>
                  </div>
                  {!m.deleted && m.reactions && m.reactions.length > 0 && (
                    <div className={chat.reactions}>
                      {m.reactions.map((r) => {
                        const on = !!me && r.userIds.includes(me.id);
                        return (
                          <button
                            key={r.emoji}
                            type="button"
                            className={`${chat.reactChip} ${on ? chat.reactChipOn : ""}`}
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
                    <div className={chat.menu}>
                      <div className={chat.emojiRow}>
                        {CHAT_REACTIONS.map((e) => (
                          <button
                            key={e}
                            type="button"
                            className={`${chat.emojiBtn} ${m.reactions?.find((r) => me && r.userIds.includes(me.id))?.emoji === e ? chat.emojiOn : ""}`}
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
                      <div className={chat.menuActions}>
                        <button
                          type="button"
                          className={chat.menuBtn}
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
                            className={chat.menuBtn}
                            onClick={() => {
                              navigator.clipboard?.writeText(m.body).then(() => toast.success("Copied"), () => {});
                              setMenuId(null);
                            }}
                          >
                            <Copy size={14} /> Copy
                          </button>
                        )}
                        {!mine && (
                          <button
                            type="button"
                            className={chat.menuBtn}
                            onClick={() => {
                              setMenuId(null);
                              const reason = window.prompt("Why are you reporting this message? (for example: adult content)");
                              if (reason === null) return;
                              postChatReport({ kind: "group_message", messageId: m.id, reason }).then(
                                () => toast.success("Reported. Our team will review it."),
                                (e: Error) => toast.error(e.message),
                              );
                            }}
                          >
                            <Flag size={14} /> Report
                          </button>
                        )}
                        {mine && m.body && (
                          <button
                            type="button"
                            className={chat.menuBtn}
                            onClick={() => {
                              setEditing(m);
                              setText(m.body);
                              setMenuId(null);
                            }}
                          >
                            <Pencil size={14} /> Edit
                          </button>
                        )}
                        {(mine || isAdmin) && (
                          <button
                            type="button"
                            className={`${chat.menuBtn} ${chat.danger}`}
                            onClick={() => {
                              setMenuId(null);
                              if (window.confirm("Delete this message for everyone?")) change.mutate({ messageId: m.id, action: "delete" });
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
        <div className={chat.replyBar}>
          <Reply size={14} />
          <span className={chat.replyText}>
            Replying to <strong>{replyingTo.senderId === me?.id ? "yourself" : replyingTo.senderName}</strong>: <em>{replyPreview(replyingTo.body, !!replyingTo.photoUrl, !!replyingTo.videoUrl)}</em>
          </span>
          <button type="button" className={chat.editCancel} onClick={() => setReplyingTo(null)} aria-label="Cancel reply">
            <X size={14} />
          </button>
        </div>
      )}
      {editing && (
        <div className={chat.editBar}>
          <Pencil size={14} /> Editing message
          <button type="button" className={chat.editCancel} onClick={() => { setEditing(null); setText(""); }}>
            <X size={14} /> Cancel
          </button>
        </div>
      )}
      <div className={chat.composer}>
        <input
          ref={fileRef}
          type="file"
          accept={CHAT_ACCEPT}
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void sendFile(file);
          }}
        />
        <Button variant="outline" size="icon-lg" onClick={() => fileRef.current?.click()} disabled={uploading || send.isPending || !!editing} aria-label="Send a photo or video">
          <ImagePlus size={20} />
        </Button>
        <Textarea
          rows={1}
          disableResize
          placeholder="Message the group"
          value={text}
          maxLength={2000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          className={chat.input}
        />
        <Button size="icon-lg" onClick={submit} disabled={!text.trim() || send.isPending || uploading || change.isPending} aria-label={editing ? "Save changes" : "Send message"}>
          <Send size={20} />
        </Button>
      </div>
    </div>
  );
};
