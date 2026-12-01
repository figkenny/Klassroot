import { formatNaira } from "./formatNaira";

export interface GiftCardImageInput {
  amountKobo: number;
  code: string;
  recipientName?: string | null;
  message?: string | null;
}

const W = 1000;
const H = 600;

const roundRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

const wrapLines = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number) => {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1].replace(/[\s.,;:!?-]+$/, "")}…`;
    return kept;
  }
  return lines;
};

const setSpacing = (ctx: CanvasRenderingContext2D, px: number) => {
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${px}px`;
};

// Draws the Klassroot gift card as a PNG (1000 x 600) so it can be saved or sent as a picture.
export const renderGiftCardImage = (input: GiftCardImageInput): Promise<Blob> =>
  new Promise((resolve, reject) => {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return reject(new Error("Your browser can't create the card image."));
    const font = "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

    // Card body
    ctx.save();
    roundRect(ctx, 0, 0, W, H, 52);
    ctx.clip();
    const base = ctx.createLinearGradient(0, 0, W, H);
    base.addColorStop(0, "#0b2a8a");
    base.addColorStop(0.48, "#1d5bf0");
    base.addColorStop(1, "#5a3df0");
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, W, H);

    const gold = ctx.createRadialGradient(880, 40, 0, 880, 40, 420);
    gold.addColorStop(0, "rgba(255,201,40,0.6)");
    gold.addColorStop(1, "rgba(255,201,40,0)");
    ctx.fillStyle = gold;
    ctx.fillRect(0, 0, W, H);

    const green = ctx.createRadialGradient(40, H, 0, 40, H, 440);
    green.addColorStop(0, "rgba(18,161,80,0.55)");
    green.addColorStop(1, "rgba(18,161,80,0)");
    ctx.fillStyle = green;
    ctx.fillRect(0, 0, W, H);

    // Dots
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    for (let x = 18; x < W; x += 30) {
      for (let y = 18; y < H * 0.7; y += 30) {
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Rings
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.beginPath();
    ctx.arc(900, -10, 230, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,201,40,0.4)";
    ctx.beginPath();
    ctx.arc(900, -10, 150, 0, Math.PI * 2);
    ctx.stroke();

    // Logo badge
    const badge = ctx.createLinearGradient(52, 48, 140, 136);
    badge.addColorStop(0, "#ffe27a");
    badge.addColorStop(0.55, "#ffc928");
    badge.addColorStop(1, "#f0a500");
    ctx.fillStyle = badge;
    roundRect(ctx, 52, 48, 84, 84, 24);
    ctx.fill();
    ctx.fillStyle = "#3b2a00";
    ctx.font = `800 54px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("K", 94, 92);

    // Brand
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 46px ${font}`;
    ctx.fillText("Klassroot", 156, 90);
    ctx.fillStyle = "#ffd75e";
    ctx.font = `700 21px ${font}`;
    setSpacing(ctx, 5);
    ctx.fillText("GIFT CARD", 158, 122);
    setSpacing(ctx, 0);

    // Chip
    ctx.font = `800 20px ${font}`;
    setSpacing(ctx, 3);
    const chipText = "A GIFT FOR YOU";
    const chipW = ctx.measureText(chipText).width + 56;
    const chipX = W - 52 - chipW;
    const chip = ctx.createLinearGradient(chipX, 56, chipX + chipW, 108);
    chip.addColorStop(0, "#ffe27a");
    chip.addColorStop(0.6, "#ffc928");
    chip.addColorStop(1, "#f0a500");
    ctx.fillStyle = chip;
    roundRect(ctx, chipX, 58, chipW, 52, 26);
    ctx.fill();
    ctx.fillStyle = "#3b2a00";
    ctx.textBaseline = "middle";
    ctx.fillText(chipText, chipX + 28, 85);
    ctx.textBaseline = "alphabetic";
    setSpacing(ctx, 0);

    // Amount
    ctx.fillStyle = "rgba(255,255,255,0.78)";
    ctx.font = `700 21px ${font}`;
    setSpacing(ctx, 5);
    ctx.fillText("WORTH", 56, 210);
    setSpacing(ctx, 0);
    const amt = ctx.createLinearGradient(0, 215, 0, 330);
    amt.addColorStop(0, "#fff6c9");
    amt.addColorStop(0.55, "#ffd23f");
    amt.addColorStop(1, "#ffb300");
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 5;
    ctx.fillStyle = amt;
    ctx.font = `900 124px ${font}`;
    ctx.fillText(formatNaira(input.amountKobo), 52, 322);
    ctx.restore();

    // Recipient and message
    ctx.fillStyle = "#ffffff";
    let y = 372;
    if (input.recipientName) {
      ctx.font = `700 30px ${font}`;
      ctx.fillText(`For ${input.recipientName}`, 56, y);
      y += 40;
    }
    if (input.message) {
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.font = `italic 400 27px ${font}`;
      const lines = wrapLines(ctx, `“${input.message}”`, W - 112, input.recipientName ? 1 : 2);
      for (const l of lines) {
        ctx.fillText(l, 56, y);
        y += 36;
      }
    }

    // Code box
    ctx.fillStyle = "rgba(255,255,255,0.15)";
    roundRect(ctx, 52, 478, W - 104, 80, 24);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(255,255,255,0.32)";
    ctx.stroke();
    ctx.fillStyle = "#ffd75e";
    ctx.font = `700 20px ${font}`;
    setSpacing(ctx, 4);
    ctx.fillText("CODE", 84, 526);
    setSpacing(ctx, 0);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 40px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
    setSpacing(ctx, 3);
    ctx.textAlign = "right";
    ctx.fillText(input.code, W - 84, 531);
    setSpacing(ctx, 0);
    ctx.restore();

    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't create the card image."))), "image/png");
  });

// Opens the phone's share sheet with the card picture when possible, otherwise downloads it.
export const shareOrDownloadGiftCard = async (input: GiftCardImageInput, text: string): Promise<"shared" | "downloaded" | "cancelled"> => {
  const blob = await renderGiftCardImage(input);
  const file = new File([blob], `klassroot-gift-card-${input.code}.png`, { type: "image/png" });
  if (typeof navigator.canShare === "function" && typeof navigator.share === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
      // fall through to a normal download
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return "downloaded";
};
