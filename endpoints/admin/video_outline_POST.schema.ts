import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { VIDEO_KINDS, VIDEO_MINUTES } from "../../helpers/videoStudioRules";

export const briefShape = {
  kind: z.enum(VIDEO_KINDS).default("educational"),
  minutes: z.number().refine((v) => (VIDEO_MINUTES as readonly number[]).includes(v), "Choose 2, 5, 10 or 30 minutes"),
  topic: z.string().trim().min(5, "Say what the video is about (at least 5 characters)").max(300),
  characters: z.string().trim().max(800).default(""),
  ideas: z.string().trim().max(1500).default(""),
  tone: z.string().trim().max(100).default("warm and clear"),
};

export const schema = z.object(briefShape);

export type InputType = z.input<typeof schema>;
export type OutputType = {
  title: string;
  look: string; // the visual style and the look of each character, repeated in every picture so they stay consistent
  sections: { title: string; summary: string; scenes: number }[];
};

export const postVideoOutline = (body: InputType) => apiCall<OutputType>("POST", "admin/video_outline", schema.parse(body));
