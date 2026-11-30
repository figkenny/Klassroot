import { checkSignupAnswer, newSignupCheck } from "./signupCheck";

describe("signup check", () => {
  it("accepts the right answer", () => {
    const c = newSignupCheck();
    const [a, b] = c.question.split(" + ").map(Number);
    expect(checkSignupAnswer(c.token, String(a + b))).toBe("ok");
  });
  it("rejects a wrong answer, a missing answer and a tampered token", () => {
    const c = newSignupCheck();
    const [a, b] = c.question.split(" + ").map(Number);
    expect(checkSignupAnswer(c.token, String(a + b + 1))).toBe("wrong");
    expect(checkSignupAnswer(c.token, "")).toBe("missing");
    expect(checkSignupAnswer(undefined, "5")).toBe("missing");
    const parts = c.token.split(".");
    // change the first number (never equal to the real one) while keeping the old signature
    const forged = `${Number(parts[0]) + 100}.${parts[1]}.${parts[2]}.${parts[3]}`;
    expect(checkSignupAnswer(forged, String(Number(parts[0]) + 100 + Number(parts[1])))).toBe("wrong");
  });
  it("rejects an expired question", () => {
    const c = newSignupCheck(Date.now() - 11 * 60 * 1000);
    const [a, b] = c.question.split(" + ").map(Number);
    expect(checkSignupAnswer(c.token, String(a + b))).toBe("expired");
  });
});
