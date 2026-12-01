import { Fragment } from "react";
import { parseLessonText, type Span } from "../helpers/lessonFormat";
import styles from "./LessonText.module.css";

const Spans = ({ spans }: { spans: Span[] }) => (
  <>
    {spans.map((s, i) => {
      let node: React.ReactNode = s.text;
      if (s.bold) node = <strong>{node}</strong>;
      if (s.underline) node = <u>{node}</u>;
      return <Fragment key={i}>{node}</Fragment>;
    })}
  </>
);

// Shows lesson text with its formatting: bold and underlined topic headings, paragraphs, lists, bold and underlined words.
// Built from React elements only (never raw HTML), so nothing a tutor types can run as code.
export const LessonText = ({ text, className }: { text: string; className?: string }) => {
  const blocks = parseLessonText(text);
  return (
    <div className={`${styles.root} ${className ?? ""}`}>
      {blocks.map((b, i) => {
        if (b.type === "heading") {
          return (
            <h3 key={i} className={styles.heading}>
              <Spans spans={b.spans} />
            </h3>
          );
        }
        if (b.type === "p") {
          return (
            <p key={i} className={styles.para}>
              {b.lines.map((l, j) => (
                <Fragment key={j}>
                  {j > 0 && <br />}
                  <Spans spans={l} />
                </Fragment>
              ))}
            </p>
          );
        }
        const Tag = b.type === "ul" ? "ul" : "ol";
        return (
          <Tag key={i} className={styles.list}>
            {b.items.map((it, j) => (
              <li key={j}>
                <Spans spans={it} />
              </li>
            ))}
          </Tag>
        );
      })}
    </div>
  );
};
