import assert from "node:assert/strict";
import { chatPeople, conversation, deleteMessage, editMessage, markConversationRead, photoUploadSlot, reactToMessage, reportMessage, sendMessage } from "../chat";
import { createGroup, editOrDeleteGroupMessage, groupDetail, groupLink, groupMembersAction, joinGroup, joinPreview, listGroups, reactToGroupMessage, sendGroupMessage } from "../groups";
import { makeCtx, type R2Like } from "../context";
import { handlePut } from "../storage";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const files = new Map<string, { data: ArrayBuffer; ct?: string }>();
  const FILES: R2Like = {
    put: async (k, v, o) => void files.set(k, { data: v as ArrayBuffer, ct: o?.httpMetadata?.contentType }),
    head: async (k) => (files.has(k) ? { size: files.get(k)!.data.byteLength } : null),
    delete: async (k) => void files.delete(k),
    get: async (k, o) => {
      const f = files.get(k);
      if (!f) return null;
      const bytes = new Uint8Array(f.data).slice(o?.range?.offset ?? 0, o?.range ? (o.range.offset + (o.range.length ?? f.data.byteLength)) : undefined);
      return { body: new Response(bytes).body, size: f.data.byteLength, httpMetadata: { contentType: f.ct } };
    },
  };
  // a stand-in for the photo check: says "adult" when the file starts with byte 0xFF 0xAD
  let aiCalls = 0;
  let dbCalls = 0; // every database request (the Cloudflare Free plan allows only 50 per visit)
  const fetchImpl: typeof fetch = async (input, init) => {
    if (String(input).includes("firestore.googleapis.com")) dbCalls++;
    if (String(input) === "https://api.anthropic.com/v1/messages") {
      aiCalls++;
      const b64 = JSON.parse(String(init!.body)).messages[0].content[0].source.data as string;
      const adult = atob(b64).charCodeAt(1) === 0xad;
      return new Response(JSON.stringify({ content: [{ type: "text", text: `{"adult": ${adult}}` }] }));
    }
    return fb.fetchImpl(input, init);
  };
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32), FILES, ANTHROPIC_API_KEY: "k" }, fetchImpl);
  const u = (id: number, name: string, extra: Record<string, unknown> = {}) => fb.seed(`users/${id}`, { id, email: `${name}@x.com`, emailLower: `${name}@x.com`, displayName: name, avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, removedAt: null, ...extra });
  u(1, "ada"); u(2, "bola"); u(3, "chi"); u(4, "boss", { role: "admin" }); u(5, "dayo");
  fb.seed("staffAliases/5", { userId: 5, alias: "Coach Sam" });
  fb.seed("sessions/s1", { userId: 2, createdAt: new Date(), lastAccessed: new Date(), expiresAt: new Date(Date.now() + 1e9) });
  const mk = (id: number, name: string, role = "user") => ({ id, displayName: name, email: `${name}@x.com`, role });
  const ada = mk(1, "ada"), bola = mk(2, "bola"), chi = mk(3, "chi"), admin = mk(4, "boss", "admin");
  const upload = async (actorId: number, bytes: number[]) => {
    const slot = await photoUploadSlot(ctx, { id: actorId }, bytes.length);
    await handlePut(new Request(`https://x.test${slot.presignedUrl}`, { method: "PUT", headers: { "content-type": "image/jpeg" }, body: new Uint8Array(bytes) }), ctx);
    return slot.photoKey;
  };
  console.log("chat");
  let m1 = 0;
  await test("send, list conversation, unread count and read marks", async () => {
    m1 = (await sendMessage(ctx, ada, { toUserId: 2, body: "Hello Bola" })).message.id;
    await sendMessage(ctx, ada, { toUserId: 2, body: "Are you free?" });
    const c = await conversation(ctx, bola, 1);
    assert.deepEqual(c.messages.map((m) => m.body), ["Hello Bola", "Are you free?"]);
    assert.equal(c.person.displayName, "ada");
    let p = await chatPeople(ctx, bola);
    assert.equal(p.totalUnread, 2);
    assert.equal(p.people[0].id, 1); assert.equal(p.people[0].unread, 2); assert.equal(p.people[0].lastMessage?.fromMe, false);
    assert.ok(p.people[0].lastMessage);
    await markConversationRead(ctx, bola, 1);
    p = await chatPeople(ctx, bola);
    assert.equal(p.totalUnread, 0);
    await assert.rejects(sendMessage(ctx, ada, { toUserId: 1, body: "me" }), /yourself/);
    await assert.rejects(conversation(ctx, ada, 999), /not found/);
  });
  await test("strangers cannot read someone else's conversation; the admin's real name stays hidden", async () => {
    assert.equal((await conversation(ctx, chi, 1)).messages.length, 0);
    await sendMessage(ctx, admin, { toUserId: 3, body: "Welcome" });
    assert.equal((await conversation(ctx, chi, 4)).person.displayName, "Klassroot");
    assert.equal((await chatPeople(ctx, chi, "boss")).people.length, 0);
    assert.equal((await chatPeople(ctx, chi, "klass")).people[0].id, 4);
    assert.equal((await chatPeople(ctx, chi, "Coach")).people[0].id, 5, "found by alias");
    assert.equal((await chatPeople(ctx, chi, "dayo")).people.length, 0, "not by real name");
  });
  await test("edit within 24 hours (own message only), delete for both, replies and reactions", async () => {
    const e = await editMessage(ctx, ada, { messageId: m1, body: "Hello Bola!" });
    assert.ok(e.message.editedAt);
    await assert.rejects(editMessage(ctx, bola, { messageId: m1, body: "hack" }), /not found/);
    const r = await sendMessage(ctx, bola, { toUserId: 1, body: "yes", replyToId: m1 });
    assert.equal(r.message.replyTo?.preview, "Hello Bola!");
    await assert.rejects(sendMessage(ctx, chi, { toUserId: 1, body: "x", replyToId: m1 }), /replying to/);
    let x = await reactToMessage(ctx, bola, { messageId: m1, emoji: "👍" });
    assert.deepEqual(x.message.reactions, [{ emoji: "👍", userIds: [2] }]);
    x = await reactToMessage(ctx, ada, { messageId: m1, emoji: "👍" });
    assert.deepEqual(x.message.reactions[0].userIds, [2, 1]);
    x = await reactToMessage(ctx, bola, { messageId: m1, emoji: "❤️" });
    assert.equal(x.message.reactions.length, 2);
    x = await reactToMessage(ctx, bola, { messageId: m1, emoji: "❤️" });
    assert.deepEqual(x.message.reactions, [{ emoji: "👍", userIds: [1] }]);
    await assert.rejects(reactToMessage(ctx, chi, { messageId: m1, emoji: "👍" }), /not found/);
    const d = await deleteMessage(ctx, ada, m1);
    assert.equal(d.message.deleted, true); assert.equal(d.message.body, ""); assert.deepEqual(d.message.reactions, []);
    await assert.rejects(editMessage(ctx, ada, { messageId: m1, body: "again" }), /deleted/);
    const c = await conversation(ctx, bola, 1);
    assert.equal(c.messages.find((m) => m.replyTo)?.replyTo?.gone, true);
  });
  await test("old messages can't be edited", async () => {
    const id = (await sendMessage(ctx, ada, { toUserId: 2, body: "old" })).message.id;
    await ctx.fs.update(`messages/${id}`, { createdAt: new Date(Date.now() - 25 * 3600_000) });
    await assert.rejects(editMessage(ctx, ada, { messageId: id, body: "new" }), /24 hours/);
  });
  await test("photos are checked: adult content, someone else's file and unfinished uploads are refused", async () => {
    const good = await upload(1, [0xff, 0xd8, 1, 2, 3]);
    const sent = await sendMessage(ctx, ada, { toUserId: 2, body: "", photoKey: good });
    assert.ok(sent.message.photoUrl?.startsWith("/_api/files/get?"));
    const bad = await upload(1, [0xff, 0xad, 1, 2, 3]);
    await assert.rejects(sendMessage(ctx, ada, { toUserId: 2, body: "", photoKey: bad }), /adult content/);
    await assert.rejects(sendMessage(ctx, bola, { toUserId: 1, body: "", photoKey: good }), /Invalid photo/);
    await assert.rejects(sendMessage(ctx, ada, { toUserId: 2, body: "", photoKey: "chat/1/00000000-0000-0000-0000-000000000000.jpg" }), /didn't finish/);
    const vid = "chat/1/11111111-1111-1111-1111-111111111111.mp4";
    await FILES.put(`private/${vid}`, new Uint8Array([1, 2, 3]).buffer, { httpMetadata: { contentType: "video/mp4" } });
    assert.ok((await sendMessage(ctx, ada, { toUserId: 2, body: "", videoKey: vid, scanKey: good })).message.videoUrl);
  });
  await test("with no checker configured, photos are not sent (fails closed)", async () => {
    const closed = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32), FILES }, fetchImpl);
    const key = await upload(1, [0xff, 0xd8, 9]);
    await assert.rejects(sendMessage(closed, ada, { toUserId: 2, body: "", photoKey: key }), /wasn't sent/);
    const off = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32), FILES, MEDIA_CHECK: "off" }, fetchImpl);
    assert.ok((await sendMessage(off, ada, { toUserId: 2, body: "", photoKey: key })).message.photoUrl);
  });
  await test("sending too fast is slowed down", async () => {
    for (let i = 0; i < 12; i++) await sendMessage(ctx, chi, { toUserId: 2, body: `m${i}` }).catch(() => {});
    await assert.rejects(sendMessage(ctx, chi, { toUserId: 2, body: "one more" }), /too fast/);
  });
  await test("reports: only people in the chat, not your own, once each, admins are told", async () => {
    const id = (await sendMessage(ctx, ada, { toUserId: 2, body: "rude" })).message.id;
    await assert.rejects(reportMessage(ctx, ada, { kind: "message", messageId: id, reason: "" }), /own message/);
    await assert.rejects(reportMessage(ctx, chi, { kind: "message", messageId: id, reason: "" }), /not found/);
    await reportMessage(ctx, bola, { kind: "message", messageId: id, reason: "rude" });
    await reportMessage(ctx, bola, { kind: "message", messageId: id, reason: "rude" });
    assert.equal([...fb.docs.keys()].filter((k) => k.startsWith("chatReports/")).length, 1);
    assert.equal([...fb.docs.keys()].filter((k) => k.startsWith("users/4/notifications/")).length, 1);
  });

  console.log("groups");
  let gid = 0, code = "";
  await test("only Gold members create groups", async () => {
    await assert.rejects(createGroup(ctx, ada, { name: "Maths", memberIds: [2] }), /Gold credibility/);
    assert.equal((await listGroups(ctx, ada)).canCreate, false);
    for (let i = 0; i < 3; i++) fb.seed(`kpCredibility/${i + 1}`, { userId: 1, points: 100_000 });
    const l = await listGroups(ctx, ada);
    assert.equal(l.canCreate, true);
    gid = (await createGroup(ctx, ada, { name: "Maths", memberIds: [2, 2, 1, 999] })).groupId;
    const d = await groupDetail(ctx, ada, gid);
    assert.deepEqual(d.members.map((m) => [m.userId, m.role]), [[1, "admin"], [2, "member"]]);
    await assert.rejects(groupDetail(ctx, chi, gid), /not found/);
  });
  await test("join link: admins make it, members don't see it, joining works until full or reset", async () => {
    await assert.rejects(groupLink(ctx, bola, { groupId: gid, action: "create" }), /Only group admins/);
    code = (await groupLink(ctx, ada, { groupId: gid, action: "create" })).code!;
    assert.equal((await groupLink(ctx, ada, { groupId: gid, action: "create" })).code, code);
    assert.equal((await groupDetail(ctx, bola, gid)).inviteCode, null);
    assert.equal((await groupDetail(ctx, ada, gid)).inviteCode, code);
    assert.deepEqual(await joinPreview(ctx, code), { name: "Maths", memberCount: 2, full: false });
    await assert.rejects(joinGroup(ctx, admin, code), /Admin accounts/);
    assert.equal((await joinGroup(ctx, chi, code)).alreadyMember, false);
    assert.equal((await joinGroup(ctx, chi, code)).alreadyMember, true);
    assert.equal((await joinPreview(ctx, code))!.memberCount, 3);
    const fresh = (await groupLink(ctx, ada, { groupId: gid, action: "reset" })).code!;
    assert.notEqual(fresh, code);
    await assert.rejects(joinGroup(ctx, mk(5, "dayo"), code), /no longer valid/);
    assert.equal(await joinPreview(ctx, code), null);
    await groupLink(ctx, ada, { groupId: gid, action: "disable" });
    assert.equal(await joinPreview(ctx, fresh), null);
  });
  await test("group messages: send, reply, react, edit, delete (admin can delete anyone's)", async () => {
    const s = await sendGroupMessage(ctx, bola, { groupId: gid, body: "hi all" });
    assert.equal(s.message.senderName, "bola");
    await assert.rejects(sendGroupMessage(ctx, mk(5, "dayo"), { groupId: gid, body: "x" }), /not found/);
    const r = await sendGroupMessage(ctx, chi, { groupId: gid, body: "hello", replyToId: s.message.id });
    assert.equal(r.message.replyTo?.preview, "hi all");
    await assert.rejects(sendGroupMessage(ctx, chi, { groupId: gid, body: "x", replyToId: 99999 }), /replying to/);
    assert.equal((await reactToGroupMessage(ctx, ada, { messageId: s.message.id, emoji: "🙏" })).message.reactions[0].emoji, "🙏");
    assert.equal((await listGroups(ctx, ada)).groups[0].lastMessage?.body, "hello");
    await assert.rejects(editOrDeleteGroupMessage(ctx, ada, { messageId: s.message.id, action: "edit", body: "x" }), /own messages/);
    await editOrDeleteGroupMessage(ctx, chi, { messageId: r.message.id, action: "edit", body: "hello again" });
    assert.equal((await listGroups(ctx, bola)).groups[0].lastMessage?.body, "hello again");
    await assert.rejects(editOrDeleteGroupMessage(ctx, bola, { messageId: r.message.id, action: "delete" }), /Only the sender or a group admin/);
    await editOrDeleteGroupMessage(ctx, ada, { messageId: r.message.id, action: "delete" });
    assert.equal((await listGroups(ctx, bola)).groups[0].lastMessage?.body, "This message was deleted");
    const d = await groupDetail(ctx, chi, gid);
    assert.equal(d.messages.length, 2); assert.equal(d.messages[1].deleted, true);
    await assert.rejects(reportMessage(ctx, bola, { kind: "group_message", messageId: s.message.id, reason: "" }), /own message/);
    await reportMessage(ctx, chi, { kind: "group_message", messageId: s.message.id, reason: "spam" });
  });
  await test("members: add, make admin, rename, remove (creator is protected), leave hands over admin, empty group disappears", async () => {
    await assert.rejects(groupMembersAction(ctx, bola, { groupId: gid, action: "rename", name: "X!" }), /Only group admins/);
    await groupMembersAction(ctx, ada, { groupId: gid, action: "add", userIds: [5, 5, 3, 999] });
    assert.equal((await groupDetail(ctx, ada, gid)).members.length, 4);
    await groupMembersAction(ctx, ada, { groupId: gid, action: "make_admin", userId: 2 });
    await groupMembersAction(ctx, bola, { groupId: gid, action: "rename", name: "Maths Club" });
    await assert.rejects(groupMembersAction(ctx, bola, { groupId: gid, action: "remove", userId: 1 }), /who created/);
    await assert.rejects(groupMembersAction(ctx, bola, { groupId: gid, action: "remove_admin", userId: 1 }), /stays an admin/);
    await groupMembersAction(ctx, bola, { groupId: gid, action: "remove", userId: 5 });
    assert.equal((await listGroups(ctx, mk(5, "dayo"))).groups.length, 0);
    await groupMembersAction(ctx, ada, { groupId: gid, action: "leave" });
    await groupMembersAction(ctx, bola, { groupId: gid, action: "remove_admin", userId: 2 }).catch(() => {});
    const d = await groupDetail(ctx, bola, gid);
    assert.equal(d.group.name, "Maths Club"); assert.equal(d.members.length, 2);
    await groupMembersAction(ctx, bola, { groupId: gid, action: "leave" });
    await groupMembersAction(ctx, chi, { groupId: gid, action: "leave" });
    assert.equal(fb.has(`chatGroups/${gid}`), false);
    assert.equal([...fb.docs.keys()].some((k) => k.startsWith("groupMessages/")), false);
  });
  await test("a busy chat stays well under the Free plan's 50 database calls per visit", async () => {
    for (let i = 100; i < 190; i++) u(i, `member${i}`);
    for (let i = 100; i < 190; i++) fb.seed(`sessions/z${i}`, { userId: i, createdAt: new Date(), lastAccessed: new Date(Date.now() - i * 1000), expiresAt: new Date(Date.now() + 1e9) });
    const many = await createGroup(ctx, ada, { name: "Everyone", memberIds: [] }).catch(() => null);
    dbCalls = 0;
    await chatPeople(ctx, ada, "");
    assert.ok(dbCalls <= 20, `chat people used ${dbCalls} database calls`);
    dbCalls = 0;
    await chatPeople(ctx, ada, "member");
    assert.ok(dbCalls <= 20, `chat search used ${dbCalls} database calls`);
    dbCalls = 0;
    await conversation(ctx, ada, 2);
    assert.ok(dbCalls <= 20, `a conversation used ${dbCalls} database calls`);
    dbCalls = 0;
    await listGroups(ctx, ada);
    assert.ok(dbCalls <= 20, `the group list used ${dbCalls} database calls`);
    void many;
  });
  console.log(`\n${passed} passed`);
  void aiCalls;
};
run().catch((e) => { console.error("FAILED:", e); process.exit(1); });
