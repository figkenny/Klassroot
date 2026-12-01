import { flootAi, FlootAiOutOfCreditsError, FlootAiRateLimitError } from "@floot/ai";
import { db } from "../../helpers/db";
import { AiUnavailableError } from "../../helpers/AiUnavailableError";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./video_image_POST.schema";

// Admin only. Step 3 of the Video studio: draws the picture for ONE scene (JPEG, 16:9). The browser calls this once per scene.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const prompt =
      `${input.prompt}\n\nPicture style and characters (keep identical in every picture): ${input.look || "bright, friendly illustration"}.\n` +
      "Wide cinematic frame. No text, letters, captions, logos or watermarks anywhere in the picture.";
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const r: any = await flootAi.generateImage({
        model: input.better ? "gpt-image-2.6-flare" : "gpt-image-2.5-flare",
        prompt,
        size: "1280x720",
        quality: "low",
        output_format: "jpeg",
      });
      const b64: string | undefined = r?.data?.[0]?.b64_json;
      if (!b64) throw new HttpError(502, "The picture couldn't be drawn. Please try again.");
      const credits = Number(r.flootCredits?.consumed ?? 0);
      await db.insertInto("aiUsage").values({ userId: actor.id, kind: "video_image", creditsMilli: Math.round(credits * 1000) }).execute();
      return { dataUrl: `data:image/jpeg;base64,${b64}`, credits } satisfies OutputType;
    } catch (e) {
      if (e instanceof FlootAiOutOfCreditsError) throw new AiUnavailableError();
      if (e instanceof FlootAiRateLimitError) throw new HttpError(429, "The picture maker is busy. Please wait a minute and try again.");
      if (e instanceof HttpError) throw e;
      console.error("video image failed", e);
      throw new HttpError(502, "That picture couldn't be drawn (it may have been blocked). Try again or reword the scene.");
    }
  });
}
