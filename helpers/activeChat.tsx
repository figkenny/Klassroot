// Which conversation is open on screen right now (so we don't pop a toast for it).
export const activeChat: { userId: number | null; groupId?: number | null } = { userId: null, groupId: null };
