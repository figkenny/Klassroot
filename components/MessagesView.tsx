import { ChatThread } from "./ChatThread";
import { GroupThread } from "./GroupThread";
import { GroupsPanel } from "./GroupsPanel";
import { PeopleList } from "./PeopleList";
import { positiveId, usePageQuery } from "../helpers/usePageQuery";
import styles from "./MessagesView.module.css";

// The whole text-chat experience (people list or groups -> conversation). Used as the "Chat" tab on
// every dashboard and on the /messages page.
export const MessagesView = () => {
  const { params, update } = usePageQuery();
  const userId = positiveId(params.get("with"));
  const groupId = positiveId(params.get("group"));
  const tab = params.get("chatView") === "groups" || !!groupId ? "groups" : "people";

  if (userId) {
    return <ChatThread key={userId} userId={userId} onBack={() => update({ with: null })} />;
  }
  if (groupId) {
    return <GroupThread key={groupId} groupId={groupId} onBack={() => update({ group: null, chatView: "groups" })} />;
  }
  return (
    <div className={styles.wrap}>
      <div className={styles.tabs} role="tablist">
        <button role="tab" aria-selected={tab === "people"} className={`${styles.tab} ${tab === "people" ? styles.tabOn : ""}`} onClick={() => update({ chatView: null })}>
          Chats
        </button>
        <button role="tab" aria-selected={tab === "groups"} className={`${styles.tab} ${tab === "groups" ? styles.tabOn : ""}`} onClick={() => update({ chatView: "groups" })}>
          Groups
        </button>
      </div>
      {tab === "people" ? (
        <>
          <p className={styles.hint}>Chat with anyone on Klassroot and send photos. Real conversations also build your credibility.</p>
          <PeopleList onOpen={(id) => update({ with: id, group: null })} />
        </>
      ) : (
        <GroupsPanel onOpen={(id) => update({ group: id, with: null, chatView: "groups" })} />
      )}
    </div>
  );
};
