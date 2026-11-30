import { Helmet } from "react-helmet";
import { Link, Navigate } from "react-router-dom";
import {
  Award,
  BadgeCheck,
  Banknote,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  Gift,
  Lock,
  MessagesSquare,
  ShieldCheck,
  Smartphone,
  Trophy,
  UserPlus,
  Users,
  Video,
  Wallet,
} from "lucide-react";
import { BrandMark } from "../components/BrandMark";
import { Button } from "../components/Button";
import { SiteFooter } from "../components/SiteFooter";
import { faqs } from "../helpers/faqContent";
import { platformRules } from "../helpers/platformRules";
import { useAuth } from "../helpers/useAuth";
import styles from "./_index.module.css";

const OG_IMAGE = "https://www.klassroot.com/_cdn/static/57c02375-a552-4afd-9b02-e14cabdc1131-IMG_20261029_210308_157.jpg";

const steps = [
  { icon: UserPlus, title: "Create an account", text: "Sign up free in a minute." },
  { icon: Wallet, title: "Add funds", text: "Pay securely with card, bank transfer or USSD." },
  { icon: GraduationCap, title: "Join a class or course", text: "Learn from approved tutors." },
  { icon: Video, title: "Learn your way", text: "Live classes, lesson videos and class discussions." },
  { icon: BadgeCheck, title: "Pass the exam", text: "Timed exams, marked automatically." },
  { icon: Award, title: "Get certified", text: "A certificate anyone can verify online." },
  { icon: Banknote, title: "Earn and withdraw", text: "Teach or win quiz prizes, then cash out." },
];

const popular = [
  { icon: GraduationCap, name: "Live classes", text: "Join a tutor's class, get the live link and chat with classmates on the class board. Tutors can also share lesson videos and PDFs that only paying students can view." },
  { icon: BookOpen, name: "Courses", text: "Lessons and videos you can finish at your own pace, with a short quiz after each lesson." },
  { icon: Award, name: "Exams and certificates", text: "Take a timed exam, marked automatically. Pass and get a certificate with a unique ID that anyone can verify online." },
  { icon: ClipboardCheck, name: "Past Questions", text: "Practise WAEC, NECO, JAMB and Post-UTME questions by subject and year, or take a full timed CBT mock exam with the reason for every answer." },
  { icon: Trophy, name: "Quiz Arena", text: "Compete in timed quiz rounds against other members for real prizes." },
  { icon: Briefcase, name: "Jobs", text: "Post a job such as typing, data entry or document work with the price you can afford, or take one. Payment is held safely until the work is approved." },
  { icon: Wallet, name: "Wallet", text: "Add money by card, bank transfer or USSD, pay for anything on Klassroot, send money to another member and withdraw what you earn to your bank." },
  { icon: Gift, name: "Gift vouchers", text: "Buy a voucher worth ₦500 to ₦100,000 and give the code to a friend. It is valid for 12 months." },
  { icon: MessagesSquare, name: "Chat and class boards", text: "Message any member and share photos. Every class has its own discussion board with the tutor." },
  { icon: Users, name: "Invite friends", text: "Share your invite link. Invite students for rewards, or recruit tutors and earn a share of what they earn." },
  { icon: Smartphone, name: "The Android app", text: "Install Klassroot on your phone and get it from the home screen like any other app." },
  { icon: UserPlus, name: "Teach", text: "Sign up as a member, click Teach on your dashboard and apply in a few minutes. Once approved you can open paid classes and publish courses." },
];

const earn = [
  { icon: GraduationCap, title: "Teach", text: "Open paid classes and publish courses. Students pay from their balance and you are credited automatically." },
  { icon: Briefcase, title: "Take jobs", text: "Do typing, data entry and document jobs for other members. Once the poster approves your work, the money goes to your balance." },
  { icon: Trophy, title: "Win quiz prizes", text: "Enter Quiz Arena rounds and win prizes in naira." },
  { icon: Users, title: "Invite and recruit", text: "Earn a reward when a friend you invite makes their first paid enrollment or deposit, and a share of what the tutors you recruit earn." },
];

// the figures shown here are the same ones the app uses
const fees = [
  ["Creating an account", "Free"],
  ["Adding money", "From ₦500, by card, bank transfer or USSD"],
  ["Service fee on classes, courses, exams and certificates", `${platformRules.ownerFeePercent}%, taken from the tutor's price. Tutors keep the rest.`],
  ["Sending money to a member", "Free and instant, ₦100 to ₦100,000 each time"],
  ["Gift vouchers", "5% gifting fee added to the price; your friend gets the full value"],
  ["Withdrawing", "From ₦1,000 of earnings, 8% fee, paid every Friday"],
  ["Becoming a tutor", "Free course and exam, then a one-time ₦5,000 platform fee"],
];

