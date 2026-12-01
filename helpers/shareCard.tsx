// Browser side: draws a branded 1080x1080 share card (PNG) for a quiz, class, course or Klassroot itself.
// Only text and shapes are drawn (no outside pictures), so the canvas can always be exported.
export type ShareCardKind = "quiz" | "class" | "course" | "app";

const KIND: Record<ShareCardKind, { chip: string; line: string }> = {
  quiz: { chip: "QUIZ COMPETITION", line: "Test your knowledge and win from the prize pool." },
  class: { chip: "LIVE CLASS", line: "Learn live with a tutor and your classmates." },
  course: { chip: "CERTIFIED COURSE", line: "Learn at your pace and earn a certificate anyone can verify." },
  app: { chip: "KLASSROOT", line: "Live classes, certified courses and quiz competitions." },
};

export type ShareCardInput = {
  kind: ShareCardKind;
  title: string;
  detail?: string; // e.g. "Sponsored by X" or a price
  code?: string; // the member's referral code
};

const FONT = "'Bricolage Grotesque', 'DM Sans', system-ui, sans-serif";

const wrap = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] => {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width <= maxWidth || !cur) cur = next;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
};

const roundRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

export async function renderShareCard(input: ShareCardInput): Promise<Blob> {
  try {
    await Promise.all([document.fonts.load(`800 60px 'Bricolage Grotesque'`), document.fonts.load(`700 30px 'Bricolage Grotesque'`)]);
  } catch {
    // fall back to the system font
  }
  const S = 1080;
  const canvas = document.createElement("canvas");
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser can't make pictures");

  const bg = ctx.createLinearGradient(0, 0, S, S);
  bg.addColorStop(0, "#1d5bf0");
  bg.addColorStop(1, "#0a2a8a");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  const glow = (x: number, y: number, r: number, color: string, a: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color.replace("A", String(a)));
    g.addColorStop(1, color.replace("A", "0"));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  };
  glow(940, 120, 520, "rgba(255,201,40,A)", 0.4);
  glow(80, 1000, 560, "rgba(18,161,80,A)", 0.45);

  const pad = 80;
  const k = KIND[input.kind];

  // wordmark
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 54px ${FONT}`;
  ctx.fillText("Klassroot", pad, 140);
  ctx.fillStyle = "#ffc928";
  ctx.font = `600 24px ${FONT}`;
  ctx.fillText("Rooted in knowledge. Growing your future.", pad, 178);

  // chip
  ctx.font = `800 30px ${FONT}`;
  const chipW = ctx.measureText(k.chip).width + 56;
  ctx.fillStyle = "#ffc928";
  roundRect(ctx, pad, 250, chipW, 64, 32);
  ctx.fill();
  ctx.fillStyle = "#0a2a8a";
  ctx.fillText(k.chip, pad + 28, 293);

  // title, shrinking until it fits in 4 lines
  const title = (input.title || "Klassroot").trim();
  let size = 92;
  let lines: string[] = [];
  for (; size >= 48; size -= 4) {
    ctx.font = `800 ${size}px ${FONT}`;
    lines = wrap(ctx, title, S - pad * 2);
    if (lines.length <= 4) break;
  }
  lines = lines.slice(0, 4);
  ctx.fillStyle = "#ffffff";
  let y = 410;
  for (const l of lines) {
    ctx.fillText(l, pad, y);
    y += size * 1.08;
  }

  // detail + selling line
  ctx.font = `700 38px ${FONT}`;
  ctx.fillStyle = "#ffc928";
  if (input.detail) {
    ctx.fillText(input.detail.slice(0, 44), pad, y + 24);
    y += 56;
  }
  ctx.font = `500 34px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  for (const l of wrap(ctx, k.line, S - pad * 2).slice(0, 2)) {
    ctx.fillText(l, pad, y + 36);
    y += 46;
  }

  // call to action
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, pad, 856, S - pad * 2, 140, 70);
  ctx.fill();
  ctx.fillStyle = "#0a2a8a";
  ctx.font = `800 44px ${FONT}`;
  ctx.fillText("Join me on Klassroot", pad + 48, 922);
  ctx.fillStyle = "#12a150";
  ctx.font = `700 34px ${FONT}`;
  ctx.fillText(input.code ? `klassroot.com  ·  Code ${input.code}` : "klassroot.com", pad + 48, 970);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't make the picture"))), "image/png"));
}
