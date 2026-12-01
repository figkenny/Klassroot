import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  photoKey: z.string().min(5).max(200).regex(/^news\/[0-9a-f-]{36}\.jpg$/, "Invalid picture"),
  name: z.string().trim().max(80).default(""),
});

export type InputType = z.input<typeof schema>;
export type OutputType = { id: number; url: string };

export const postNewsPictureSave = (body: InputType) => apiCall<OutputType>("POST", "admin/news_picture_save", schema.parse(body));