const why = [
  { icon: ShieldCheck, title: "Approved tutors", text: "Every tutor is checked by our team before they can teach." },
  { icon: Award, title: "Verifiable certificates", text: "Each certificate has a unique ID that anyone can check." },
  { icon: Lock, title: "Fair refunds", text: "Ask for a refund on a class before it starts, or on a course within 7 days." },
  { icon: MessagesSquare, title: "Learn together", text: "Class discussion boards and chat with photo sharing." },
];

const learnerPerks = [
  "Join classes while seats are free",
  "Learn at your own pace with courses",
  "Take exams and earn certificates",
  "Withdraw what you earn from ₦1,000",
];

const tutorPerks = [
  "Apply in minutes, get approved once",
  "Open paid classrooms and publish courses",
  "Reschedule classes and manage your students",
  "Get paid into your balance and withdraw",
];

export default function IndexPage() {
  const { authState } = useAuth();
  if (authState.type === "authenticated") return <Navigate to="/dashboard" replace />;

  return (
    <div className={styles.shell}>
      <Helmet>
        <title>Klassroot | Rooted in knowledge. Growing your future.</title>
        <meta
          name="description"
          content="Klassroot: join live classes and courses, pass exams and get verifiable certificates, compete in quizzes, and earn in Naira."
        />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Klassroot" />
        <meta property="og:title" content="Klassroot | Rooted in knowledge. Growing your future." />
        <meta
          property="og:description"
          content="Live classes, courses, exams and certificates, and quiz prizes. Paid in Naira."
        />
        <meta property="og:image" content={OG_IMAGE} />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="application-name" content="Klassroot" />
      </Helmet>

      <div className={styles.page}>
        <header className={styles.nav}>
          <BrandMark />
          <nav className={styles.navLinks} aria-label="Sections">
            <a href="#how">How it works</a>
            <a href="#features">Features</a>
            <a href="#earn">Earn</a>
            <a href="#fees">Costs</a>
            <a href="#faq">FAQ</a>
            <Link to="/app">Get the app</Link>
          </nav>
          <div className={styles.navActions}>
            <Button asChild variant="ghost"><Link to="/login">Log in</Link></Button>
            <Button asChild><Link to="/register">Sign up</Link></Button>
          </div>
        </header>

        <main>
          <section className={styles.hero}>
            <div className={styles.heroCopy}>
              <p className={styles.eyebrow}>Rooted in knowledge. Growing your future.</p>
              <h1 className={styles.title}>
                KLASS<span className={styles.gold}>ROOT</span>
              </h1>
              <p className={styles.lead}>
                Join live classes and courses, pass exams and get verifiable certificates, compete in the Quiz Arena and earn in Naira.
              </p>
              <div className={styles.cta}>
                <Button asChild size="lg"><Link to="/register">START LEARNING</Link></Button>
                <Button asChild size="lg" variant="outline"><Link to="/register">BECOME A TUTOR</Link></Button>
              </div>
              <ul className={styles.trust}>
                <li><CheckCircle2 size={16} /> Free to join</li>
                <li><CheckCircle2 size={16} /> Paid in Naira</li>
                <li><CheckCircle2 size={16} /> Withdraw from ₦1,000</li>
              </ul>
            </div>

            <div className={styles.showcase} aria-hidden="true">
              <div className={styles.card}>
                <div className={styles.cardHead}>
                  <span className={styles.cardTag}>Sample class</span>
                  <span className={styles.price}>₦2,000</span>
                </div>
                <strong className={styles.cardTitle}>Digital Marketing Basics</strong>
                <div className={styles.progress}><span /></div>
                <span className={styles.cardMeta}>14 of 20 seats taken</span>
                <div className={styles.paid}>
                  <CheckCircle2 size={18} /> Exam passed. Certificate issued
                </div>
              </div>
            </div>
          </section>

          <section id="how" className={styles.section}>
            <h2 className={styles.h2}>How Klassroot works</h2>
            <ol className={styles.steps}>
              {steps.map((s, i) => (
                <li key={s.title} className={styles.step}>
                  <span className={styles.stepNum}>{i + 1}</span>
                  <s.icon size={22} className={styles.stepIcon} />
                  <strong>{s.title}</strong>
                  <span className={styles.stepText}>{s.text}</span>
                </li>
              ))}
            </ol>
          </section>

          <section id="features" className={styles.section}>
            <h2 className={styles.h2}>Everything on Klassroot</h2>
            <div className={styles.grid}>
              {popular.map((p) => (
                <div key={p.name} className={styles.tile}>
                  <p.icon size={24} className={styles.tileIcon} />
                  <strong>{p.name}</strong>
                  <span>{p.text}</span>
                </div>
              ))}
            </div>
          </section>

          <section id="earn" className={styles.section}>
            <h2 className={styles.h2}>Four ways to earn in naira</h2>
            <div className={styles.grid}>
              {earn.map((e) => (
                <div key={e.title} className={styles.tile}>
                  <e.icon size={24} className={styles.tileIcon} />
                  <strong>{e.title}</strong>
                  <span>{e.text}</span>
                </div>
              ))}
            </div>
          </section>

          <section id="fees" className={styles.section}>
            <h2 className={styles.h2}>What it costs, in plain numbers</h2>
            <dl className={styles.fees}>
              {fees.map(([k, v]) => (
                <div key={k} className={styles.feeRow}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <p className={styles.note}>
              The full rules are in the <Link to="/legal/payment">Payment Policy</Link>, <Link to="/legal/withdrawal">Withdrawal Policy</Link> and <Link to="/legal/refund">Refund Policy</Link>.
            </p>
          </section>

          <section className={styles.section}>
            <h2 className={styles.h2}>Why choose Klassroot</h2>
            <div className={styles.grid}>
              {why.map((w) => (
                <div key={w.title} className={styles.tile}>
                  <w.icon size={24} className={styles.tileIcon} />
                  <strong>{w.title}</strong>
                  <span>{w.text}</span>
                </div>
              ))}
            </div>
          </section>

          <section className={styles.split}>
            <div className={styles.panelBlue}>
              <h2 className={styles.h3}>For learners</h2>
              <ul className={styles.list}>
                {learnerPerks.map((p) => (
                  <li key={p}><CheckCircle2 size={18} /> {p}</li>
                ))}
              </ul>
              <Button asChild variant="secondary"><Link to="/register">Start learning</Link></Button>
            </div>
            <div className={styles.panelGold}>
              <h2 className={styles.h3}>For tutors</h2>
              <ul className={styles.list}>
                {tutorPerks.map((p) => (
                  <li key={p}><CheckCircle2 size={18} /> {p}</li>
                ))}
              </ul>
              <Button asChild><Link to="/register">Become a tutor</Link></Button>
            </div>
          </section>

          <section className={styles.section}>
            <h2 className={styles.h2}>Secure payments</h2>
            <div className={styles.secure}>
              <ShieldCheck size={32} className={styles.secureIcon} />
              <p>
                Add funds with a secure online payment and pay for classes, courses, exams and certificates from your balance.
                Balances are calculated on our servers and cannot be changed from your phone. Payments are confirmed by our
                payment provider, and withdrawals are reviewed before they are paid to your bank account. We never ask for
                your card details.
              </p>
            </div>
          </section>

          <section className={styles.appBand}>
            <Smartphone size={34} />
            <div>
              <h2 className={styles.h3}>Take Klassroot with you</h2>
              <p>Install the Android app and open your classes, wallet and messages from your home screen.</p>
            </div>
            <Button asChild variant="secondary"><Link to="/app">Get the app</Link></Button>
          </section>

          <section id="faq" className={styles.section}>
            <h2 className={styles.h2}>Frequently asked questions</h2>
            <div className={styles.faqList}>
              {faqs.map((f) => (
                <details key={f.q} className={styles.faq}>
                  <summary>{f.q}</summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
            <p className={styles.note}>
              Need more help? Visit the <Link to="/help">Help Centre</Link>.
            </p>
          </section>

          <section className={styles.final}>
            <h2 className={styles.finalTitle}>Ready to join Klassroot?</h2>
            <p>Create your free account and start today.</p>
            <div className={styles.cta}>
              <Button asChild size="lg"><Link to="/register">START LEARNING</Link></Button>
              <Button asChild size="lg" variant="outline" className={styles.finalOutline}>
                <Link to="/register">BECOME A TUTOR</Link>
              </Button>
            </div>
          </section>
        </main>
      </div>

      <SiteFooter />
    </div>
  );
}
