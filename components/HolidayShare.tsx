import { Copy, Share2 } from "lucide-react";
import { Button } from "./Button";
import { copyText } from "../helpers/shareActions";

export const HOLIDAY_LINK = "https://www.klassroot.com/holiday";

// Share buttons for the holiday register page: the phone's share sheet where there is one, WhatsApp, and copy link.
export const HolidayShare = ({ title, size = "sm" }: { title?: string; size?: "sm" | "default" }) => {
  const text = title
    ? `${title}: live online holiday class for children on Klassroot. See the details and register here: ${HOLIDAY_LINK}`
    : `Holiday classes for children this December on Klassroot. Live online, small groups, certificates. See the classes and register here: ${HOLIDAY_LINK}`;
  const canShare = typeof navigator !== "undefined" && typeof (navigator as Navigator & { share?: unknown }).share === "function";
  const share = async () => {
    try {
      await navigator.share({ title: title ?? "Holiday classes for children", text, url: HOLIDAY_LINK });
    } catch {
      // closed without sharing
    }
  };
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {canShare && (
        <Button size={size} onClick={share}>
          <Share2 size={14} /> Share
        </Button>
      )}
      <Button size={size} variant={canShare ? "outline" : "default"} asChild>
        <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
          <Share2 size={14} /> WhatsApp
        </a>
      </Button>
      <Button size={size} variant="outline" onClick={() => copyText(HOLIDAY_LINK, "Link copied")}>
        <Copy size={14} /> Copy link
      </Button>
    </div>
  );
};
