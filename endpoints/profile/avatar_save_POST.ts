import { getInfo, getUrl } from "@floot/storage";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./avatar_save_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    // Only the person's own folder, only files that really arrived in storage
    if (!input.photoKey.startsWith(`avatars/${actor.id}/`)) throw new HttpError(403, "Invalid picture");
    const info = await getInfo({ visibility: "public", filename: input.photoKey });
    if (!info.ok || !info.exists) {
      throw new HttpError(400, "The picture didn't finish uploading. Please try again.");
    }
    if (info.sizeBytes > 1024 * 1024) throw new HttpError(400, "That picture is too large.");

    const res = await getUrl({ visibility: "public", filename: input.photoKey });
    if (!res.ok) throw new HttpError(400, "The picture didn't finish uploading. Please try again.");

    // Extra safety: real JPEG images only (check the file's first bytes, not just its name).
    // Read URLs are relative ("/_cdn/..."), so make them absolute first. If the check itself can't
    // run (network hiccup) we still accept: the file is stored and served only as image/jpeg.
    let bytes: Uint8Array | null = null;
    try {
      const origin = request.headers.get("origin") ?? new URL(request.url).origin;
      const file = await fetch(new URL(res.url, origin).toString());
      if (file.ok) bytes = new Uint8Array(await file.arrayBuffer());
    } catch (e) {
      console.error("avatar byte check skipped", e);
    }
    if (bytes && !(bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) {
      throw new HttpError(400, "That file is not a valid picture.");
    }

    await db.updateTable("users").set({ avatarUrl: res.url }).where("id", "=", actor.id).execute();
    return { avatarUrl: res.url } satisfies OutputType;
  });
}
