import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ attachmentId: z.coerce.number().int().positive() });

export type InputType = z.infer<typeof schema>;

export type OutputType = {
  kind: "video" | "pdf";
  fileName: string;
  // video: a link that stops working after about 10 minutes
  url?: string;
  // pdf: the file itself, drawn page by page on screen (never offered as a download to students)
  pdfBase64?: string;
  // text faintly drawn across the video / every page so a leaked copy can be traced
  watermark: string;
  // only the class tutor and admins can save a copy
  canDownload: boolean;
};

export const getClassAttachment = (attachmentId: number) => apiCall<OutputType>("GET", `class/attachment_access?attachmentId=${attachmentId}`);
