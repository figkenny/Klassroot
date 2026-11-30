import { cleanDiagram } from "./aiParse";

describe("cleanDiagram", () => {
  it("keeps valid shapes and clamps numbers to the canvas", () => {
    const d = cleanDiagram({
      title: "Circle",
      items: [
        { t: "circle", cx: 200, cy: 150, r: 80 },
        { t: "line", x1: -50, y1: 10, x2: 900, y2: 10, dashed: true },
        { t: "label", x: 10, y: 20, text: "O" },
      ],
    });
    expect(d?.items.length).toBe(3);
    const line = d!.items[1] as { x1: number; x2: number };
    expect(line.x1).toBe(0);
    expect(line.x2).toBe(400);
  });

  it("drops unknown shapes, bad numbers and markup-like types", () => {
    const d = cleanDiagram({
      items: [
        { t: "script", src: "x" },
        { t: "circle", cx: "a", cy: 1, r: 5 },
        { t: "polygon", points: [[1, 1], [2, 2]] },
        { t: "label", x: 1, y: 1, text: "A" },
      ],
    });
    expect(d?.items.length).toBe(1);
  });

  it("returns null for nothing drawable", () => {
    expect(cleanDiagram({ items: [] })).toBeNull();
    expect(cleanDiagram(null)).toBeNull();
    expect(cleanDiagram({ items: "x" })).toBeNull();
  });
});
