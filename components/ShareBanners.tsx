import { useEffect, useState } from "react";
import { Copy, Download, Image as ImageIcon, Link2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { SHARE_BANNERS } from "../helpers/shareBanners";
import { renderShareCard, type ShareCardKind } from "../helpers/shareCard";
import { copyText, downloadBlob, fetchImageBlob, shareBanner, shareLinkOnly, whatsappUrl } from "../helpers/shareActions";
import styles from "./ShareBanners.module.css";

type Tile = { id: string; title: string; caption: string; src: string; blob?: Blob; wide?: boolean };

const GENERATED: { kind: ShareCardKind; id: string; title: string; card: string; caption: string }[] = [
  { kind: "quiz", id: "g-quiz", title: "Quiz competitions", card: "Win cash in Quiz Arena", caption: "Compete in quiz competitions on Klassroot and win from the prize pool." },
  { kind: "class", id: "g-class", title: "Live classes", card: "Learn live with expert tutors", caption: "Learn live with tutors on Klassroot." },
  { kind: "course", id: "g-course", title: "Certified courses", card: "Learn and earn a certificate", caption: "Take certified courses on Klassroot." },
];

// Members share Klassroot pictures ("banners") together with their own invite link, or just the link.
// With `tutor`, the link is the tutor-recruiting link (invitees land on the "Teach on Klassroot" sign-up) and the
// hiring poster comes first.
// With `students`, it is the student enrolment campaign: every saved banner except the tutor hiring poster, with
// captions that invite people to learn.
export const ShareBanners = ({ code, tutor = false, students = false }: { code: string; tutor?: boolean; students?: boolean }) => {
  const link = `${window.location.origin}/register?ref=${code}${tutor ? "&tutor=1" : ""}`;
  const [made, setMade] = useState<Tile[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (tutor || students) return; // these campaigns use only the saved banners
    let urls: string[] = [];
    let live = true;
    (async () => {
      const out: Tile[] = [];
      for (const g of GENERATED) {
        try {
          const blob = await renderShareCard({ kind: g.kind, title: g.card, code });
          const src = URL.createObjectURL(blob);
          urls.push(src);
          out.push({ id: g.id, title: g.title, caption: g.caption, src, blob });
        } catch {
          // skip a card that can't be drawn
        }
      }
      if (live) setMade(out);
    })();
    return () => {
      live = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls = [];
    };
  }, [code, tutor, students]);

  const banners = tutor
    ? [...SHARE_BANNERS].sort((a, b) => Number(b.id === "hiring-tutors") - Number(a.id === "hiring-tutors"))
    : students
      ? SHARE_BANNERS.filter((b) => b.id !== "hiring-tutors")
      : SHARE_BANNERS;
  const tiles: Tile[] = [
    ...banners.map((b) => ({
      id: b.id,
      title: b.title,
      caption: tutor
        ? "Klassroot is hiring tutors. Teach what you know, get paid, and sign up with my link."
        : students
          ? "Join live classes, certified courses and quizzes on Klassroot. Enrol with my link."
          : b.caption,
      src: b.url,
      wide: b.orientation === "landscape",
    })),
    ...made,
  ];

  const blobOf = async (t: Tile) => t.blob ?? (await fetchImageBlob(t.src));
  const run = async (t: Tile, fn: (blob: Blob) => Promise<void>) => {
    setBusy(t.id);
    try {
      await fn(await blobOf(t));
    } catch (e) {
      toast.error((e as Error).message || "Something went wrong");
    } finally {
      setBusy(null);
    }
  };
  const textFor = (t: Tile) => `${t.caption} ${link}`;

  return (
    <div className={styles.wrap}>
      <p className={styles.muted}>
        {tutor
          ? "Share a banner with your tutor invite link already attached, or send just the link. Anyone who signs up through it and becomes a tutor earns you a share of what they earn."
          : students
            ? "Share a banner with your invite link already attached, or send just the link. Students who sign up through it and enrol in a paid class or course earn you a reward."
            : "Share a picture with your invite link already attached, or send just the link. Anyone who signs up through it is counted as your invite."}
      </p>
      <div className={styles.linkRow}>
        <div className={styles.link}>{link}</div>
        <Button size="sm" variant="outline" onClick={() => copyText(link, "Invite link copied")}><Copy size={14} /> Copy</Button>
      </div>
      <ul className={styles.grid}>
        {tiles.map((t) => (
          <li key={t.id} className={`${styles.tile} ${t.wide ? styles.wide : ""}`}>
            <img className={styles.img} src={t.src} alt={t.title} loading="lazy" />
            <strong className={styles.name}>{t.title}</strong>
            <div className={styles.actions}>
              <Button size="sm" disabled={busy === t.id} onClick={() => run(t, (b) => shareBanner(b, `klassroot-${t.id}`, textFor(t), t.title))}>
                <ImageIcon size={14} /> Share banner
              </Button>
              <Button size="sm" variant="outline" onClick={() => shareLinkOnly(link, t.caption, t.title)}>
                <Link2 size={14} /> Share link only
              </Button>
              <Button size="sm" variant="outline" asChild>
                <a href={whatsappUrl(textFor(t))} target="_blank" rel="noreferrer noopener"><MessageCircle size={14} /> WhatsApp</a>
              </Button>
              <Button size="sm" variant="outline" disabled={busy === t.id} onClick={() => run(t, async (b) => downloadBlob(b, `klassroot-${t.id}.${b.type.includes("jpeg") ? "jpg" : "png"}`))}>
                <Download size={14} /> Save
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
};
