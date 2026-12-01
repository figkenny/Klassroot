import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({});
export type OutputType = { ok: true; feeKobo: number };

// The amount is decided on the server; nothing the browser sends can change it.
export const postTutorFeePay = () => apiCall<OutputType>("POST", "tutor/fee_pay", {});
