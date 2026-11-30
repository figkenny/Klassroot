import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

const price = z.number().int().min(10_000, "At least ₦100").max(10_000_000, "At most ₦100,000");
export const schema = z.object({ oneMonthKobo: price, threeMonthsKobo: price, twelveMonthsKobo: price });

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postAdminPqPrices = (body: InputType) => apiCall<OutputType>("POST", "admin/pq_prices", schema.parse(body));
