import type { GroupMessage } from "./groupTypes";

export type ChatMessage = {
  id: number;
  senderId: number;
  recipientId: number;
  // Empty for photo-only messages
  body: string;
  // Fresh private link to the attached photo (valid ~24h), or null
  photoUrl: string | null;
  // ISO string so the same shape works from the API and from realtime pushes
  createdAt: string;
  // Added later (older app versions ignore these): set when the sender edited the text
  editedAt?: string | null;
  // Fresh private link to an attached video, or null
  videoUrl?: string | null;
  // The sender deleted it for both people (body and photo are then empty)
  deleted?: boolean;
  // One reaction per person per message
  reactions?: ChatReaction[];
  // Set when this message is a reply to another one
  replyTo?: ReplyRef | null;
};

// The message a reply answers (shown as a small quote above the reply)
export type ReplyRef = { id: number; senderId: number; senderName: string; preview: string; gone: boolean };

export function replyPreview(body: string, hasPhoto: boolean, hasVideo: boolean): string {
  const t = body.trim();
  if (t) return t.length > 90 ? t.slice(0, 90) + "…" : t;
  return hasVideo ? "🎬 Video" : hasPhoto ? "📷 Photo" : "";
}

export type ChatReaction = { emoji: string; userIds: number[] };

// The reactions people can use
export const CHAT_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;

// What the server pushes to a person's private inbox channel when a message arrives.
export type ChatInboxEvent =
  | { kind: "message"; message: ChatMessage; senderName: string }
  // a message was edited, deleted or reacted to: replace it everywhere it's shown
  | { kind: "message_update"; message: ChatMessage }
  // a group message was sent, edited or deleted
  | { kind: "group_message"; groupId: number; message: GroupMessage; groupName: string }
  // a group changed (members, admins, name) or you were added or removed: reload it
  | { kind: "group_update"; groupId: number };

// Pushed to the same private channel when something happens to the person's account.
export type NotificationEvent = {
  kind: "notification";
  notification: {
    id: number;
    type: string;
    title: string;
    body: string;
    link: string | null;
    createdAt: string;
  };
};
