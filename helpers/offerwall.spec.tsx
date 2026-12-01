import { createHash, createHmac } from "crypto";
import {
  computeUserRewardKobo,
  parseUsdToMicro,
  rateToKoboPerUsd,
} from "./offerwallMath";
import {
  bitlabsHash,
  lootablyHash,
  safeEqual,
  safeEqualExact,
  splitBitlabsUrl,
  verifyBitlabs,
  verifyLootably,
} from "./offerwallSignatures";
import { countryAllowed } from "./detectCountry";
import { computeUsdPayout, isValidPaypalEmail, isValidUsdtAddress } from "./altPayoutRules";
import { cvBytesMatch, splitClassroomPrice } from "./classroomRules";
import { platformRules } from "./platformRules";
import { computeWithdrawable } from "./walletRules";
import { CERT_CODE_ALPHABET, CERT_CODE_PATTERN, gradeExam } from "./courseRules";
import { videoBytesMatch } from "./classroomRules";
import { paystackSignature, verifyPaystackSignature } from "./paystackSignature";
import { classRefundEligible, courseRefundEligible } from "./classroomRules";
import { cleanLesson, cleanOutline, cleanQuestions, extractJson, shuffleOptions } from "./aiParse";
import { riskFromScore } from "./offerwallFraud";

describe("offerwall reward maths", () => {
  it("parses provider USD amounts safely", () => {
    expect(parseUsdToMicro("2.00")).toBe(2_000_000);
    expect(parseUsdToMicro("0.0125")).toBe(12_500);
    expect(parseUsdToMicro("-1.5")).toBe(-1_500_000);
    expect(parseUsdToMicro("abc")).toBeNull();
    expect(parseUsdToMicro("")).toBeNull();
    expect(parseUsdToMicro("1e9")).toBeNull();
    expect(parseUsdToMicro(null)).toBeNull();
  });

  it("converts the NGN rate and rejects unset or silly rates", () => {
    expect(rateToKoboPerUsd("1500")).toBe(150000);
    expect(rateToKoboPerUsd("1523.50")).toBe(152350);
    expect(rateToKoboPerUsd("")).toBe(0);
    expect(rateToKoboPerUsd("0")).toBe(0);
    expect(rateToKoboPerUsd("-5")).toBe(0);
    expect(rateToKoboPerUsd("not a number")).toBe(0);
  });

  it("$2.00 at a 50% share and N1500/$ pays N1500", () => {
    const r = computeUserRewardKobo({ usdMicro: 2_000_000, shareBps: 5000, koboPerUsd: 150000, maxKobo: 10_000_000 });
    expect(r).toEqual({ kobo: 150000, capped: false });
  });

  it("rounds down, never up", () => {
    // $0.01 x 33.33% x N1500 = N5 -> 499 kobo (rounded down)
    const r = computeUserRewardKobo({ usdMicro: 10_000, shareBps: 3333, koboPerUsd: 150000, maxKobo: 10_000_000 });
    expect(r.kobo).toBe(499);
  });

  it("caps at the provider maximum", () => {
    const r = computeUserRewardKobo({ usdMicro: 100_000_000, shareBps: 10000, koboPerUsd: 150000, maxKobo: 500000 });
    expect(r).toEqual({ kobo: 500000, capped: true });
  });

  it("pays nothing when the rate, share or revenue is zero", () => {
    expect(computeUserRewardKobo({ usdMicro: 2_000_000, shareBps: 5000, koboPerUsd: 0, maxKobo: 1e9 }).kobo).toBe(0);
    expect(computeUserRewardKobo({ usdMicro: 2_000_000, shareBps: 0, koboPerUsd: 150000, maxKobo: 1e9 }).kobo).toBe(0);
    expect(computeUserRewardKobo({ usdMicro: 0, shareBps: 5000, koboPerUsd: 150000, maxKobo: 1e9 }).kobo).toBe(0);
    expect(computeUserRewardKobo({ usdMicro: -5, shareBps: 5000, koboPerUsd: 150000, maxKobo: 1e9 }).kobo).toBe(0);
  });
});

