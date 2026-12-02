import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, LogOut, type LucideIcon } from "lucide-react";
import { useAuth } from "../helpers/useAuth";
import { Tabs } from "./Tabs";
import styles from "./DashboardShell.module.css";

const PALETTE = 7;

export type NavItem =
  | { value: string; label: ReactNode; icon: LucideIcon; group: string; to?: undefined }
  | { to: string; label: ReactNode; icon: LucideIcon; group: string; value?: undefined };

// The dashboard menu is a home screen of grouped picture tiles (no side menu). Tapping a tile opens that section with an
// "All sections" button on top to come back. Items with `value` switch the dashboard section; items with `to` open another page.
// A section value that is empty (or not in the list) means "show the home screen".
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
  const current = value ?? inner;
  const currentItem = items.find((i) => i.value !== undefined && i.value === current);
  const atHome = !currentItem;

  const change = (v: string) => {
    setInner(v);
    onValueChange?.(v);
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  };

  // keep the group order of first appearance
  const groups = Array.from(new Set(items.map((i) => i.group)));
  // every entry gets its own bold colour (its position in the whole menu picks it), so each one is easy to tell apart
  const paletteIndex = (item: NavItem) => items.indexOf(item) % PALETTE;

  return (
    <Tabs value={current} onValueChange={change} className={`${styles.shell} ${className ?? ""}`}>
      {atHome ? (
        <nav className={styles.home} aria-label="Dashboard menu">
          {groups.map((g) => (
            <section key={g} className={styles.group}>
              <h2 className={styles.groupTitle}>{g}</h2>
              <div className={styles.grid}>
                {items
                  .filter((i) => i.group === g)
                  .map((i) => {
                    const inner = (
                      <>
                        <span className={styles.tile} aria-hidden="true">
                          <i.icon className={styles.glyph} strokeWidth={1.8} />
                        </span>
                        <span className={styles.itemText}>{i.label}</span>
                      </>
                    );
                    const cls = `${styles.item} ${styles[`c${paletteIndex(i)}`]}`;
                    return i.to ? (
                      <Link key={i.to} to={i.to} className={cls}>{inner}</Link>
                    ) : (
                      <button key={i.value} type="button" className={cls} onClick={() => change(i.value as string)}>{inner}</button>
                    );
                  })}
              </div>
            </section>
          ))}
          <section className={styles.group}>
            <div className={styles.grid}>
              <button
                type="button"
                className={`${styles.item} ${styles.c6}`}
                onClick={() => void logout().then(() => navigate("/"))}
              >
                <span className={styles.tile} aria-hidden="true"><LogOut className={styles.glyph} strokeWidth={1.8} /></span>
                <span className={styles.itemText}>Sign out</span>
              </button>
            </div>
          </section>
        </nav>
      ) : (
        <>
          <div className={styles.backBar}>
            <button type="button" className={styles.back} onClick={() => change("")}>
              <ArrowLeft size={18} /> All sections
            </button>
            <span className={styles.here}>{currentItem?.label}</span>
          </div>
          <div className={styles.content}>{children}</div>
        </>
      )}
    </Tabs>
  );
};
