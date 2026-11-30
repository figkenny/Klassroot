import { schema as createClass, firstClassProblem } from "../endpoints/class/create_POST.schema";
import "./friendlyFormErrors";

const ok = { title: "Algebra for SS2", description: "Everything students need to pass algebra.", subject: "Mathematics", priceKobo: 100000 };

describe("plain-words form errors", () => {
  it("says which field is wrong and by how much", () => {
    expect(firstClassProblem({ ...ok, title: "Hi" })).toContain("Class title: write at least 5 characters");
    expect(firstClassProblem({ ...ok, description: "too short" })).toContain("at least 20 characters");
    expect(firstClassProblem({ ...ok, priceKobo: 100 })).toContain("lowest price");
    expect(firstClassProblem({ ...ok, priceKobo: Number.NaN })).toContain("Price");
    expect(firstClassProblem({ ...ok, joinLink: "http://x.com" })).toContain("https://");
    expect(firstClassProblem({ ...ok, startsAt: "2030-01-01T10:00:00Z", durationMinutes: 5 })).toContain("at least 15 minutes");
  });
  it("accepts a good form", () => {
    expect(firstClassProblem(ok)).toBeNull();
  });
  it("a thrown form error reads as sentences, not technical text", () => {
    try {
      createClass.parse({ ...ok, title: "Hi" });
      throw new Error("should have failed");
    } catch (e) {
      const m = (e as Error).message;
      expect(m).toContain("Class title");
      expect(m).not.toContain("too_small");
      expect(m).not.toContain("code");
    }
  });
});
