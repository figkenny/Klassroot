import { toCsv } from "./csvExport";

describe("csv export", () => {
  it("quotes commas, quotes and new lines", () => {
    expect(toCsv(["a", "b"], [["x, y", 'say "hi"']])).toBe('a,b\r\n"x, y","say ""hi"""');
  });
  it("defuses spreadsheet formulas but keeps plain numbers", () => {
    expect(toCsv(["n"], [["=SUM(A1)"], ["+234"], ["-5000.00"], ["0123456789"]])).toBe("n\r\n'=SUM(A1)\r\n'+234\r\n-5000.00\r\n0123456789");
  });
});
