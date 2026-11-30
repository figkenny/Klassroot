import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bell, Home, MessageCircle, Trophy, User } from "lucide-react";
import { useAuth } from "../helpers/useAuth";
import { useChatPeople } from "../helpers/useChatPeople";
import { useNotifications } from "../helpers/useNotifications";
import styles from "./BottomNav.module.css";

const APP_PATHS = ["/dashboard", "/messages", "/notifications", "/profile", "/admin", "/u/", "/quiz", "/news"];

// Phone-style navigation bar. Only shown to logged-in people inside the app, and only on small screens.
export const BottomNav = () => {
  const { authState } = useAuth();
  const { pathname } = useLocation();
  const show = authState.type === "authenticated" && APP_PATHS.some((p) => pathname === p || pathname.startsWith(p));

  useEffect(() => {
    document.body.classList.toggle("has-bottom-nav", show);
    return () => document.body.classList.remove("has-bottom-nav");
  }, [show]);

  return show ? <BottomNavBar pathname={pathname} /> : null;
};

const BottomNavBar = ({ pathname }: { pathname: string }) => {
  const { data: chat } = useChatPeople();
  const { data: notes } = useNotifications();

  const items = [
    { to: "/dashboard", label: "Home", icon: Home, badge: 0 },
    { to: "/quiz", label: "Quiz", icon: Trophy, badge: 0 },
    { to: "/messages", label: "Chat", icon: MessageCircle, badge: chat?.totalUnread ?? 0 },
    { to: "/notifications", label: "Alerts", icon: Bell, badge: notes?.unread ?? 0 },
    { to: "/profile", label: "Profile", icon: User, badge: 0 },
  ];

  return (
    <nav className={styles.nav} aria-label="Main">
      {items.map((it) => {
        const active = pathname === it.to || (it.to === "/dashboard" && pathname === "/admin");
        return (
          <Link key={it.to} to={it.to} className={`${styles.item} ${active ? styles.active : ""}`} aria-current={active ? "page" : undefined}>
            <span className={styles.iconWrap}>
              <it.icon size={22} />
              {it.badge > 0 && <span className={styles.badge}>{it.badge > 99 ? "99+" : it.badge}</span>}
            </span>
            <span className={styles.label}>{it.label}</span>
          </Link>
        );
      })}
    </nav>
  );
};