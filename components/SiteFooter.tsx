import { Link } from "react-router-dom";
import { BrandMark } from "./BrandMark";
import styles from "./SiteFooter.module.css";

const company = [
  { label: "About Us", to: "/legal/about" },
  { label: "Contact Us", to: "/legal/contact" },
  { label: "Help Centre", to: "/help" },
  { label: "FAQ", to: "/help#faq" },
];

const policies = [
  { label: "Terms & Conditions", to: "/legal/terms" },
  { label: "Privacy Policy", to: "/legal/privacy" },
  { label: "Cookie Policy", to: "/legal/cookies" },
  { label: "Withdrawal Policy", to: "/legal/withdrawal" },
  { label: "Payment Policy", to: "/legal/payment" },
  { label: "Earning Rules", to: "/legal/earning-rules" },
  { label: "Referral Rules", to: "/legal/referral-rules" },
  { label: "Tutor & Classroom Terms", to: "/legal/tutor-rules" },
  { label: "Course & Certificate Terms", to: "/legal/course-terms" },
  { label: "Refund Policy", to: "/legal/refund" },
  { label: "Anti Fraud Policy", to: "/legal/anti-fraud" },
  { label: "Community Guidelines", to: "/legal/community" },
];

export const SiteFooter = () => (
  <footer className={styles.footer}>
    <div className={styles.inner}>
      <div className={styles.about}>
        <BrandMark onDark />
        <p className={styles.tagline}>Rooted in knowledge. Growing your future.</p>
        <p className={styles.small}>
          A Nigerian platform for classes, courses, certificates and earning, paid in Naira.
        </p>
      </div>
      <nav className={styles.col} aria-label="Company">
        <h3 className={styles.heading}>Company</h3>
        {company.map((l) => (
          <Link key={l.to} to={l.to} className={styles.link}>{l.label}</Link>
        ))}
      </nav>
      <nav className={styles.col} aria-label="Policies">
        <h3 className={styles.heading}>Policies</h3>
        {policies.map((l) => (
          <Link key={l.to} to={l.to} className={styles.link}>{l.label}</Link>
        ))}
      </nav>
    </div>
    <p className={styles.copy}>© {new Date().getFullYear()} Klassroot. All rights reserved.</p>
  </footer>
);