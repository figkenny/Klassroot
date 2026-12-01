import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./Dialog";
import styles from "./AvatarEditor.module.css";

const VIEW = 260; // on-screen crop square, in px
const OUT = 512; // saved picture size, in px

// Lets someone drag and zoom a photo inside a square, then returns a 512x512 JPEG.
export const AvatarEditor = ({
  file,
  onCancel,
  onSave,
  saving,
}: {
  file: File | null;
  onCancel: () => void;
  onSave: (blob: Blob) => void;
  saving: boolean;
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<ImageBitmap | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    setImg(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      toast.error("Please choose a JPG, PNG or WEBP picture.");
      onCancel();
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      toast.error("That picture is too large. Choose one under 15 MB.");
      onCancel();
      return;
    }
    let cancelled = false;
    createImageBitmap(file)
      .then((b) => !cancelled && setImg(b))
      .catch(() => {
        toast.error("We couldn't open that picture.");
        onCancel();
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  const geometry = (size: number) => {
    if (!img) return null;
    const k = size / VIEW;
    const scale = (size / Math.min(img.width, img.height)) * zoom;
    const w = img.width * scale;
    const h = img.height * scale;
    const maxX = Math.max(0, (w - size) / 2);
    const maxY = Math.max(0, (h - size) / 2);
    const ox = Math.max(-maxX, Math.min(maxX, offset.x * k));
    const oy = Math.max(-maxY, Math.min(maxY, offset.y * k));
    return { w, h, x: size / 2 - w / 2 + ox, y: size / 2 - h / 2 + oy };
  };

  useEffect(() => {
    const c = canvasRef.current;
    const g = geometry(VIEW);
    if (!c || !img || !g) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, VIEW, VIEW);
    ctx.drawImage(img, g.x, g.y, g.w, g.h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img, zoom, offset]);

  const save = () => {
    const g = geometry(OUT);
    if (!img || !g) return;
    const out = document.createElement("canvas");
    out.width = OUT;
    out.height = OUT;
    const ctx = out.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, OUT, OUT);
    ctx.drawImage(img, g.x, g.y, g.w, g.h);
    out.toBlob(
      (b) => (b ? onSave(b) : toast.error("Could not process the picture.")),
      "image/jpeg",
      0.85
    );
  };

  return (
    <Dialog open={!!file} onOpenChange={(o) => !o && !saving && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adjust your picture</DialogTitle>
        </DialogHeader>
        <div className={styles.body}>
          <canvas
            ref={canvasRef}
            width={VIEW}
            height={VIEW}
            className={styles.canvas}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              setOffset({
                x: drag.current.ox + (e.clientX - drag.current.x),
                y: drag.current.oy + (e.clientY - drag.current.y),
              });
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
          />
          <p className={styles.hint}>Drag to move, use the slider to zoom.</p>
          <input
            className={styles.slider}
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            aria-label="Zoom"
          />
          <div className={styles.actions}>
            <Button variant="outline" onClick={onCancel} disabled={saving}>Cancel</Button>
            <Button onClick={save} disabled={!img || saving}>{saving ? "Saving…" : "Save picture"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};