import type { Diagram } from "../helpers/aiParse";
import { DIAGRAM_COLORS, DIAGRAM_H, DIAGRAM_W } from "../helpers/aiParse";
import styles from "./AiAssistant.module.css";

const rad = (d: number) => (d * Math.PI) / 180;

// Draws a validated diagram (see cleanDiagram) as SVG. Only known shapes are ever drawn; labels are text nodes.
export const AiDiagram = ({ diagram }: { diagram: Diagram }) => (
  <figure className={styles.figure}>
    <svg viewBox={`0 0 ${DIAGRAM_W} ${DIAGRAM_H}`} className={styles.svg} role="img" aria-label={diagram.title || "Diagram"}>
      <defs>
        <marker id="aiArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="currentColor" />
        </marker>
      </defs>
      <g stroke="currentColor" strokeWidth={1.6} fill="none" strokeLinecap="round" strokeLinejoin="round">
        {diagram.items.map((it, i) => {
          // a colour (children's drawings) paints the outline, and the inside too when the shape is filled
          const hex = it.color ? DIAGRAM_COLORS[it.color] : undefined;
          const stroke = hex ?? undefined;
          const solid = (filled: boolean) => (filled ? (hex ?? "currentColor") : "none");
          const solidOpacity = (filled: boolean) => (filled ? (hex ? 1 : 0.12) : undefined);
          switch (it.t) {
            case "line":
              return <line key={i} stroke={stroke} x1={it.x1} y1={it.y1} x2={it.x2} y2={it.y2} strokeDasharray={it.dashed ? "5 4" : undefined} markerEnd={it.arrow ? "url(#aiArrow)" : undefined} />;
            case "circle":
              return <circle key={i} stroke={stroke} cx={it.cx} cy={it.cy} r={it.r} fill={solid(it.fill)} fillOpacity={solidOpacity(it.fill)} />;
            case "ellipse":
              return <ellipse key={i} stroke={stroke} cx={it.cx} cy={it.cy} rx={it.rx} ry={it.ry} fill={solid(it.fill)} fillOpacity={solidOpacity(it.fill)} />;
            case "rect":
              return <rect key={i} stroke={stroke} x={it.x} y={it.y} width={it.w} height={it.h} rx={4} fill={solid(it.fill)} fillOpacity={solidOpacity(it.fill)} />;
            case "arc": {
              // y is down on screen, so negate the angle to make 0 = right and counter-clockwise positive
              const a0 = -rad(it.from), a1 = -rad(it.to);
              const x0 = it.cx + it.r * Math.cos(a0), y0 = it.cy + it.r * Math.sin(a0);
              const x1 = it.cx + it.r * Math.cos(a1), y1 = it.cy + it.r * Math.sin(a1);
              const sweep = it.to >= it.from ? 0 : 1;
              const large = Math.abs(it.to - it.from) > 180 ? 1 : 0;
              return <path key={i} stroke={stroke} d={`M${x0},${y0} A${it.r},${it.r} 0 ${large} ${sweep} ${x1},${y1}`} />;
            }
            case "polygon":
              return <polygon key={i} stroke={stroke} points={it.points.map((p) => p.join(",")).join(" ")} fill={solid(it.fill)} fillOpacity={solidOpacity(it.fill)} />;
            case "path":
              return <polyline key={i} stroke={stroke} points={it.points.map((p) => p.join(",")).join(" ")} />;
            case "point":
              return <circle key={i} cx={it.x} cy={it.y} r={3} fill={hex ?? "currentColor"} stroke="none" />;
            default:
              return null;
          }
        })}
      </g>
      {diagram.items.map((it, i) =>
        it.t === "label" ? (
          <text key={`l${i}`} x={it.x} y={it.y} fontSize={13} fontWeight={700} fill="currentColor" textAnchor="middle" dominantBaseline="middle" stroke="var(--surface)" strokeWidth={3} paintOrder="stroke">
            {it.text}
          </text>
        ) : null
      )}
    </svg>
    {diagram.title && <figcaption className={styles.muted}>{diagram.title}</figcaption>}
  </figure>
);
