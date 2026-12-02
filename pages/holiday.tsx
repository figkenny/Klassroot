import { useState } from "react";
import { Helmet } from "react-helmet";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CalendarDays, Clock, MapPin, Monitor, Users } from "lucide-react";
import { BrandMark } from "../components/BrandMark";
import { Button } from "../components/Button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../components/Dialog";
import { Input } from "../components/Input";
import { Skeleton } from "../components/Skeleton";
import { SiteFooter } from "../components/SiteFooter";
import { HolidayShare } from "../components/HolidayShare";
import { Textarea } from "../components/Textarea";
import { getHolidayPrograms, type HolidayProgram } from "../endpoints/holiday/programs_GET.schema";
import { postHolidayRegister } from "../endpoints/holiday/register_POST.schema";
import { formatNaira } from "../helpers/formatNaira";
import styles from "./holiday.module.css";

const fmtDay = (d: Date) => new Date(d).toLocaleDateString("en-NG", { timeZone: "UTC", day: "numeric", month: "short" });

// Public page parents use to sign a child up for a holiday class and pay with Paystack. No Klassroot account needed.
// Only the Klassroot admin posts the classes and sets the prices.
export default function HolidayPage() {
  const { data, isFetching, error } = useQuery({ queryKey: ["holiday", "programs"], queryFn: getHolidayPrograms });
  const [picked, setPicked] = useState<HolidayProgram | null>(null);

  return (
    <div className={styles.shell}>
      <Helmet>
        <title>Holiday Tech Classes for Kids | Klassroot</title>
        <meta
          name="description"
          content="Computer, coding and design classes for children this December holiday. Small groups, friendly tutors, certificates. Register and pay online."
        />
      </Helmet>

      <header className={styles.nav}>
        <Link to="/" aria-label="Klassroot home"><BrandMark /></Link>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <HolidayShare />
        </div>
      </header>

      <section className={styles.hero}>
        <div className={styles.heroText}>
          <span className={styles.season}>December holiday · live online · ages 7 to 17</span>
          <h1 className={styles.title}>Give your child a skill this holiday, not just screen time.</h1>
          <p className={styles.lede}>
            Live online classes in small groups, from anywhere in Nigeria: computers, coding, design and more, taught by certified Klassroot tutors. Your child finishes with something they made to show for it.
          </p>
          <Button asChild size="lg"><a href="#programmes">Choose a class</a></Button>
          <div>
            <p className={styles.muted} style={{ marginBottom: 8 }}>Know a parent who needs this? Share this page:</p>
            <HolidayShare size="default" />
          </div>
        </div>
        <div className={styles.art}>
          <img src="/_cdn/static/holiday-banner.svg" alt="Children learning on computers at a Klassroot holiday class" width={800} height={460} />
          <ol className={styles.steps} aria-label="How it works">
          <li><span><b>Pick a class</b> that fits your child's age.</span></li>
          <li><span><b>Pay securely</b> online with your card, bank transfer or USSD (Paystack).</span></li>
          <li><span><b>Enter the class channel</b> on Klassroot, where your child joins every live lesson.</span></li>
          </ol>
        </div>
      </section>

      <section id="programmes" className={styles.section}>
        <h2 className={styles.h2}>Holiday classes</h2>
        {error && !data ? (
          <p className={styles.muted}>{(error as Error).message}</p>
        ) : !data && isFetching ? (
          <div className={styles.grid}>
            {[0, 1, 2].map((i) => <Skeleton key={i} style={{ height: 320, borderRadius: 22 }} />)}
          </div>
        ) : data && data.programs.length === 0 ? (
          <p className={styles.muted}>No holiday classes are open right now. Check back soon.</p>
        ) : (
          <div className={styles.grid}>
            {data?.programs.map((p) => (
              <article key={p.id} className={styles.card}>
                <div className={styles.cardTop}>
                  <span className={styles.age}>Ages {p.ageMin}–{p.ageMax}</span>
                  <span className={p.mode === "online" ? styles.online : styles.inPerson}>
                    {p.mode === "online" ? "Online" : "In person"}
                  </span>
                </div>
                <h3 className={styles.cardTitle}>{p.title}</h3>
                <p className={styles.desc}>{p.description}</p>
                <ul className={styles.facts}>
                  <li><CalendarDays size={16} aria-hidden="true" /> {fmtDay(p.startDate)} to {fmtDay(p.endDate)}</li>
                  <li><Clock size={16} aria-hidden="true" /> {p.schedule}</li>
                  <li>
                    {p.mode === "online" ? <Monitor size={16} aria-hidden="true" /> : <MapPin size={16} aria-hidden="true" />} {p.venue}
                  </li>
                  <li className={p.seatsLeft <= 5 ? styles.few : undefined}>
                    <Users size={16} aria-hidden="true" /> {p.seatsLeft === 0 ? "Full" : `${p.seatsLeft} of ${p.seats} places left`}
                  </li>
                </ul>
                <div className={styles.cardFoot}>
                  <span className={styles.price}>{formatNaira(p.priceKobo)}</span>
                  <Button disabled={p.seatsLeft === 0 || !data.paymentsOn} onClick={() => setPicked(p)}>
                    {p.seatsLeft === 0 ? "Full" : "Register"}
                  </Button>
                </div>
                <HolidayShare title={p.title} />
              </article>
            ))}
          </div>
        )}
        {data && !data.paymentsOn && (
          <p className={styles.muted}>Online payment is being set up. Please check back shortly.</p>
        )}
      </section>

      <section className={styles.section}>
        <h2 className={styles.h2}>Questions parents ask</h2>
        <div className={styles.faqs}>
          <details className={styles.faq}>
            <summary>What does my child need?</summary>
            <p>A device with internet and a quiet place to join from. Some classes need a laptop or desktop computer, others work on a tablet or phone. Each class's description says what it needs.</p>
          </details>
          <details className={styles.faq}>
            <summary>How do the online classes work?</summary>
            <p>Classes are taught live by a tutor in small groups, on Google Meet or Zoom. After you pay, you create a free Klassroot account (or log in) and your child is added to the class channel. The channel has the timetable, lesson notes, homework and quizzes, a class discussion, and the Join live class button for each lesson.</p>
          </details>
          <details className={styles.faq}>
            <summary>What if my child has never used a computer?</summary>
            <p>That's fine. Computer & Typing Skills starts from the very beginning, and tutors move at each child's pace.</p>
          </details>
          <details className={styles.faq}>
            <summary>How do I know my payment went through?</summary>
            <p>You'll see a confirmation page straight after paying and receive an email receipt. Keep it as proof of registration.</p>
          </details>
          <details className={styles.faq}>
            <summary>Can I register more than one child?</summary>
            <p>Yes. Register each child separately so every child has their own place. You can use the same Klassroot account for all of them.</p>
          </details>
        </div>
      </section>

      <SiteFooter />

      <RegisterDialog program={picked} onClose={() => setPicked(null)} />
    </div>
  );
}

