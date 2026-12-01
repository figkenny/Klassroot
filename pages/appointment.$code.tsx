import { Helmet } from "react-helmet";
import { useEffect } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { BrandMark } from "../components/BrandMark";
import { Button } from "../components/Button";
import { Skeleton } from "../components/Skeleton";
import { getAppointment } from "../endpoints/tutor/appointment_GET.schema";
import styles from "./appointment.$code.module.css";

const fmt = (iso: string) => new Date(iso).toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" });

// Public page: a tutor's appointment letter. Anyone can check it by its code. Print it or save it as a PDF from the browser.
export default function AppointmentPage() {
  const { code = "" } = useParams();
  const q = useQuery({ queryKey: ["appointment", code], queryFn: () => getAppointment(code), retry: false });
  const d = q.data;
  // "Download" from the tutor dashboard opens this page with ?print=1: the print dialog (Save as PDF) opens by itself
  const [params] = useSearchParams();
  const autoPrint = params.get("print") === "1";
  useEffect(() => {
    if (!autoPrint || !d || !d.valid) return;
    const t = setTimeout(() => window.print(), 600);
    return () => clearTimeout(t);
  }, [autoPrint, d]);

  return (
    <div className={styles.shell}>
      <Helmet>
        <title>{d && d.valid ? `Appointment letter: ${d.tutorName} | Klassroot` : "Appointment letter | Klassroot"}</title>
        <meta name="robots" content="noindex" />
      </Helmet>

      {!d ? (
        <Skeleton style={{ height: 420, width: "100%", maxWidth: 780 }} />
      ) : !d.valid ? (
        <div className={styles.card}>
          <BrandMark />
          <h1 className={styles.heading}>Appointment letter not found</h1>
          <p className={styles.text}>We couldn't find a valid appointment letter for <b>{code}</b>. Check the code and try again.</p>
          <Button asChild><Link to="/">Go to Klassroot</Link></Button>
        </div>
      ) : (
        <>
          <div className={`${styles.toolbar} ${styles.noPrint}`}>
            <Button onClick={() => window.print()}><Printer size={16} /> Print or save as PDF</Button>
            <Button asChild variant="outline"><Link to="/">Klassroot</Link></Button>
          </div>
          <article className={styles.letter}>
            <header className={styles.head}>
              <BrandMark />
              <div className={styles.meta}>
                <span>Ref: <b>{d.code}</b></span>
                <span>Date: <b>{fmt(d.issuedAt)}</b></span>
              </div>
            </header>

            <h1 className={styles.title}>Letter of appointment</h1>
            <p className={styles.p}>Dear <b>{d.tutorName}</b>,</p>
            <p className={styles.p}>
              Congratulations. Following the review of your application and your successful completion of the Klassroot
              <b> Introduction to Desktop Publishing</b> course{d.certificateCode ? ` (certificate ${d.certificateCode})` : ""}, Klassroot is pleased to
              appoint you as a <b>Klassroot tutor</b> in the following subject areas: <b>{d.subjects}</b>.
            </p>
            <p className={styles.p}>
              As a Klassroot tutor you may, once your teaching certification is activated, open paid classes and publish courses on the platform,
              subject to Klassroot's Terms and the Community Guidelines. You agree to teach accurately and honestly, to treat learners with respect, to
              use only material you have the right to use, and to keep all payments on the platform.
            </p>

            {d.certified ? (
              <div className={styles.status}>
                <strong>Klassroot teaching certification: ACTIVE</strong>
                <span>Activated on {fmt(d.certifiedAt ?? d.issuedAt)}. This tutor may open paid classes and publish courses.</span>
              </div>
            ) : (
              <div className={`${styles.status} ${styles.pending}`}>
                <strong>Klassroot teaching certification: NOT YET ACTIVE</strong>
                <span>It is activated when the one-time platform fee is paid. Until then the tutor cannot open paid classes or create courses.</span>
              </div>
            )}

            <footer className={styles.foot}>
              <div>
                <b>Klassroot</b>
                <span>Rooted in knowledge. Growing your future.</span>
              </div>
              <span>Verify this letter at www.klassroot.com/appointment/{d.code}</span>
            </footer>
            <p className={styles.small}>
              This is a Klassroot platform appointment and teaching certification. It is not a government licence or a teaching registration.
            </p>
          </article>
        </>
      )}
    </div>
  );
}
