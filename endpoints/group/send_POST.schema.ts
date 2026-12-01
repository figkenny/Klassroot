import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { GroupMessage } from "../../helpers/groupTypes";

export const schema = z.object({
  groupId: z.number().int().positive(),
  body: z.string().trim().max(2000, "Message is too long").default(""),
  photoKey: z.string().regex(/^chat\/\d+\/[0-9a-f-]+\.jpg$/).optional(),
  videoKey: z.string().regex(/^chat\/\d+\/[0-9a-f-]+\.(mp4|webm|mov)$/).optional(),
  // preview frames of the video, checked for adult content
  scanKey: z.string().regex(/^chat\/\d+\/[0-9a-f-]+\.jpg$/).optional(),
  replyToId: z.number().int().positive().optional(),
}).refine((v) => v.body.length > 0 || !!v.photoKey || !!v.videoKey, { message: "Type a message or add a photo or video" })
  .refine((v) => !v.videoKey || !!v.scanKey, { message: "The video's preview is missing. Try again." });
export type InputType = z.input<typeof schema>;
export type OutputType = { message: GroupMessage };

export const postGroupSend = (body: InputType) => apiCall<OutputType>("POST", "group/send", schema.parse(body));
