import { useState } from "react";
import { ChatThread } from "./ChatThread";
import { GroupThread } from "./GroupThread";
import { GroupsPanel } from "./GroupsPanel";
import { PeopleList } from "./PeopleList";
import styles from "./MessagesView.module.css";

// The whole text-chat experience (people list or groups -> conversation). Used as the "Chat" tab on
// every dashboard and on the /messages page.
export const MessagesView = ({ initialUserId = null, initialGroupId = null }: { initialUserId?: number | null; initialGroupId?: number | null }) => {
  const [userId, setUserId] = useState<number | null>(initialUserId);
  const [groupId, setGroupId] = useState<number | null>(initialGroupId);
  const [tab, setTab] = useState<"people" | "groups">(initialGroupId ? "groups" : "people");

  if (userId) {
    return <ChatThread key={userId} userId={userId} onBack={() => setUserId(null)} />;
  }
  if (groupId) {
    return <GroupThread key={groupId} groupId={groupId} onBack={() => setGroupId(null)} />;
  }
  return (
    <div className={styles.wrap}>
      <div className={styles.tabs} role="tablist">
        <button role="tab" aria-selected={tab === "people"} className={`${styles.tab} ${tab === "people" ? styles.tabOn : ""}`} onClick={() => setTab("people")}>
          Chats
        </button>
        <button role="tab" aria-selected={tab === "groups"} className={`${styles.tab} ${tab === "groups" ? styles.tabOn : ""}`} onClick={() => setTab("groups")}>
          Groups
        </button>
      </div>
      {tab === "people" ? (
        <>
          <p className={styles.hint}>Chat with anyone on Klassroot and send photos. Real conversations also build your credibility.</p>
          <PeopleList onOpen={setUserId} />
        </>
      ) : (
        <GroupsPanel onOpen={setGroupId} />
      )}
    </div>
  );
};
