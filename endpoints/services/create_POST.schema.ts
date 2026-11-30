import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { MAX_SERVICE_HOURS, MAX_SERVICE_KOBO, MIN_SERVICE_KOBO, SERVICE_CATEGORIES } from "../../helpers/serviceRules";

export const schema = z.object({
  title: z.string().trim().min(5, "Give the service a clear title (at least 5 letters)").max(100, "The title is too long"),
  description: z.string().trim().min(30, "Describe what you will do (at least 30 characters)").max(3000, "The description is too long"),
  category: z.enum(SERVICE_CATEGORIES),
  priceKobo: z.number().int().min(MIN_SERVICE_KOBO, "The minimum price is ₦500").max(MAX_SERVICE_KOBO, "The maximum price is ₦500,000"),
  deliveryHours: z.number().int().min(1, "Delivery time must be at least 1 hour").max(MAX_SERVICE_HOURS, "Delivery time can be at most 30 days"),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { id: number };

export const postServiceCreate = (body: InputType) => apiCall<OutputType>("POST", "services/create", schema.parse(body));
