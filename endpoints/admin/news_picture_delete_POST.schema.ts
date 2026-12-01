import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ id: z.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true; removedFromPosts: number; purged?: boolean };

export const postNewsPictureDelete = (body: InputType) => apiCall<OutputType>("POST", "admin/news_picture_delete", schema.parse(body));
