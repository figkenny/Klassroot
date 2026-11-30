import { cleanEmail, maskedName, validTransferAmount } from "./transferRules";

describe("member transfers", () => {
  it("limits the amount", () => {
    expect(validTransferAmount(10_000)).toBe(true);
    expect(validTransferAmount(9_999)).toBe(false);
    expect(validTransferAmount(10_000_000)).toBe(true);
    expect(validTransferAmount(10_000_001)).toBe(false);
    expect(validTransferAmount(1000.5)).toBe(false);
  });
  it("masks names so the sender can check but not harvest", () => {
    expect(maskedName("Adaobi Okafor")).toBe("Adaobi O.");
    expect(maskedName("Chinedu")).toBe("Chinedu");
    expect(maskedName("Mary Jane Watson")).toBe("Mary W.");
    expect(maskedName("   ")).toBe("A Klassroot member");
  });
  it("compares emails in lower case", () => {
    expect(cleanEmail("  Ada@Mail.COM ")).toBe("ada@mail.com");
  });
});
