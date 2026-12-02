// The Klassroot Telegram bot: webhook secret, menu pages from real listings, AI answers, and the once-a-day channel post.
import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { dailyChannelPost, telegramWebhook, webhookSecret } from "../telegram";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };

const run = async () => {
  const fb = await makeFakeFirebase();
  const sent: { method: string; body: Record<string, unknown> }[] = [];
  let geminiCalls = 0;
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.startsWith("https://api.telegram.org/")) {
      const method = url.split("/").pop()!;
      sent.push({ method, body: JSON.parse(String(init?.body ?? "{}")) });
      const result = method === "getMe" ? { username: "KlassrootBot" } : { message_id: 1 };
      return new Response(JSON.stringify({ ok: true, result }), { headers: { "content-type": "application/json" } });
    }
    if (url.startsWith("https://generativelanguage.googleapis.com/")) {
      geminiCalls++;
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Yes! Klassroot has live classes <b>daily</b>." }] } }] }), { headers: { "content-type": "application/json" } });
    }
    return fb.fetchImpl(input, init);
  };
  const env = { ...fb.env, JWT_SECRET: "test-secret-test-secret-test-secret", TELEGRAM_BOT_TOKEN: "123:abc" };
  const ctx = makeCtx(env, fetchImpl);
  const secret = await webhookSecret("123:abc");
  const hook = (update: unknown, s = secret) => telegramWebhook(new Request("https://x.test/_api/telegram/webhook", { method: "POST", headers: { "x-telegram-bot-api-secret-token": s }, body: JSON.stringify(update) }), ctx);
  const last = () => sent[sent.length - 1];

  const day = 86400_000;
  fb.seed("users/5", { id: 5, displayName: "Tutor", role: "user", suspendedUntil: null, removedAt: null });
  fb.seed("users/6", { id: 6, displayName: "Gone", role: "user", suspendedUntil: null, removedAt: new Date() });
  fb.seed("classrooms/1", { id: 1, tutorId: 5, title: "WAEC Maths crash class", subject: "Maths", priceKobo: 200_000, startsAt: new Date(Date.now() + 2 * day), durationMinutes: 60, status: "published", enrollUntil: null });
  fb.seed("classrooms/2", { id: 2, tutorId: 6, title: "Hidden class", subject: "Maths", priceKobo: 0, startsAt: new Date(Date.now() + 2 * day), durationMinutes: 60, status: "published", enrollUntil: null });
  fb.seed("classrooms/3", { id: 3, tutorId: 5, title: "Past class", subject: "Maths", priceKobo: 0, startsAt: new Date(Date.now() - 2 * day), durationMinutes: 60, status: "published", enrollUntil: null });
  fb.seed("courses/1", { id: 1, creatorId: 5, title: "Excel for jobs", category: "Tech", priceKobo: 500_000, enrolledCount: 12, lessonCount: 8, status: "published" });
  fb.seed("holidayPrograms/1", { id: 1, title: "Coding for kids", ageMin: 7, ageMax: 12, mode: "online", startDate: new Date(Date.now() + 5 * day), endDate: new Date(Date.now() + 20 * day), schedule: "Mon-Fri 10am", priceKobo: 1_500_000, active: true });

  await test("a call without Telegram's secret is refused", async () => {
    assert.equal((await hook({ message: { message_id: 1, chat: { id: 7, type: "private" }, text: "/start" } }, "wrong")).status, 403);
    assert.equal(sent.length, 0);
  });

  await test("/start shows the welcome and the menu", async () => {
    assert.equal((await hook({ message: { message_id: 1, chat: { id: 7, type: "private" }, from: { id: 7, first_name: "Ada" }, text: "/start" } })).status, 200);
    assert.equal(last().method, "sendMessage");
    assert.match(String(last().body.text), /Hi Ada!/);
    assert.ok(JSON.stringify(last().body.reply_markup).includes("klassroot.com/register?utm_source=telegram"));
  });

  await test("classes lists only upcoming classes by active tutors", async () => {
    await hook({ message: { message_id: 2, chat: { id: 7, type: "private" }, text: "/classes" } });
    const t = String(last().body.text);
    assert.match(t, /WAEC Maths crash class/);
    assert.match(t, /₦2,000/);
    assert.doesNotMatch(t, /Hidden class|Past class/);
  });

  await test("tapping a menu button edits the message in place", async () => {
    await hook({ callback_query: { id: "q1", data: "holiday", from: { id: 7 }, message: { message_id: 9, chat: { id: 7, type: "private" } } } });
    assert.equal(sent[sent.length - 2].method, "answerCallbackQuery");
    assert.equal(last().method, "editMessageText");
    assert.match(String(last().body.text), /Coding for kids<\/b> \(ages 7–12, online\)/);
  });

  await test("in a group, ordinary chatter is ignored", async () => {
    const before = sent.length;
    await hook({ message: { message_id: 3, chat: { id: -100, type: "supergroup" }, text: "hello everyone" } });
    assert.equal(sent.length, before);
  });

  await test("without an AI key, a question gets the menu", async () => {
    await hook({ message: { message_id: 4, chat: { id: 7, type: "private" }, text: "do you have maths?" } });
    assert.match(String(last().body.text), /Here's what you can find/);
  });

  await test("with Gemini, a question gets a short answer (escaped) and a sign-up button", async () => {
    const aiCtx = makeCtx({ ...env, GEMINI_API_KEY: "g" }, fetchImpl);
    await telegramWebhook(new Request("https://x.test/w", { method: "POST", headers: { "x-telegram-bot-api-secret-token": secret }, body: JSON.stringify({ message: { message_id: 5, chat: { id: 8, type: "private" }, text: "do you have maths?" } }) }), aiCtx);
    assert.equal(geminiCalls, 1);
    assert.match(String(last().body.text), /&lt;b&gt;daily/);
    assert.ok(JSON.stringify(last().body.reply_markup).includes("Sign up free"));
  });

  await test("being made admin of a channel saves it and posts a hello", async () => {
    await hook({ my_chat_member: { chat: { id: -1001, type: "channel", title: "Klassroot", username: "klassroot" }, new_chat_member: { status: "administrator" } } });
    assert.equal(last().body.chat_id, -1001);
    assert.ok(JSON.stringify(last().body.reply_markup).includes("t.me/KlassrootBot"));
    assert.equal((fb.read("appSettings/telegram_channel") as { value: string }).value, "-1001");
    const before = sent.length;
    await hook({ my_chat_member: { chat: { id: -2002, type: "channel", title: "Someone else" }, new_chat_member: { status: "administrator" } } });
    assert.equal(sent.length, before, "a second channel is not taken over");
  });

  await test("after the channel is saved, the menu links to it and has a share button", async () => {
    await hook({ message: { message_id: 6, chat: { id: 7, type: "private" }, text: "/start" } });
    const kb = JSON.stringify(last().body.reply_markup);
    assert.ok(kb.includes("https://t.me/klassroot"), "channel button");
    assert.ok(kb.includes("t.me/share/url"), "share button");
  });

  await test("the channel gets one post a day, at 9am Nigeria time", async () => {
    const at8 = new Date("2026-12-03T07:10:00Z");
    const at9 = new Date("2026-12-03T08:07:00Z");
    assert.equal(await dailyChannelPost(ctx, at8), "skipped");
    assert.equal(await dailyChannelPost(ctx, at9), "posted");
    assert.equal(last().body.chat_id, "-1001");
    assert.equal(await dailyChannelPost(ctx, at9), "skipped");
    assert.equal(await dailyChannelPost(ctx, new Date("2026-12-04T08:07:00Z")), "posted");
  });

  console.log(`telegram: ${passed} passed`);
};

run().catch((e) => { console.error(e); process.exit(1); });
