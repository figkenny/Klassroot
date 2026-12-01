import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { ChatMessage } from "../../helpers/chatTypes";

export const schema = z.object({
  toUserId: z.number().int().positive(),
  body: z.string().trim().max(2000, "Message is too long").default(""),
  // Set after a photo was uploaded with chat/photo_upload
  photoKey: z.string().regex(/^chat\/\d+\/[0-9a-f-]+\.jpg$/).optional(),
  // A video uploaded with chat/video_upload, plus a sheet of preview frames (uploaded like a photo) that is checked for adult content
  videoKey: z.string().regex(/^chat\/\d+\/[0-9a-f-]+\.(mp4|webm|mov)$/).optional(),
  scanKey: z.string().regex(/^chat\/\d+\/[0-9a-f-]+\.jpg$/).optional(),
  // The message this one replies to
  replyToId: z.number().int().positive().optional(),
}).refine((v) => v.body.length > 0 || !!v.photoKey || !!v.videoKey, { message: "Type a message or add a photo or video" })
  .refine((v) => !v.videoKey || !!v.scanKey, { message: "The video's preview is missing. Try again." });

export type InputType = z.input<typeof schema>;
export type OutputType = { message: ChatMessage };

export const postChatSend = (body: InputType) =>
  apiCall<OutputType>("POST", "chat/send", schema.parse(body));
