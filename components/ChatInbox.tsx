import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { readPendingGroup } from "../helpers/groupInviteStore";
import { askForNotifications, canAskForNotifications, deviceNotify } from "../helpers/deviceNotify";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../helpers/useAuth";
import { channels } from "../helpers/realtimeChannels";
import { activeChat } from "../helpers/activeChat";
import type { ChatInboxEvent, NotificationEvent } from "../helpers/chatTypes";
import type { OutputType as ThreadData } from "../endpoints/chat/messages_GET.schema";
import type { OutputType as GroupData } from "../endpoints/group/detail_GET.schema";
import { useRealtimeChannel, useRealtimePresenceAnnounce, useRealtimeResync } from "./FlootRealtimeProvider";

// Listens to the logged-in person's private inbox and keeps chat data live:
// new messages are patched into the open conversation, the people list / unread
// badge refresh, and a toast appears when someone writes while you're elsewhere.
export const ChatInbox = () => {
  const { authState } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const me = authState.type === "authenticated" ? authState.user : null;

  // Browsers only allow the permission question after a tap, so ask on the first tap
  const loggedIn = !!me;
  useEffect(() => {
    if (!loggedIn || !canAskForNotifications()) return;
    const ask = () => {
      void askForNotifications();
      document.removeEventListener("click", ask);
    };
    document.addEventListener("click", ask);
    return () => document.removeEventListener("click", ask);
  }, [loggedIn]);

  // Someone opened a group link before signing in: take them to the group's join page once they are in
  useEffect(() => {
    if (!loggedIn) return;
    const pending = readPendingGroup();
    if (pending && window.location.pathname !== "/join-group") navigate(`/join-group?code=${encodeURIComponent(pending)}`);
  }, [loggedIn, navigate]);

  useRealtimeChannel(me ? channels.user(String(me.id)) : null, (ev: ChatInboxEvent | NotificationEvent) => {
    if (!me) return;
    if (ev?.kind === "notification") {
      qc.invalidateQueries({ queryKey: ["notifications"] });
      // money moved: refresh balances too
      qc.invalidateQueries({ queryKey: ["me"] });
      qc.invalidateQueries({ queryKey: ["worker"] });
      qc.invalidateQueries({ queryKey: ["employer"] });
      toast(ev.notification.title, {
        description: ev.notification.body || undefined,
        action: ev.notification.link
          ? { label: "Open", onClick: () => navigate(ev.notification.link as string) }
          : undefined,
      });
      deviceNotify(ev.notification.title, ev.notification.body || "", (ev.notification.link as string) || "/", `n-${ev.notification.id ?? ""}`);
      return;
    }
    if (ev?.kind === "group_update") {
      qc.invalidateQueries({ queryKey: ["chat", "groups"] });
      qc.invalidateQueries({ queryKey: ["chat", "group", ev.groupId] });
      return;
    }
    if (ev?.kind === "group_message") {
      const gm = ev.message;
      qc.setQueryData<GroupData>(["chat", "group", ev.groupId], (prev) => {
        if (!prev) return prev;
        return prev.messages.some((x) => x.id === gm.id)
          ? { ...prev, messages: prev.messages.map((x) => (x.id === gm.id ? gm : x)) }
          : { ...prev, messages: [...prev.messages, gm] };
      });
      qc.invalidateQueries({ queryKey: ["chat", "groups"] });
      const viewing = activeChat.groupId === ev.groupId && document.visibilityState === "visible";
      if (gm.senderId !== me.id && !gm.deleted && !viewing && !gm.editedAt) {
        const text = gm.body ? (gm.body.length > 80 ? gm.body.slice(0, 80) + "…" : gm.body) : gm.videoUrl ? "🎬 Video" : "📷 Photo";
        toast(ev.groupName, {
          description: `${gm.senderName}: ${text}`,
          action: { label: "Open", onClick: () => navigate("/messages") },
        });
        deviceNotify(ev.groupName, `${gm.senderName}: ${text}`, "/messages", `group-${ev.groupId}`);
      }
      return;
    }
    if (ev?.kind === "message_update") {
      // edited, deleted or reacted to: replace the message in the open conversation
      const u = ev.message;
      const other = u.senderId === me.id ? u.recipientId : u.senderId;
      qc.setQueryData<ThreadData>(["chat", "thread", other], (prev) =>
        prev ? { ...prev, messages: prev.messages.map((x) => (x.id === u.id ? u : x)) } : prev
      );
      qc.invalidateQueries({ queryKey: ["chat", "people"] });
      return;
    }
    if (ev?.kind !== "message") return;
    const m = ev.message;
    const otherId = m.senderId === me.id ? m.recipientId : m.senderId;

    // Patch the open conversation (idempotent by message id)
    qc.setQueryData<ThreadData>(["chat", "thread", otherId], (prev) => {
      if (!prev || prev.messages.some((x) => x.id === m.id)) return prev;
      return { ...prev, messages: [...prev.messages, m] };
    });
    qc.invalidateQueries({ queryKey: ["chat", "people"] });

    if (m.senderId !== me.id) {
      const viewing = activeChat.userId === m.senderId && document.visibilityState === "visible";
      if (!viewing && !m.deleted && !m.editedAt) {
        const preview = !m.body ? (m.videoUrl ? "🎬 Video" : "📷 Photo") : m.body.length > 80 ? m.body.slice(0, 80) + "…" : m.body;
        toast(ev.senderName, {
          description: preview,
          action: { label: "Open", onClick: () => navigate(`/messages?with=${m.senderId}`) },
        });
        deviceNotify(ev.senderName, preview, `/messages?with=${m.senderId}`, `dm-${m.senderId}`);
      }
    }
  });

  // tell the others in chat that I am online
  useRealtimePresenceAnnounce(me ? channels.presenceIn("online") : null);

  // Realtime is at-most-once: catch up after a dropped connection
  useRealtimeResync([["chat"]]);
  return null;
};