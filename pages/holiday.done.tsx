import { useEffect, useRef, useState } from "react";
import { Helmet } from "react-helmet";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock, MessageCircle, MonitorPlay, XCircle } from "lucide-react";
import { Button } from "../components/Button";
import { Spinner } from "../components/Spinner";
import { useAuth } from "../helpers/useAuth";
import { postHolidayVerify, type OutputType } from "../endpoints/holiday/verify_POST.schema";
import { postHolidayClaim, type OutputType as Claimed } from "../endpoints/holiday/claim_POST.schema";
import styles from "./holiday.done.module.css";

const fmtDay = (d: Date) => new Date(d).toLocaleDateString("en-NG", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
type Paid = Extract<OutputType, { status: "paid" }>;

// Where Paystack sends parents back to (?reference=HOL-…), and the "Open class channel" link in their emails.
// The place is only shown as confirmed after OUR server has checked the payment with Paystack. Then the parent
// signs in (or creates an account) and the child's place is turned into a seat in the Klassroot class channel.
export default function HolidayDonePage() {
  const [params] = useSearchParams();
  const reference = (params.get("reference") ?? params.get("trxref") ?? "").trim();
  const [phase, setPhase] = useState<"checking" | "paid" | "pending" | "unknown">(reference ? "checking" : "unknown");
  const [info, setInfo] = useState<Paid | null>(null);

  useEffect(() => {
    if (!reference) return;
    let stopped = false;
    const run = async (attempt: number) => {
      try {
        const r = await postHolidayVerify({ reference });
        if (stopped) return;
        if (r.status === "paid") {
          setInfo(r);
          setPhase("paid");
          return;
        }
        if (r.status === "unknown") {
          setPhase("unknown");
          return;
        }
      } catch {
        // retry below
      }
      if (attempt >= 6) {
        if (!stopped) setPhase("pending");
        return;
      }
      setTimeout(() => !stopped && run(attempt + 1), 3000);
    };
    run(1);
    return () => {
      stopped = true;
    };
  }, [reference]);

  const realEmail = info && !info.parentEmail.endsWith("@cash.local") ? info.parentEmail : "";

  return (
    <div className={styles.wrap}>
      <Helmet>
        <title>Holiday class registration | Klassroot</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <div className={styles.card}>
        {phase === "checking" && (
          <>
            <div className={`${styles.icon} ${styles.wait}`}><Spinner /></div>
            <h1 className={styles.title}>Confirming your payment</h1>
            <p className={styles.text}>Please wait a moment and keep this page open.</p>
          </>
        )}
        {phase === "paid" && info && (
          <>
            <div className={`${styles.icon} ${styles.ok}`}><CheckCircle2 size={34} /></div>
            <h1 className={styles.title}>{info.childName}'s place is confirmed</h1>
            {realEmail && <p className={styles.text}>We've emailed your receipt to {realEmail}.</p>}
            <dl className={styles.details}>
              <dt>Class</dt><dd>{info.title}</dd>
              <dt>Dates</dt><dd>{fmtDay(info.startDate)} to {fmtDay(info.endDate)}</dd>
              <dt>Times</dt><dd>{info.schedule}</dd>
              <dt>Where</dt><dd>{info.mode === "online" ? "Live online, in the Klassroot class channel" : info.venue}</dd>
              <dt>Reference</dt><dd className={styles.ref}>{reference}</dd>
            </dl>
            <ChannelStep reference={reference} childName={info.childName} email={realEmail} />
            {info.whatsappLink && (
              <Button asChild variant="outline" className={styles.full}>
                <a href={info.whatsappLink} target="_blank" rel="noopener noreferrer">
                  <MessageCircle size={18} aria-hidden="true" /> Parents' WhatsApp group
                </a>
              </Button>
            )}
          </>
        )}
        {phase === "pending" && (
          <>
            <div className={`${styles.icon} ${styles.wait}`}><Clock size={34} /></div>
            <h1 className={styles.title}>Still processing</h1>
            <p className={styles.text}>
              We haven't received confirmation from the bank yet. If you were charged, your place will be confirmed
              automatically and you'll get an email within a few minutes. Please don't pay again.
            </p>
          </>
        )}
        {phase === "unknown" && (
          <>
            <div className={`${styles.icon} ${styles.bad}`}><XCircle size={34} /></div>
            <h1 className={styles.title}>We couldn't find this payment</h1>
            <p className={styles.text}>If you were charged, keep your bank receipt and contact us. Otherwise you can register again.</p>
          </>
        )}
        <Button asChild variant="ghost"><Link to="/holiday">Back to holiday classes</Link></Button>
      </div>
    </div>
  );
}

// Signed in: join the class channel automatically. Signed out: sign up or log in, then come straight back here.
function ChannelStep({ reference, childName, email }: { reference: string; childName: string; email: string }) {
  const { authState } = useAuth();
  const [claim, setClaim] = useState<{ state: "idle" | "working" | "done" | "error"; data?: Claimed; error?: string }>({ state: "idle" });
  const started = useRef(false);
  const here = `/holiday/done?reference=${encodeURIComponent(reference)}`;

  useEffect(() => {
    if (authState.type !== "authenticated" || started.current) return;
    started.current = true;
    setClaim({ state: "working" });
    postHolidayClaim({ reference })
      .then((data) => setClaim({ state: "done", data }))
      .catch((e: Error) => setClaim({ state: "error", error: e.message }));
  }, [authState.type, reference]);

  return (
    <section className={styles.channel} aria-live="polite">
      <div className={styles.channelHead}>
        <MonitorPlay size={20} aria-hidden="true" />
        <strong>The class channel</strong>
      </div>
      <p className={styles.channelText}>
        Lessons happen live on Klassroot. The channel has the timetable, lesson notes, homework, quizzes, the class chat and the
        Join live class button.
      </p>

      {authState.type === "loading" || claim.state === "working" ? (
        <p className={styles.channelText}><Spinner size="sm" /> Adding {childName} to the class channel…</p>
      ) : authState.type === "unauthenticated" ? (
        <>
          <Button asChild size="lg" className={styles.full}>
            <Link to={`/register?next=${encodeURIComponent(here)}${email ? `&email=${encodeURIComponent(email)}` : ""}`}>
              Create a free account to enter
            </Link>
          </Button>
          <Button asChild variant="outline" className={styles.full}>
            <Link to={`/login?next=${encodeURIComponent(here)}`}>I already have a Klassroot account</Link>
          </Button>
        </>
      ) : claim.state === "done" && claim.data ? (
        <Button asChild size="lg" className={styles.full}>
          <Link to={`/dashboard?tab=classes&class=${claim.data.classroomId}`}>Open the class channel</Link>
        </Button>
      ) : claim.state === "error" ? (
        <p className={styles.error}>{claim.error}</p>
      ) : null}
    </section>
  );
}