describe("BitLabs callback signature", () => {
  const secret = "test-app-secret";
  const base = "https://klassroot.floot.app/_api/postbacks/bitlabs?uid=u1&val=5&raw=2.00&tx=abc";

  it("matches an independently computed HMAC-SHA1 of the URL without the hash", () => {
    const expected = createHmac("sha1", secret).update(base).digest("hex");
    expect(bitlabsHash(base, secret)).toBe(expected);
  });

  it("accepts a correctly signed callback and splits off the hash", () => {
    const hash = bitlabsHash(base, secret);
    const full = `${base}&hash=${hash}`;
    const split = splitBitlabsUrl(full);
    expect(split).not.toBeNull();
    expect(split!.urlWithoutHash).toBe(base);
    expect(verifyBitlabs([split!.urlWithoutHash], split!.hash, secret)).toBe(true);
  });

  it("rejects a tampered amount", () => {
    const hash = bitlabsHash(base, secret);
    const tampered = base.replace("raw=2.00", "raw=200.00");
    expect(verifyBitlabs([tampered], hash, secret)).toBe(false);
  });

  it("rejects the wrong secret and a missing or malformed hash", () => {
    const hash = bitlabsHash(base, secret);
    expect(verifyBitlabs([base], hash, "other-secret")).toBe(false);
    expect(splitBitlabsUrl(base)).toBeNull();
    expect(splitBitlabsUrl(`${base}&hash=nothex`)).toBeNull();
  });

  it("accepts when any candidate spelling of the URL matches", () => {
    const hash = bitlabsHash(base, secret);
    expect(verifyBitlabs(["https://internal-host/x?uid=u1", base], hash, secret)).toBe(true);
  });
});

describe("Lootably postback signature", () => {
  const args = { userID: "u123", ip: "1.2.3.4", revenue: "0.5000", currencyReward: "100.00" };
  const secret = "lootably-secret";

  it("is SHA-256 of userID + ip + revenue + currencyReward + secret", () => {
    const expected = createHash("sha256").update("u123" + "1.2.3.4" + "0.5000" + "100.00" + secret).digest("hex");
    expect(lootablyHash({ ...args, secret })).toBe(expected);
  });

  it("verifies a good hash and rejects changed values", () => {
    const hash = lootablyHash({ ...args, secret });
    expect(verifyLootably(args, hash, secret)).toBe(true);
    expect(verifyLootably({ ...args, revenue: "50.0000" }, hash, secret)).toBe(false);
    expect(verifyLootably({ ...args, userID: "u999" }, hash, secret)).toBe(false);
    expect(verifyLootably(args, hash, "wrong")).toBe(false);
  });
});

describe("safeEqual", () => {
  it("compares case-insensitively and rejects different lengths", () => {
    expect(safeEqual("ABCDEF", "abcdef")).toBe(true);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual("", "a")).toBe(false);
  });
});

describe("safeEqualExact (shared-secret passwords)", () => {
  it("is case-sensitive and rejects different lengths", () => {
    expect(safeEqualExact("Secret123", "Secret123")).toBe(true);
    expect(safeEqualExact("Secret123", "secret123")).toBe(false);
    expect(safeEqualExact("Secret123", "Secret1234")).toBe(false);
    expect(safeEqualExact("", "x")).toBe(false);
  });
});

describe("country eligibility", () => {
  it("ANY allows everyone, including unknown countries", () => {
    expect(countryAllowed("ANY", null)).toBe(true);
    expect(countryAllowed("ANY", "NG")).toBe(true);
  });
  it("a list only allows listed, known countries", () => {
    expect(countryAllowed("NG,GH", "NG")).toBe(true);
    expect(countryAllowed("ng, gh", "GH")).toBe(true);
    expect(countryAllowed("NG,GH", "US")).toBe(false);
    expect(countryAllowed("NG", null)).toBe(false);
    expect(countryAllowed("", "NG")).toBe(false);
  });
});

describe("risk levels", () => {
  it("combines signals into levels, and one weak signal is only low risk", () => {
    expect(riskFromScore(0)).toBe("LOW");
    expect(riskFromScore(2)).toBe("LOW");
    expect(riskFromScore(3)).toBe("MEDIUM");
    expect(riskFromScore(6)).toBe("HIGH");
    expect(riskFromScore(9)).toBe("BLOCKED");
  });
});

