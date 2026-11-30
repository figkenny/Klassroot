import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { SCENES_PER_BATCH, type VideoScene } from "../../helpers/videoStudioRules";
import { briefShape } from "./video_outline_POST.schema";

export const schema = z.object({
  ...briefShape,
  title: z.string().trim().min(1).max(140),
  look: z.string().trim().max(1000).default(""),
  sections: z
    .array(z.object({ title: z.string().max(140), summary: z.string().max(500), scenes: z.number().int().min(1).max(SCENES_PER_BATCH) }))
    .min(1)
    .max(12),
  index: z.number().int().min(0).max(11), // which section to write
  recap: z.string().max(1500).default(""), // what came before, so the story flows
});

export type InputType = z.input<typeof schema>;
export type OutputType = { scenes: VideoScene[] };

export const postVideoScenes = (body: InputType) => apiCall<OutputType>("POST", "admin/video_scenes", schema.parse(body));
