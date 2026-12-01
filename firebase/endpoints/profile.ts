import { schema as profilePublicSchema } from "../../endpoints/profile/public_GET.schema";
import { schema as profileUpdateSchema } from "../../endpoints/profile/update_POST.schema";
import { schema as avatarUploadSchema } from "../../endpoints/profile/avatar_upload_POST.schema";
import { schema as avatarSaveEpSchema } from "../../endpoints/profile/avatar_save_POST.schema";
import { avatarRemove, avatarSave, avatarUploadSlot, myProfile, publicProfile, updateProfile } from "../profile";
import type { Ctx } from "../context";
import { runEndpoint } from "../runEndpoint";

export const profileMe = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, (a) => myProfile(ctx, a));
export const profilePublic = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: profilePublicSchema }, (a, i) => publicProfile(ctx, a, i.userId));
export const profileUpdate = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: profileUpdateSchema }, (a, i) => updateProfile(ctx, a, i));
export const avatarUpload = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: avatarUploadSchema }, (a, i) => avatarUploadSlot(ctx, a, i.sizeBytes));
export const avatarSaveEp = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: avatarSaveEpSchema }, (a, i) => avatarSave(ctx, a, i.photoKey));
export const avatarRemoveEp = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, (a) => avatarRemove(ctx, a));
