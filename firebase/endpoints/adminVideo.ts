import { schema as imageSchema } from "../../endpoints/admin/video_image_POST.schema";
import { schema as outlineSchema } from "../../endpoints/admin/video_outline_POST.schema";
import { schema as publishSchema } from "../../endpoints/admin/video_publish_POST.schema";
import { schema as scenesSchema } from "../../endpoints/admin/video_scenes_POST.schema";
import { schema as uploadSchema } from "../../endpoints/admin/video_upload_POST.schema";
import { publishVideo, videoImage, videoOutline, videoScenes, videoUploadSlot } from "../adminVideo";
import type { Ctx } from "../context";
import { runEndpoint } from "../runEndpoint";

export const videoOutlinePost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: outlineSchema }, (a, i) => videoOutline(ctx, a, i));
export const videoScenesPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: scenesSchema }, (a, i) => videoScenes(ctx, a, i));
export const videoImagePost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: imageSchema }, (a, i) => videoImage(ctx, a, i));
export const videoUploadPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: uploadSchema }, (_a, i) => videoUploadSlot(ctx, i.sizeBytes));
export const videoPublishPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: publishSchema }, (a, i) => publishVideo(ctx, a, i));
