import { Link, useNavigate } from "react-router-dom";
import { Bell, LogOut, Megaphone, MessageCircle, Trophy } from "lucide-react";
import { UserAvatar } from "./UserAvatar";
import { BrandMark } from "./BrandMark";
import { TutorTick } from "./TutorTick";
import { LagosClock } from "./LagosClock";
import { Button } from "./Button";
import { useAuth } from "../helpers/useAuth";
import { useMe } from "../helpers/useMe";
import { useChatPeople } from "../helpers/useChatPeople";
import { useNotifications } from "../helpers/useNotifications";
import { formatNaira } from "../helpers/formatNaira";
import { roleLabel } from "../helpers/roleLabel";
import styles from "./AppHeader.module.css";

export const AppHeader = ({ className }: { className?: string }) => {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const { data: me } = useMe();
  const { data: chat } = useChatPeople();
  const unread = chat?.totalUnread ?? 0;
  const { data: notes } = useNotifications();
  const alerts = notes?.unread ?? 0;

  return (
    <header className={`${styles.header} ${className || ""}`}>
      <div className={styles.top}>
        <Link to="/dashboard" className={styles.brand} aria-label="Klassroot home">
          <BrandMark onDark className={styles.brandMark} />
        </Link>
        <LagosClock className={styles.clock} />
        <div className={styles.right}>
          {me?.role === "admin" && (
            <Button asChild variant="ghost" size="sm" className={styles.headerBtn}>
              <Link to="/admin">Admin</Link>
            </Button>
          )}
          <Button asChild variant="ghost" size="icon-md" className={styles.headerBtn}>
            <Link to="/news" aria-label="News and updates"><Megaphone size={18} /></Link>
          </Button>
          <Button asChild variant="ghost" size="icon-md" className={styles.headerBtn}>
            <Link to="/quiz" aria-label="Quiz Arena"><Trophy size={18} /></Link>
          </Button>
          <Button asChild variant="ghost" size="icon-md" className={`${styles.headerBtn} ${styles.messagesButton}`}>
            <Link to="/notifications" aria-label={alerts > 0 ? `Notifications, ${alerts} unread` : "Notifications"}>
              <Bell size={18} />
              {alerts > 0 && <span className={styles.unread}>{alerts > 99 ? "99+" : alerts}</span>}
            </Link>
          </Button>
          <Button asChild variant="ghost" size="icon-md" className={`${styles.headerBtn} ${styles.messagesButton}`}>
            <Link to="/messages" aria-label={unread > 0 ? `Chat, ${unread} unread` : "Chat"}>
              <MessageCircle size={18} />
              {unread > 0 && <span className={styles.unread}>{unread > 99 ? "99+" : unread}</span>}
            </Link>
          </Button>
          <Button
            variant="ghost"
            size="icon-md"
            className={styles.headerBtn}
            onClick={() => logout().then(() => navigate("/"))}
            aria-label="Log out"
          >
            <LogOut size={18} />
          </Button>
        </div>
      </div>

      {me && (
        <div className={styles.welcome}>
          <Link to="/profile" aria-label="Edit my profile">
            <UserAvatar
              name={me.displayName}
              url={me.avatarUrl}
              className={styles.avatar}
              fallbackClassName={styles.avatarFallback}
            />
          </Link>
          <div className={styles.who}>
            <span className={styles.hello}>Welcome back</span>
            <span className={styles.nameRow}>
              <span className={styles.name}>
                {me.displayName}
                {" "}
                <span className={styles.tick}><TutorTick badge={me.tutorBadge} /></span>
              </span>
            </span>
            <span className={styles.role}>{me.role !== "admin" && me.tutorBadge ? "Tutor" : roleLabel(me.role, me.accountType)}</span>
          </div>
          {me.role !== "admin" && (
            <div className={styles.balanceBox}>
              <span className={styles.balanceLabel}>Balance</span>
              <span className={styles.balance}>{formatNaira(me.balanceKobo)}</span>
            </div>
          )}
        </div>
      )}
    </header>
  );
};
