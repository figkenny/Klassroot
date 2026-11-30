// Chat groups: shapes shared by the server and the app.
// Anyone with Gold credibility can start a group. The creator is its first admin; admins add and remove members and make other admins.

export const GROUP_MAX_MEMBERS = 100;
export const GROUP_MAX_PER_CREATOR = 20;

export type GroupRole = "admin" | "member";

export type GroupMessage = {
  id: number;
  groupId: number;
  senderId: number;
  senderName: string;
  body: string;
  photoUrl: string | null;
  videoUrl: string | null;
  createdAt: string;
  editedAt: string | null;
  deleted: boolean;
  reactions: { emoji: string; userIds: number[] }[];
  replyTo?: { id: number; senderId: number; senderName: string; preview: string; gone: boolean } | null;
};

export type GroupSummary = {
  id: number;
  name: string;
  memberCount: number;
  myRole: GroupRole;
  lastMessage: { body: string; senderName: string; createdAt: string } | null;
};

export type GroupMember = { userId: number; displayName: string; avatarUrl: string | null; role: GroupRole };
