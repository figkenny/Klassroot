import { schema as adminSchema } from "../../endpoints/admin/sponsor_POST.schema";
import { schema as logoSchema } from "../../endpoints/sponsor/logo_upload_POST.schema";
import { schema as requestSchema } from "../../endpoints/sponsor/request_POST.schema";
import type { Ctx } from "../context";
import { runEndpoint } from "../runEndpoint";
import { adminSponsorships, mySponsorships, sponsorDecide, sponsorLogoSlot, sponsorRequest } from "../sponsor";

export const logoUploadPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: logoSchema }, (a, i) => sponsorLogoSlot(ctx, a, i.sizeBytes));
export const minePost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, (a) => mySponsorships(ctx, a));
export const requestPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: requestSchema }, (a, i) => sponsorRequest(ctx, a, i));
export const adminSponsorsGet = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin" }, () => adminSponsorships(ctx));
export const adminSponsorPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: adminSchema }, (a, i) => sponsorDecide(ctx, a, i));
