import { useChatPeople } from "../helpers/useChatPeople";
import styles from "./ChatTabLabel.module.css";

// "Chat" tab text with a gold unread counter
export const ChatTabLabel = () => {
  const { data } = useChatPeople();
  const unread = data?.totalUnread ?? 0;
  return (
    <>
      Chat
      {unread > 0 && <span className={styles.badge}>{unread > 99 ? "99+" : unread}</span>}
    </>
  );
};