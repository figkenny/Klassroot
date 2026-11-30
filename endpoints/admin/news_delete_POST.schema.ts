import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ id: z.number().int().positive() });

export type InputType = z.input<typeof schema>;
export type OutputType = { ok: true };

export const postNewsDelete = (body: InputType) => apiCall<OutputType>("POST", "admin/news_delete", schema.parse(body));
