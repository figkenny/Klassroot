import { Helmet } from "react-helmet";
import { Link, useParams } from "react-router-dom";
import { BrandMark } from "../components/BrandMark";
import { Button } from "../components/Button";
import { SiteFooter } from "../components/SiteFooter";
import { legalPages } from "../helpers/legalContent";
import styles from "./legal.module.css";

export default function LegalPage() {
  const { slug = "" } = useParams();
  const page = legalPages[slug];

  return (
    <div className={styles.shell}>
      <Helmet>
        <title>{page ? `${page.title} | Klassroot` : "Page not found | Klassroot"}</title>
        {page && <meta name="description" content={page.intro} />}
      </Helmet>
      <div className={styles.page}>
        <header className={styles.nav}>
          <Link to="/" aria-label="Klassroot home"><BrandMark /></Link>
          <Button asChild variant="outline" size="sm"><Link to="/">Home</Link></Button>
        </header>

        <article className={styles.card}>
          {page ? (
            <>
              <h1 className={styles.title}>{page.title}</h1>
              <p className={styles.intro}>{page.intro}</p>
              {page.sections.map((s) => (
                <section key={s.heading} className={styles.section}>
                  <h2 className={styles.heading}>{s.heading}</h2>
                  {s.body.map((p) => (
                    <p key={p} className={styles.text}>{p}</p>
                  ))}
                </section>
              ))}
              <p className={styles.updated}>Last updated: October 2026</p>
            </>
          ) : (
            <>
              <h1 className={styles.title}>Page not found</h1>
              <p className={styles.intro}>We couldn't find that page.</p>
              <Button asChild><Link to="/help">Visit the Help Centre</Link></Button>
            </>
          )}
        </article>
      </div>
      <SiteFooter />
    </div>
  );
}