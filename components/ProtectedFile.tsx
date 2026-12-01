import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileText, Play, Video } from "lucide-react";
import { Button } from "./Button";
import { Skeleton } from "./Skeleton";
import { getClassAttachment } from "../endpoints/class/attachment_access_GET.schema";
import type { LessonAttachment } from "../endpoints/class/lesson_GET.schema";
import styles from "./ProtectedFile.module.css";

const toBytes = (b64: string): Uint8Array => {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

// Draws a PDF page by page on screen. There is no "save" button, and the viewer's name is printed on every page.
const PdfPages = ({ base64, watermark }: { base64: string; watermark: string }) => {
  const box = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const host = box.current;
    if (!host) return;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
        const pdf = await pdfjs.getDocument({ data: toBytes(base64) }).promise;
        for (let n = 1; n <= pdf.numPages; n++) {
          if (cancelled) return;
          const page = await pdf.getPage(n);
          const viewport = page.getViewport({ scale: 1.6 });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.className = styles.page;
          const ctx = canvas.getContext("2d");
          if (!ctx) continue;
          await page.render({ canvas, canvasContext: ctx, viewport }).promise;
          // the watermark is part of the picture itself
          ctx.save();
          ctx.globalAlpha = 0.16;
          ctx.fillStyle = "#0b2a8a";
          ctx.font = `bold ${Math.round(viewport.width / 28)}px sans-serif`;
          ctx.textAlign = "center";
          ctx.rotate(-Math.PI / 6);
          for (let y = -viewport.height; y < viewport.height * 1.5; y += viewport.height / 4) {
            ctx.fillText(watermark, viewport.width / 2 - viewport.height / 5, y + viewport.height / 2);
          }
          ctx.restore();
          if (cancelled) return;
          host.appendChild(canvas);
          setLoading(false);
        }
        setLoading(false);
      } catch (e) {
        console.error("pdf render failed", e);
        if (!cancelled) setError("This PDF could not be displayed.");
      }
    })();
    return () => {
      cancelled = true;
      host.replaceChildren();
    };
  }, [base64, watermark]);

  return (
    <>
      {error && <p className={styles.note}>{error}</p>}
      {loading && !error && <Skeleton style={{ height: 160 }} />}
      <div ref={box} className={styles.pages} onContextMenu={(e) => e.preventDefault()} hidden={loading} />
    </>
  );
};

// A video or PDF the tutor attached to a post. Students watch / read it here; it is never offered as a download to them.
export const ProtectedFile = ({ file }: { file: LessonAttachment }) => {
  const [open, setOpen] = useState(false);
  const q = useQuery({
    queryKey: ["classes", "attachment", file.id],
    queryFn: () => getClassAttachment(file.id),
    enabled: open,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const d = q.data;
  const Icon = file.kind === "pdf" ? FileText : Video;

  const download = () => {
    if (!d) return;
    if (d.kind === "video" && d.url) {
      window.open(d.url, "_blank", "noopener");
      return;
    }
    if (d.pdfBase64) {
      const url = URL.createObjectURL(new Blob([toBytes(d.pdfBase64) as BlobPart], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = d.fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
  };

  return (
    <div className={styles.card}>
      <div className={styles.head}>
        <Icon size={18} />
        <span className={styles.name}>{file.fileName}</span>
        <Button size="sm" variant={open ? "outline" : "primary"} onClick={() => setOpen((v) => !v)}>
          {open ? "Close" : file.kind === "pdf" ? <><FileText size={14} /> Read</> : <><Play size={14} /> Watch</>}
        </Button>
        {open && d?.canDownload && (
          <Button size="sm" variant="outline" onClick={download}><Download size={14} /> Download</Button>
        )}
      </div>
      {open && q.isLoading && <Skeleton style={{ height: 160 }} />}
      {open && q.error && <p className={styles.note}>{(q.error as Error).message}</p>}
      {open && d?.kind === "video" && d.url && (
        <div className={styles.stage} onContextMenu={(e) => e.preventDefault()}>
          <video
            className={styles.video}
            src={d.url}
            controls
            playsInline
            preload="metadata"
            controlsList="nodownload noremoteplayback"
            disablePictureInPicture
          />
          <div className={styles.mark}>{d.watermark}</div>
        </div>
      )}
      {open && d?.kind === "pdf" && d.pdfBase64 && <PdfPages base64={d.pdfBase64} watermark={d.watermark} />}
      {open && d && !d.canDownload && (
        <span className={styles.note}>For students of this class only. Please don't share it: your name is printed on it.</span>
      )}
    </div>
  );
};