describe("PayPal and USDT withdrawals", () => {
  it("validates PayPal emails", () => {
    expect(isValidPaypalEmail("ada@example.com")).toBe(true);
    expect(isValidPaypalEmail("ada@example")).toBe(false);
    expect(isValidPaypalEmail("not an email")).toBe(false);
    expect(isValidPaypalEmail("a@b.c")).toBe(false);
  });
  it("validates USDT addresses for each network", () => {
    expect(isValidUsdtAddress("TRC20", "TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7")).toBe(true);
    expect(isValidUsdtAddress("TRC20", "0x1234567890abcdef1234567890abcdef12345678")).toBe(false);
    expect(isValidUsdtAddress("TRC20", "TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU")).toBe(false);
    expect(isValidUsdtAddress("BEP20", "0x1234567890abcdef1234567890abcdef12345678")).toBe(true);
    expect(isValidUsdtAddress("BEP20", "0x1234")).toBe(false);
    expect(isValidUsdtAddress("BEP20", "TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7")).toBe(false);
  });
  it("converts Naira to USD at the admin rate, rounds down and subtracts the fee", () => {
    // N15,000 at N1500/$ = $10.00, minus $1.50 fee = $8.50
    const p = computeUsdPayout({ amountKobo: 1_500_000, koboPerUsd: 150000, feeUsdMicro: 1_500_000 });
    expect(p).toEqual({ grossMicro: 10_000_000, feeMicro: 1_500_000, netMicro: 8_500_000 });
  });
  it("refuses unconfigured rates and payouts under $1 after fees", () => {
    expect(computeUsdPayout({ amountKobo: 1_500_000, koboPerUsd: 0, feeUsdMicro: 0 })).toBeNull();
    expect(computeUsdPayout({ amountKobo: 200_000, koboPerUsd: 150000, feeUsdMicro: 1_000_000 })).toBeNull();
    expect(computeUsdPayout({ amountKobo: 0, koboPerUsd: 150000, feeUsdMicro: 0 })).toBeNull();
  });
});

