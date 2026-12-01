import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LogOut, Menu, X, type LucideIcon } from "lucide-react";
import { useAuth } from "../helpers/useAuth";
import { Tabs, TabsList, TabsTrigger } from "./Tabs";
import styles from "./DashboardShell.module.css";

const PALETTE = 7;

export type NavItem =
  | { value: string; label: ReactNode; icon: LucideIcon; group: string; to?: undefined }
  | { to: string; label: ReactNode; icon: LucideIcon; group: string; value?: undefined };

// The dashboard menu: a vertical list down the LEFT-hand side on wider screens (grouped, with icons), and a slide-in
// drawer from the left on phones. Items with `value` switch the dashboard section; items with `to` open another page.
export const DashboardShell = ({
  items,
  defaultValue,
  value,
  onValueChange,
  className,
  children,
}: {
  items: NavItem[];
  defaultValue: string;
  value?: string;
  onValueChange?: (v: string) => void;
  className?: string;
  children: ReactNode;
}) => {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [inner, setInner] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const current = value ?? inner;
  const currentLabel = items.find((i) => i.value === current)?.label;

  const change = (v: string) => {
    setInner(v);
    onValueChange?.(v);
    setOpen(false);
  };

  // keep the group order of first appearance
  const groups = Array.from(new Set(items.map((i) => i.group)));
  // every entry gets its own bold colour (its position in the whole menu picks it), so each one is easy to tell apart
  const paletteIndex = (item: NavItem) => items.indexOf(item) % PALETTE;

  return (
    <Tabs value={current} onValueChange={change} orientation="vertical" className={`${styles.shell} ${className ?? ""}`}>
      <button type="button" className={styles.menuBar} onClick={() => setOpen(true)} aria-label="Open menu">
        <span className={styles.menuIcon}><Menu size={22} /></span>
        <span className={styles.menuText}>
          <span className={styles.menuLabel}>Menu</span>
          <span className={styles.menuHint}>Tap to see all {items.length} sections</span>
        </span>
        <span className={styles.menuCurrent}>{currentLabel}</span>
      </button>
      {open && <div className={styles.scrim} onClick={() => setOpen(false)} aria-hidden="true" />}

      <aside className={`${styles.side} ${open ? styles.sideOpen : ""}`}>
        <button type="button" className={styles.close} onClick={() => setOpen(false)} aria-label="Close menu">
          <X size={20} />
        </button>
        <div className={styles.banner}>
          <span className={styles.bannerTitle}>Everything you need is here</span>
          <span className={styles.bannerSub}>{groups.join(" · ")}</span>
        </div>
        <TabsList className={styles.list} aria-label="Dashboard menu">
          {groups.map((g) => (
            <div key={g} className={styles.group}>
              <div className={styles.groupTitle}>{g}</div>
              {items
                .filter((i) => i.group === g)
                .map((i) =>
                  i.to ? (
                    <Link key={i.to} to={i.to} className={`${styles.link} ${styles[`c${paletteIndex(i)}`]}`} onClick={() => setOpen(false)}>
                      <span className={styles.tile}><i.icon size={18} /></span>
                      <span className={styles.itemText}>{i.label}</span>
                    </Link>
                  ) : (
                    <TabsTrigger key={i.value} value={i.value as string} className={`${styles.item} ${styles[`c${paletteIndex(i)}`]}`}>
                      <span className={styles.tile}><i.icon size={18} /></span>
                      <span className={styles.itemText}>{i.label}</span>
                    </TabsTrigger>
                  )
                )}
            </div>
          ))}
        </TabsList>
        <button
          type="button"
          className={styles.signOut}
          onClick={() => {
            setOpen(false);
            void logout().then(() => navigate("/"));
          }}
        >
          <span className={styles.signOutTile}><LogOut size={18} /></span>
          <span>Sign out</span>
        </button>
      </aside>

      <div className={styles.content}>{children}</div>
    </Tabs>
  );
};