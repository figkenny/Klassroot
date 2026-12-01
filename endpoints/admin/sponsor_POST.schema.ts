import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { MAX_SPONSOR_FUND_NAIRA, MIN_SPONSOR_FUND_NAIRA } from "../../helpers/quizRules";

const id = z.number().int().positive();
export const schema = z.discriminatedUnion("action", [
  // publish a member's funded request as a live sponsored quiz (the name and topic can be tidied first)
  z.object({
    action: z.literal("approve"),
    sponsorshipId: id,
    sponsorName: z.string().trim().min(2).max(80).optional(),
    title: z.string().trim().min(3).max(120).optional(),
  }),
  // turn a request down: the sponsor's money goes straight back to their wallet
  z.object({ action: z.literal("reject"), sponsorshipId: id, note: z.string().trim().max(300).default("") }),
  // the admin sets up a sponsored quiz for a member (their wallet pays the fund)
  z.object({
    action: z.literal("create"),
    sponsorEmail: z.string().trim().email(),
    sponsorName: z.string().trim().min(2).max(80),
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().max(500).default(""),
    amountNaira: z.number().int().min(MIN_SPONSOR_FUND_NAIRA).max(MAX_SPONSOR_FUND_NAIRA),
    logoKey: z.string().max(200).optional(), // a picture the admin uploaded with sponsor/logo_upload
  }),
]);
export type InputType = z.input<typeof schema>;
export type OutputType = { ok: true; message: string };
export const postAdminSponsor = (body: InputType) => apiCall<OutputType>("POST", "admin/sponsor", schema.parse(body));
