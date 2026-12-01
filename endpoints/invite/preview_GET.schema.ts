import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ kind: z.enum(["class", "course", "quiz"]), id: z.coerce.number().int().positive(), ref: z.string().max(20).optional() });
export type InputType = z.input<typeof schema>;
export type OutputType = {
  kind: "class" | "course" | "quiz";
  id: number;
  title: string;
  priceKobo: number;
  by: string; // tutor, course creator or organiser
  open: boolean;
  inviterName: string | null;
  percent: number;
};
export const getInvitePreview = (p: { kind: string; id: number; ref?: string }) =>
  apiCall<OutputType>("GET", `invite/preview?kind=${p.kind}&id=${p.id}${p.ref ? `&ref=${encodeURIComponent(p.ref)}` : ""}`);