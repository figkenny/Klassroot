// Holiday coaching: only the admin posts programmes and sets prices; parents pay with Paystack and join the class channel.
import assert from "node:assert/strict";
import superjson from "superjson";
import { makeCtx } from "../context";
import { paystackWebhook } from "../endpoints/money";
import { addCashSignup, adminHoliday, claimHoliday, publicPrograms, registerChild, saveProgram, verifyHoliday } from "../holiday";
import { saveProgram as _s } from "../holiday";
import { schema as saveSchema } from "../../endpoints/admin/holiday_program_save_POST.schema";
import { adminSave, adminGet } from "../endpoints/holiday";
import { cleanDiagram } from "../../helpers/aiParse";
import { paystackSignature } from "../paystack";
import { makeFakeFirebase } from "./fakeFirestore";

void _s;
let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };

const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "test-secret-test-secret-test-secret", PAYSTACK_SECRET_KEY: "sk_test_x" }, fb.fetchImpl);
  fb.seed("users/9", { id: 9, email: "admin@example.com", emailLower: "admin@example.com", displayName: "Admin", avatarUrl: null, role: "admin", accountType: "employer", suspendedUntil: null, removedAt: null });
  fb.seed("users/1", { id: 1, email: "mum@example.com", emailLower: "mum@example.com", displayName: "Mum", avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, removedAt: null });
  const admin = { id: 9 };
  const future = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);

  let programId = 0;
  await test("admin posts a programme with a price and gets a class channel", async () => {
    const input = saveSchema.parse({ title: "Art for kids", description: "Draw and colour", ageMin: 6, ageMax: 12, mode: "online", venue: "", startDate: future(3), endDate: future(10), schedule: "Mon-Fri 10am", priceKobo: 1_500_000, seats: 2, classLink: "https://meet.google.com/abc", whatsappLink: "", active: true });
    const r = await saveProgram(ctx, admin, input);
    programId = r.id;
    const c = fb.read(`classrooms/${r.classroomId}`) as { status: string; tutorId: number; joinLink: string };
    assert.equal(c.status, "holiday");
    assert.equal(c.tutorId, 9);
    assert.equal(c.joinLink, "https://meet.google.com/abc");
  });

  await test("a normal member cannot post or price a programme", async () => {
    const req = new Request("https://x.test/a", { method: "POST", body: superjson.stringify({}) });
    assert.equal((await adminSave(req, ctx)).status, 401);
    assert.equal((await adminGet(new Request("https://x.test/a"), ctx)).status, 401);
  });

  await test("the public sees the admin's price and places left", async () => {
    const r = await publicPrograms(ctx);
    assert.equal(r.programs.length, 1);
    assert.equal(r.programs[0].priceKobo, 1_500_000);
    assert.equal(r.programs[0].seatsLeft, 2);
  });

  let reference = "";
  await test("a parent signs up and pays; the place is only paid after Paystack confirms", async () => {
    const reg = await registerChild(ctx, { programId, parentName: "Mum", parentEmail: "mum@example.com", parentPhone: "08031234567", childName: "Tolu", childAge: 8 }, "https://klassroot.com");
    reference = reg.reference;
    assert.match(reference, /^HOL-[A-Z0-9]{12}$/);
    assert.equal((await verifyHoliday(ctx, reference)).status, "pending");
    fb.paystackPaid.set(reference, { id: 77, amount: 1_500_000, currency: "NGN", status: "success" });
    const v = await verifyHoliday(ctx, reference);
    assert.equal(v.status, "paid");
  });

  await test("an underpayment is not accepted", async () => {
    const reg = await registerChild(ctx, { programId, parentName: "Dad", parentEmail: "dad@example.com", parentPhone: "08039999999", childName: "Ife", childAge: 9 }, "https://klassroot.com");
    fb.paystackPaid.set(reg.reference, { id: 78, amount: 100, currency: "NGN", status: "success" });
    assert.equal((await verifyHoliday(ctx, reg.reference)).status, "pending");
    await ctx.fs.delete(`holidayRegistrations/${reg.reference}`);
  });

  await test("the Paystack webhook confirms a holiday payment", async () => {
    const reg = await registerChild(ctx, { programId, parentName: "Aunty", parentEmail: "aunty@example.com", parentPhone: "08037777777", childName: "Kemi", childAge: 10 }, "https://klassroot.com");
    fb.paystackPaid.set(reg.reference, { id: 79, amount: 1_500_000, currency: "NGN", status: "success" });
    const raw = JSON.stringify({ event: "charge.success", data: { reference: reg.reference } });
    const sig = await paystackSignature(raw, "sk_test_x");
    const res = await paystackWebhook(new Request("https://x.test/w", { method: "POST", body: raw, headers: { "x-paystack-signature": sig } }), ctx);
    assert.equal(res.status, 200);
    assert.equal((fb.read(`holidayRegistrations/${reg.reference}`) as { status: string }).status, "paid");
  });

  await test("the class is full when all places are taken", async () => {
    await assert.rejects(() => registerChild(ctx, { programId, parentName: "X", parentEmail: "x@example.com", parentPhone: "08030000000", childName: "Z", childAge: 8 }, "https://klassroot.com"), /full/i);
  });

  await test("a paid parent who signs in joins the class channel once", async () => {
    const c = await claimHoliday(ctx, { id: 1 }, reference);
    await claimHoliday(ctx, { id: 1 }, reference);
    assert.equal(c.childName, "Tolu");
    assert.ok(fb.has(`classEnrollments/${c.classroomId}_1`));
    assert.equal((fb.read(`classrooms/${c.classroomId}`) as { enrolledCount: number }).enrolledCount, 1);
  });

  await test("the admin adds a transfer sign-up and sees the totals", async () => {
    await addCashSignup(ctx, admin, { programId, childName: "Bayo", childAge: 7, parentName: "Pa", parentPhone: "08031111111", parentEmail: "", amountKobo: 1_000_000 });
    const a = await adminHoliday(ctx);
    assert.equal(a.programs[0].paidCount, 3);
    assert.equal(a.programs[0].joinedCount, 1);
  });

  await test("bad prices and links are refused", async () => {
    assert.throws(() => saveSchema.parse({ title: "Bad", ageMin: 5, ageMax: 9, mode: "online", startDate: future(1), endDate: future(2), schedule: "x y", priceKobo: -5, seats: 5 }));
    assert.throws(() => saveSchema.parse({ title: "Bad", ageMin: 5, ageMax: 9, mode: "online", startDate: future(1), endDate: future(2), schedule: "x y", priceKobo: 100, seats: 5, classLink: "http://evil" }));
  });

  await test("children's drawings keep colours and extra shapes for the admin only", async () => {
    const raw = { title: "Sun", items: [{ t: "ellipse", cx: 100, cy: 100, rx: 50, ry: 30, fill: true, color: "yellow" }, { t: "rect", x: 10, y: 10, w: 40, h: 40, color: "red" }, { t: "circle", cx: 5, cy: 5, r: 3, color: "nope" }] };
    const rich = cleanDiagram(raw, { rich: true })!;
    assert.equal(rich.items.length, 3);
    assert.equal(rich.items[0].color, "yellow");
    assert.equal(rich.items[2].color, undefined);
    const plain = cleanDiagram(raw)!;
    assert.equal(plain.items.length, 1);
    assert.equal(plain.items[0].color, undefined);
  });

  console.log(`\n${passed} holiday tests passed`);
};
run().catch((e) => { console.error(e); process.exit(1); });
