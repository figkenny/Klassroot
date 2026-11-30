import { useState } from "react";
import { UserAvatar } from "./UserAvatar";
import { Badge } from "./Badge";
import { Input } from "./Input";
import { Skeleton } from "./Skeleton";
import { PresenceLabel } from "./PresenceLabel";
import { useChatPeople } from "../helpers/useChatPeople";
import { useOnlineIds } from "../helpers/useOnlineIds";
import { useDebounce } from "../helpers/useDebounce";
import { roleLabel } from "../helpers/roleLabel";
import { formatChatTime } from "../helpers/formatChatTime";
import styles from "./PeopleList.module.css";

export const PeopleList = ({ onOpen }: { onOpen: (userId: number) => void }) => {
  const [search, setSearch] = useState("");
  const q = useDebounce(search.trim(), 300);
  const { data, error } = useChatPeople(q);
  const online = useOnlineIds();

  return (
    <div className={styles.wrap}>
      <Input
        placeholder="Search people by name"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        aria-label="Search people"
      />

      {data && !q && data.people.length > 0 && (
        <p className={styles.network}>
          You see people in your network here.
          {data.totalMembers && data.totalMembers > data.people.length
            ? ` Klassroot has ${data.totalMembers} members in all, and many more are joining. Search by name to find and message anyone.`
            : " More people are joining Klassroot every day."}
        </p>
      )}

      {error && !data ? (
        <p className={styles.muted}>{(error as Error).message}</p>
      ) : !data ? (
        <Skeleton style={{ height: 200 }} />
      ) : data.people.length === 0 ? (
        <p className={styles.muted}>{q ? "No one with that name." : "No one else has joined yet."}</p>
      ) : (
        <ul className={styles.list}>
          {data.people.map((p) => (
            <li key={p.id} className={styles.item}>
              <button className={styles.row} onClick={() => onOpen(p.id)}>
                <UserAvatar name={p.displayName} url={p.avatarUrl} />
                <div className={styles.text}>
                  <div className={styles.topLine}>
                    <span className={styles.name}>{p.displayName}</span>
                    {p.lastMessage && (
                      <span className={styles.time}>{formatChatTime(p.lastMessage.createdAt)}</span>
                    )}
                  </div>
                  <PresenceLabel connected={online.has(String(p.id))} lastSeenAt={p.lastSeenAt} />
                  <div className={styles.bottomLine}>
                    <span className={`${styles.preview} ${p.unread > 0 ? styles.previewUnread : ""}`}>
                      {p.lastMessage
                        ? `${p.lastMessage.fromMe ? "You: " : ""}${p.lastMessage.body}`
                        : roleLabel(p.role, p.accountType)}
                    </span>
                    {p.unread > 0 && <Badge variant="success">{p.unread}</Badge>}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};