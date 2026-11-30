import styles from "./BrandMark.module.css";

// The Klassroot emblem (tree growing from an open book), centred and cropped to a square tile.
export const KLASSROOT_EMBLEM = "/_cdn/static/512d8487-95d8-4cad-b2ce-d816f5363f8d.png";

// The Klassroot logo: the emblem tile plus the "Klassroot" wordmark (white on dark backgrounds).
export const BrandMark = ({ onDark = false, className }: { onDark?: boolean; className?: string }) => (
  <span className={`${styles.brand} ${onDark ? styles.onDark : ""} ${className || ""}`}>
    <span className={styles.emblem} style={{ backgroundImage: `url(${KLASSROOT_EMBLEM})` }} aria-hidden="true" />
    <span className={styles.word}>Klassroot</span>
  </span>
);
