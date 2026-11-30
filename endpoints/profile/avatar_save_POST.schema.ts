import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  photoKey: z.string().regex(/^avatars\/\d+\/[0-9a-f-]+\.jpg$/),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { avatarUrl: string };

export const postAvatarSave = (body: InputType) =>
  apiCall<OutputType>("POST", "profile/avatar_save", schema.parse(body));