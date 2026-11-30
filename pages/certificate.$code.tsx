import { Helmet } from "react-helmet";
import { useEffect } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { BrandMark } from "../components/BrandMark";
import { Button } from "../components/Button";
import { Skeleton } from "../components/Skeleton";
import { getCertificate } from "../endpoints/course/verify_GET.schema";
import styles from "./certificate.$code.module.css";

// Public page: shows (and lets anyone verify) a Klassroot certificate. Print it or save it as a PDF from the browser.
export default function CertificatePage() {
  const { code = "" } = useParams();
  const q = useQuery({ queryKey: ["certificate", code], queryFn: () => getCertificate(code), retry: false });
  const d = q.data;
  // "Download" from the tutor dashboard opens this page with ?print=1: the print dialog (Save as PDF) opens by itself
  const [params] = useSearchParams();
  const autoPrint = params.get("print") === "1";
  useEffect(() => {
    if (!autoPrint || !d || !d.valid) return;
    const t = setTimeout(() => window.print(), 600);
    return () => clearTimeout(t);
  }, [autoPrint, d]);
  const date = d && d.valid ? new Date(d.issuedAt).toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" }) : "";

  return (
    <div className={styles.shell}>
      <Helmet>
        <title>{d && d.valid ? `Certificate: ${d.studentName} | Klassroot` : "Certificate | Klassroot"}</title>
        <meta name="robots" content="noindex" />
      </Helmet>

      {!d ? (
        <Skeleton style={{ height: 320, width: "100%", maxWidth: 900 }} />
      ) : !d.valid ? (
        <div className={styles.card}>
          <BrandMark />
          <h1 className={styles.title}>Certificate not found</h1>
          <p className={styles.text}>
            We couldn't find a valid certificate for <b>{code}</b>. Check the code, or the certificate may not be unlocked yet.
          </p>
          <Button asChild><Link to="/">Go to Klassroot</Link></Button>
        </div>
      ) : (
        <>
          <div className={`${styles.toolbar} ${styles.noPrint}`}>
            <Button onClick={() => window.print()}><Printer size={16} /> Print or save as PDF</Button>
            <Button asChild variant="outline"><Link to="/">Klassroot</Link></Button>
          </div>
          <div className={styles.cert}>
            <div className={styles.brand}><BrandMark /></div>
            <p className={styles.kicker}>Certificate of completion</p>
            <h1 className={styles.title}>This certifies that</h1>
            <p className={styles.name}>{d.studentName}</p>
            <p className={styles.text}>has successfully completed the course and passed the exam for</p>
            <p className={styles.course}>{d.courseTitle}</p>
            <div className={styles.foot}>
              <span>Score<b>{d.scorePercent}%</b></span>
              <span>Date issued<b>{date}</b></span>
              <span>Certificate ID<b>{d.code}</b></span>
            </div>
            <p className={styles.verify}>Verify this certificate at www.klassroot.com/certificate/{d.code}</p>
          </div>
        </>
      )}
    </div>
  );
}