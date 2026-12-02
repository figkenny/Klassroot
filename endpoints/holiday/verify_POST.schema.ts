import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

// HOL-… (Paystack) or CASH-… (bank transfer added by the admin)
export const schema = z.object({ reference: z.string().trim().regex(/^(HOL-[A-Z0-9]{12}|CASH-[A-Z0-9_-]{10})$/) });
export type InputType = z.infer<typeof schema>;
export type OutputType =
  | { status: "pending" | "unknown" }
  | {
      status: "paid";
      childName: string;
      title: string;
      startDate: Date;
      endDate: Date;
      schedule: string;
      mode: "in_person" | "online";
      venue: string;
      whatsappLink: string | null;
      parentEmail: string;
    };

export const postHolidayVerify = (body: InputType) => apiCall<OutputType>("POST", "holiday/verify", schema.parse(body));
