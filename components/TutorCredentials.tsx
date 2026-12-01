import { useQuery } from "@tanstack/react-query";
import { Award, Download, ExternalLink, FileText, Share2 } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Panel } from "./Panel";
import { getCertificate } from "../endpoints/course/verify_GET.schema";
import type { OutputType as TutorStatus } from "../endpoints/tutor/status_GET.schema";
import styles from "./TutorCredentials.module.css";

const fmt = (iso: string) => new Date(iso).toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" });

// Share a public link with the native share sheet when there is one, otherwise copy it.
const share = async (title: string, path: string) => {
  const url = `${window.location.origin}${path}`;
  try {
    if (navigator.share) {
      await navigator.share({ title, url });
      return;
    }
  } catch {
    return; // the person closed the share sheet
  }
  try {
    await navigator.clipboard.writeText(url);
    toast.success("Link copied. Anyone with it can check your result.");
  } catch {
    toast.error(`Copy this link: ${url}`);
  }
};

// A tutor's results and papers, available any time: exam result and certificate (free course) and the appointment letter.
export const TutorCredentials = ({ s }: { s: TutorStatus }) => {
  const certCode = s.training?.certificateCode ?? null;
  const letter = s.appointment;
  const cert = useQuery({
    queryKey: ["certificate", certCode],
    queryFn: () => getCertificate(certCode as string),
    enabled: !!certCode,
    retry: false,
  });
  if (!certCode && !letter) return null;
  const c = cert.data && cert.data.valid ? cert.data : null;

  return (
    <Panel title="My results and certificates" icon={Award} description="Open, download or share them any time. Anyone with a link can check that they are genuine.">
      <div className={styles.wrap}>
        {certCode && (
          <div className={styles.card}>
            <div className={styles.head}>
              <strong>{c?.courseTitle ?? "Tutor training course"}</strong>
              <Badge variant="success">Passed</Badge>
            </div>
            {c ? (
              <>
                <span className={styles.score}>{c.scorePercent}%</span>
                <span className={styles.muted}>Exam result · {fmt(c.issuedAt)} · Certificate ID {c.code}</span>
              </>
            ) : (
              <span className={styles.muted}>Certificate ID {certCode}</span>
            )}
            <div className={styles.actions}>
              <Button asChild variant="outline" size="sm">
                <Link to={`/certificate/${certCode}`}><ExternalLink size={14} /> View certificate</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link to={`/certificate/${certCode}?print=1`}><Download size={14} /> Download (PDF)</Link>
              </Button>
              <Button variant="outline" size="sm" onClick={() => share("My Klassroot certificate and result", `/certificate/${certCode}`)}>
                <Share2 size={14} /> Share result
              </Button>
            </div>
          </div>
        )}
        {letter && (
          <div className={styles.card}>
            <div className={styles.head}>
              <strong>Appointment letter</strong>
              <Badge variant="success">Certified tutor</Badge>
            </div>
            <span className={styles.muted}>Issued {fmt(letter.issuedAt)} · {letter.code}</span>
            <div className={styles.actions}>
              <Button asChild variant="outline" size="sm">
                <Link to={`/appointment/${letter.code}`}><FileText size={14} /> View letter</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link to={`/appointment/${letter.code}?print=1`}><Download size={14} /> Download (PDF)</Link>
              </Button>
              <Button variant="outline" size="sm" onClick={() => share("My Klassroot appointment letter", `/appointment/${letter.code}`)}>
                <Share2 size={14} /> Share
              </Button>
            </div>
          </div>
        )}
      </div>
    </Panel>
  );
};