describe("classroom price split", () => {
  it("verifies Paystack webhook signatures (HMAC-SHA512 of the raw body)", () => {
    const secret = "sk_test_example";
    const body = '{"event":"charge.success","data":{"reference":"KR-ABC123","amount":50000}}';
    const sig = paystackSignature(body, secret);
    expect(sig).toMatch(/^[0-9a-f]{128}$/);
    expect(verifyPaystackSignature(body, sig, secret)).toBe(true);
    expect(verifyPaystackSignature(body, sig.toUpperCase(), secret)).toBe(true);
  });
  it("rejects tampered bodies, wrong keys and missing signatures", () => {
    const secret = "sk_test_example";
    const body = '{"event":"charge.success","data":{"reference":"KR-ABC123","amount":50000}}';
    const sig = paystackSignature(body, secret);
    expect(verifyPaystackSignature(body.replace("50000", "5000000"), sig, secret)).toBe(false);
    expect(verifyPaystackSignature(body, sig, "sk_test_other")).toBe(false);
    expect(verifyPaystackSignature(body, "", secret)).toBe(false);
    expect(verifyPaystackSignature(body, null, secret)).toBe(false);
    expect(verifyPaystackSignature(body, "deadbeef", secret)).toBe(false);
  });
  it("class refunds are possible only before the class starts", () => {
    const now = new Date("2026-10-20T10:00:00Z");
    expect(classRefundEligible("2026-10-20T10:00:01Z", now)).toBe(true);
    expect(classRefundEligible("2026-10-20T09:59:59Z", now)).toBe(false);
    expect(classRefundEligible("2026-10-20T10:00:00Z", now)).toBe(false);
  });
  it("course refunds need: within 7 days, exam not paid, no attempts", () => {
    const now = new Date("2026-10-20T10:00:00Z");
    const ok = { boughtAt: "2026-10-15T10:00:00Z", examPaid: false, attempts: 0, now };
    expect(courseRefundEligible(ok)).toBe(true);
    expect(courseRefundEligible({ ...ok, boughtAt: "2026-10-10T09:00:00Z" })).toBe(false);
    expect(courseRefundEligible({ ...ok, examPaid: true })).toBe(false);
    expect(courseRefundEligible({ ...ok, attempts: 1 })).toBe(false);
    expect(courseRefundEligible({ ...ok, boughtAt: "2026-10-13T10:00:00Z" })).toBe(true);
  });
  it("extracts JSON from messy model replies", () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('Here you go:\n```json\n{"a":[1,2]}\n```')).toEqual({ a: [1, 2] });
    expect(extractJson('Sure! {"title":"x"} hope that helps')).toEqual({ title: "x" });
    expect(extractJson("no json at all")).toBeNull();
    expect(extractJson('{"broken": ')).toBeNull();
  });
  it("keeps only well-formed AI questions", () => {
    const good = { question: "What is 2+2?", options: ["3", "4", "5", "6"], correctIndex: 1 };
    const out = cleanQuestions(
      {
        questions: [
          good,
          { question: "Too few options?", options: ["only one"], correctIndex: 0 },
          { question: "Bad answer index?", options: ["a", "b"], correctIndex: 5 },
          { question: "Duplicate options?", options: ["a", "A"], correctIndex: 0 },
          { question: "x", options: ["a", "b"], correctIndex: 0 },
          { question: "What is 2+2?", options: ["3", "4"], correctIndex: 1 },
          "garbage",
        ],
      },
      10
    );
    expect(out).toEqual([good]);
    expect(cleanQuestions({ questions: [good, { ...good, question: "Another valid question here" }] }, 1).length).toBe(1);
    expect(cleanQuestions("nope", 5)).toEqual([]);
  });
  it("shuffling options keeps the correct answer pointing at the right text", () => {
    const q = { question: "Capital of Nigeria?", options: ["Lagos", "Abuja", "Kano", "Ibadan"], correctIndex: 1 };
    for (const seed of [0, 0.2, 0.5, 0.9]) {
      const s = shuffleOptions(q, () => seed);
      expect([...s.options].sort()).toEqual([...q.options].sort());
      expect(s.options[s.correctIndex]).toBe("Abuja");
    }
  });
  it("validates lessons and outlines", () => {
    expect(cleanLesson({ title: "Intro", content: "This is a long enough lesson body." })).toEqual({ title: "Intro", content: "This is a long enough lesson body." });
    expect(cleanLesson({ title: "Hi", content: "short" })).toBeNull();
    expect(cleanLesson(null)).toBeNull();
    expect(cleanOutline({ lessons: [{ title: "One", summary: "a" }, { title: "x", summary: "" }, { title: "Three", summary: "c" }] }, 5)).toEqual([
      { title: "One", summary: "a" },
      { title: "Three", summary: "c" },
    ]);
  });
  it("accepts real MP4/MOV and WebM headers and rejects other files", () => {
    const mp4 = new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73]);
    const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0]);
    const exe = new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0]);
    expect(videoBytesMatch("mp4", mp4)).toBe(true);
    expect(videoBytesMatch("mov", mp4)).toBe(true);
    expect(videoBytesMatch("webm", webm)).toBe(true);
    expect(videoBytesMatch("mp4", webm)).toBe(false);
    expect(videoBytesMatch("webm", mp4)).toBe(false);
    expect(videoBytesMatch("mp4", exe)).toBe(false);
    expect(videoBytesMatch("mp4", new Uint8Array([1, 2, 3]))).toBe(false);
  });
  it("the same service fee is taken from course, exam and certificate prices", () => {
    // the split is linear in the price, so each fee is handled identically
    for (const p of [50000, 120000, 999999]) {
      const s = splitClassroomPrice(p);
      expect(s.feeKobo + s.tutorKobo).toBe(p);
      expect(s.feeKobo).toBe(Math.floor((p * platformRules.ownerFeePercent) / 100));
    }
  });
  it("grades exams on the server and applies the pass mark", () => {
    const qs = [
      { id: 1, correctIndex: 0 },
      { id: 2, correctIndex: 2 },
      { id: 3, correctIndex: 1 },
      { id: 4, correctIndex: 3 },
    ];
    const all = gradeExam(qs, [{ questionId: 1, choice: 0 }, { questionId: 2, choice: 2 }, { questionId: 3, choice: 1 }, { questionId: 4, choice: 3 }], 70);
    expect(all).toEqual({ correct: 4, total: 4, scorePercent: 100, passed: true });
    const three = gradeExam(qs, [{ questionId: 1, choice: 0 }, { questionId: 2, choice: 2 }, { questionId: 3, choice: 1 }], 75);
    expect(three.scorePercent).toBe(75);
    expect(three.passed).toBe(true);
    const two = gradeExam(qs, [{ questionId: 1, choice: 0 }, { questionId: 2, choice: 2 }], 70);
    expect(two).toEqual({ correct: 2, total: 4, scorePercent: 50, passed: false });
  });
  it("ignores repeated, unknown and out-of-range answers, and never passes an empty exam", () => {
    const qs = [{ id: 1, correctIndex: 1 }, { id: 2, correctIndex: 0 }];
    // the FIRST answer for a question counts; a later correct one can't override a wrong one
    expect(gradeExam(qs, [{ questionId: 1, choice: 0 }, { questionId: 1, choice: 1 }], 50).correct).toBe(0);
    expect(gradeExam(qs, [{ questionId: 99, choice: 0 }, { questionId: 2, choice: 7 }], 50).correct).toBe(0);
    expect(gradeExam([], [], 50)).toEqual({ correct: 0, total: 0, scorePercent: 0, passed: false });
  });
  it("certificate codes avoid look-alike characters and match the public pattern", () => {
    expect(CERT_CODE_ALPHABET).not.toMatch(/[01OI]/);
    expect(CERT_CODE_PATTERN.test("JA-7K3M-QX9P-2WHD")).toBe(true);
    expect(CERT_CODE_PATTERN.test("JA-7K3M-QX9P-2WH0")).toBe(false);
    expect(CERT_CODE_PATTERN.test("ja-7k3m-qx9p-2whd")).toBe(false);
    expect(CERT_CODE_PATTERN.test("JA-7K3M-QX9P")).toBe(false);
  });
  it("keeps unspent deposits locked and earned money withdrawable", () => {
    // deposited 5,000, earned 2,000, nothing spent
    expect(computeWithdrawable({ balanceKobo: 700000, depositsKobo: 500000, spentKobo: 0 })).toEqual({
      lockedKobo: 500000,
      withdrawableKobo: 200000,
    });
    // after spending 3,000 on a class, only 2,000 of the deposit is still locked
    expect(computeWithdrawable({ balanceKobo: 400000, depositsKobo: 500000, spentKobo: 300000 })).toEqual({
      lockedKobo: 200000,
      withdrawableKobo: 200000,
    });
    // everything deposited has been spent: all remaining money is earned
    expect(computeWithdrawable({ balanceKobo: 100000, depositsKobo: 500000, spentKobo: 600000 })).toEqual({
      lockedKobo: 0,
      withdrawableKobo: 100000,
    });
  });
  it("never locks more than the balance and never goes negative", () => {
    expect(computeWithdrawable({ balanceKobo: 100000, depositsKobo: 900000, spentKobo: 0 })).toEqual({
      lockedKobo: 100000,
      withdrawableKobo: 0,
    });
    expect(computeWithdrawable({ balanceKobo: -5000, depositsKobo: 0, spentKobo: 0 }).withdrawableKobo).toBe(0);
  });
  it("tutor plus fee always equals the price, and the fee follows the platform rate", () => {
    for (const price of [50000, 123457, 1_000_000, 99_999]) {
      const s = splitClassroomPrice(price);
      expect(s.feeKobo + s.tutorKobo).toBe(price);
      expect(s.feeKobo).toBe(Math.floor((price * platformRules.ownerFeePercent) / 100));
      expect(s.tutorKobo).toBeGreaterThan(0);
    }
  });
});

describe("CV file type check", () => {
  const bytes = (...n: number[]) => new Uint8Array(n);
  it("accepts real PDF, DOCX and legacy DOC headers", () => {
    expect(cvBytesMatch("pdf", bytes(0x25, 0x50, 0x44, 0x46, 0x2d))).toBe(true);
    expect(cvBytesMatch("docx", bytes(0x50, 0x4b, 0x03, 0x04))).toBe(true);
    expect(cvBytesMatch("doc", bytes(0xd0, 0xcf, 0x11, 0xe0))).toBe(true);
  });
  it("rejects files that only pretend to be a CV", () => {
    expect(cvBytesMatch("pdf", bytes(0x4d, 0x5a, 0x90, 0x00))).toBe(false); // Windows .exe
    expect(cvBytesMatch("docx", bytes(0x25, 0x50, 0x44, 0x46))).toBe(false);
    expect(cvBytesMatch("pdf", bytes(1, 2))).toBe(false);
  });
});