function RegisterDialog({ program, onClose }: { program: HolidayProgram | null; onClose: () => void }) {
  const [form, setForm] = useState({ parentName: "", parentPhone: "", parentEmail: "", childName: "", childAge: "", notes: "" });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  const register = useMutation({
    mutationFn: postHolidayRegister,
    onSuccess: (r) => {
      window.location.href = r.link; // Paystack's secure payment page
    },
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!program) return;
    register.mutate({
      programId: program.id,
      parentName: form.parentName,
      parentPhone: form.parentPhone,
      parentEmail: form.parentEmail,
      childName: form.childName,
      childAge: Number(form.childAge),
      notes: form.notes || undefined,
    });
  };

  return (
    <Dialog open={!!program} onOpenChange={(o) => !o && !register.isPending && onClose()}>
      <DialogContent className={styles.dialog}>
        {program && (
          <form onSubmit={submit} className={styles.form}>
            <DialogHeader className={styles.dialogHead}>
              <DialogTitle>Register for {program.title}</DialogTitle>
              <DialogDescription>
                {formatNaira(program.priceKobo)} · ages {program.ageMin}–{program.ageMax} · {fmtDay(program.startDate)} to {fmtDay(program.endDate)}
              </DialogDescription>
            </DialogHeader>

            <fieldset className={styles.fieldset}>
              <legend className={styles.legend}>Your child</legend>
              <div className={styles.row}>
                <label className={styles.field}>
                  <span>Child's full name</span>
                  <Input required value={form.childName} onChange={set("childName")} autoComplete="off" />
                </label>
                <label className={`${styles.field} ${styles.small}`}>
                  <span>Age</span>
                  <Input required type="number" inputMode="numeric" min={3} max={19} value={form.childAge} onChange={set("childAge")} />
                </label>
              </div>
            </fieldset>

            <fieldset className={styles.fieldset}>
              <legend className={styles.legend}>You (parent or guardian)</legend>
              <label className={styles.field}>
                <span>Your name</span>
                <Input required value={form.parentName} onChange={set("parentName")} autoComplete="name" />
              </label>
              <label className={styles.field}>
                <span>Phone (WhatsApp)</span>
                <Input required type="tel" inputMode="tel" placeholder="0803 123 4567" value={form.parentPhone} onChange={set("parentPhone")} autoComplete="tel" />
              </label>
              <label className={styles.field}>
                <span>Email (your receipt goes here)</span>
                <Input required type="email" value={form.parentEmail} onChange={set("parentEmail")} autoComplete="email" />
              </label>
              <label className={styles.field}>
                <span>Anything we should know? (optional)</span>
                <Textarea rows={2} placeholder="Allergies, pick-up person, experience…" value={form.notes} onChange={set("notes")} />
              </label>
            </fieldset>

            {register.error && <p className={styles.error} role="alert">{(register.error as Error).message}</p>}
            <Button type="submit" size="lg" disabled={register.isPending}>
              {register.isPending ? "Opening secure payment…" : `Pay ${formatNaira(program.priceKobo)} with Paystack`}
            </Button>
            <p className={styles.fine}>You'll pay on Paystack's secure page. Your child's place is confirmed once payment goes through.</p>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
