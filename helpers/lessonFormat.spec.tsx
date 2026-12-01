import { countWords, parseInline, parseLessonText, prefixLines, stripLessonMarkup, wrapSelection } from "./lessonFormat";

describe("lesson formatting", () => {
  it("reads bold and underlined words", () => {
    expect(parseInline("a **big** and __clear__ idea")).toEqual([
      { text: "a " },
      { text: "big", bold: true },
      { text: " and " },
      { text: "clear", underline: true },
      { text: " idea" },
    ]);
    expect(parseInline("**__both__**")).toEqual([{ text: "both", bold: true, underline: true }]);
  });
  it("leaves lone marks alone", () => {
    expect(parseInline("2 * 3 = 6 and a__b")).toEqual([{ text: "2 * 3 = 6 and a__b" }]);
  });
  it("makes topic headings bold and underlined", () => {
    const [h] = parseLessonText("## Photosynthesis");
    expect(h).toEqual({ type: "heading", spans: [{ text: "Photosynthesis", bold: true, underline: true }] });
  });
  it("splits paragraphs on blank lines and keeps single line breaks", () => {
    const blocks = parseLessonText("First line\nsecond line\n\nNext paragraph");
    expect(blocks.length).toBe(2);
    expect(blocks[0].type).toBe("p");
    expect((blocks[0] as { lines: unknown[] }).lines.length).toBe(2);
  });
  it("builds bullet and numbered lists", () => {
    const blocks = parseLessonText("- one\n- two\n\n1. first\n2) second");
    expect(blocks.map((b) => b.type)).toEqual(["ul", "ol"]);
    expect((blocks[0] as { items: unknown[] }).items.length).toBe(2);
    expect((blocks[1] as { items: unknown[] }).items.length).toBe(2);
  });
  it("shows old plain posts as paragraphs", () => {
    const blocks = parseLessonText("Read page 12 tonight.");
    expect(blocks).toEqual([{ type: "p", lines: [[{ text: "Read page 12 tonight." }]] }]);
  });
  it("strips the marks for snippets", () => {
    expect(stripLessonMarkup("## Topic\n- a **key** term\n1. step")).toBe("Topic\na key term\nstep");
  });
  it("counts the words a reader sees", () => {
    expect(countWords("## Topic\n\nOne **two** three.\n- four\n1. five")).toBe(6);
    expect(countWords("")).toBe(0);
    expect(countWords("a - b")).toBe(2);
  });
  it("wraps a selection, or inserts a placeholder", () => {
    expect(wrapSelection("hello world", 6, 11, "**")).toEqual({ text: "hello **world**", selStart: 8, selEnd: 13 });
    expect(wrapSelection("", 0, 0, "__")).toEqual({ text: "__text__", selStart: 2, selEnd: 6 });
  });
  it("prefixes lines with headings, bullets and numbers", () => {
    expect(prefixLines("Topic", 0, 5, "heading").text).toBe("## Topic");
    expect(prefixLines("a\nb", 0, 3, "ul").text).toBe("- a\n- b");
    expect(prefixLines("a\nb", 0, 3, "ol").text).toBe("1. a\n2. b");
    expect(prefixLines("- a\n- b", 0, 7, "ol").text).toBe("1. a\n2. b");
  });
});
