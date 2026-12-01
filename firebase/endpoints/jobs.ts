// Jobs board endpoints.
import { schema as actSchema } from "../../endpoints/jobs/act_POST.schema";
import { schema as bidSchema } from "../../endpoints/jobs/bid_POST.schema";
import { schema as createSchema } from "../../endpoints/jobs/create_POST.schema";
import { schema as detailSchema } from "../../endpoints/jobs/detail_GET.schema";
import { schema as downloadSchema } from "../../endpoints/jobs/download_GET.schema";
import { schema as listSchema } from "../../endpoints/jobs/list_GET.schema";
import { schema as uploadSchema } from "../../endpoints/jobs/upload_POST.schema";
import type { Ctx } from "../context";
import { createJob, jobAct, jobDetail, jobDownload, jobUploadSlot, listJobs, myJobs, placeBid } from "../jobs";
import { runEndpoint } from "../runEndpoint";

export const jobsAct = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: actSchema }, (actor, input) => jobAct(ctx, actor, input));
export const jobsBid = (r: Request, ctx: Ctx) =>
  runEndpoint(r, ctx, { rule: "member", schema: bidSchema }, async (actor, input) => {
    await placeBid(ctx, actor, input);
    return { ok: true as const };
  });
export const jobsCreate = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "member", schema: createSchema }, (actor, input) => createJob(ctx, actor, input));
export const jobsDetail = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: detailSchema }, (actor, input) => jobDetail(ctx, actor, input.jobId));
export const jobsDownload = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: downloadSchema }, (actor, input) => jobDownload(ctx, actor, input.jobId));
export const jobsList = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: listSchema }, (actor, input) => listJobs(ctx, actor, input));
export const jobsMine = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, (actor) => myJobs(ctx, actor));
export const jobsUpload = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: uploadSchema }, (actor, input) => jobUploadSlot(ctx, actor, input));
