import { useState } from "react";
import { Send, X } from "lucide-react";
import { Button } from "./Button";
import styles from "./InviteShare.module.css";

const KEY = "klassroot.telegramBanner.hidden";
const BOT = "https://t.me/klassrootBot";

const readHidden = () => {
  try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
};

// Invites members to follow Klassroot on Telegram (the bot shows new classes and links to the channel). Can be hidden for good.
export const TelegramBanner = () => {
  const [hidden, setHidden] = useState(readHidden);
  if (hidden) return null;
  const hide = () => {
    try { localStorage.setItem(KEY, "1"); } catch { /* private mode: hide for this visit only */ }
    setHidden(true);
  };
  return (
    <div className={styles.panel} role="note" style={{ borderColor: "#229ed9" }}>
      <p className={styles.muted} style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <Send size={16} color="#229ed9" /> Get new classes, courses and holiday coaching first: <b>Klassroot is on Telegram</b>.
      </p>
      <div className={styles.row}>
        <Button size="sm" asChild onClick={hide}>
          <a href={BOT} target="_blank" rel="noopener noreferrer">Join on Telegram</a>
        </Button>
        <Button size="sm" variant="ghost" onClick={hide}><X size={14} /> Not now</Button>
      </div>
    </div>
  );
};
