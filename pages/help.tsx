import { Helmet } from "react-helmet";
import { Link } from "react-router-dom";
import { BrandMark } from "../components/BrandMark";
import { Button } from "../components/Button";
import { SiteFooter } from "../components/SiteFooter";
import { faqs, helpTopics } from "../helpers/faqContent";
import styles from "./legal.module.css";

export default function HelpPage() {
  return (
    <div className={styles.shell}>
      <Helmet>
        <title>Help Centre | Klassroot</title>
        <meta name="description" content="Answers about earning, posting tasks, payments, withdrawals and staying safe on Klassroot." />
      </Helmet>
      <div className={styles.page}>
        <header className={styles.nav}>
          <Link to="/" aria-label="Klassroot home"><BrandMark /></Link>
          <Button asChild variant="outline" size="sm"><Link to="/">Home</Link></Button>
        </header>

        <article className={styles.card}>
          <h1 className={styles.title}>Help Centre</h1>
          <p className={styles.intro}>Find quick answers, or contact support from the Chat tab after you log in.</p>
          <div className={styles.topics}>
            {helpTopics.map((t) => (
              <a key={t.id} href={`#${t.id}`} className={styles.topicLink}>{t.title}</a>
            ))}
          </div>

          {helpTopics.map((t) => (
            <section key={t.id} id={t.id} className={styles.section}>
              <h2 className={styles.heading}>{t.title}</h2>
              {t.body.map((p) => (
                <p key={p} className={styles.text}>{p}</p>
              ))}
            </section>
          ))}

          <section id="faq" className={styles.section}>
            <h2 className={styles.heading}>Frequently asked questions</h2>
            <div className={styles.faqList}>
              {faqs.map((f) => (
                <details key={f.q} className={styles.faq}>
                  <summary>{f.q}</summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </section>
        </article>
      </div>
      <SiteFooter />
    </div>
  );
}