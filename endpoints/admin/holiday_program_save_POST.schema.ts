import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");
// only the Klassroot admin can post a holiday programme and set its price
export const schema = z
  .object({
    id: z.number().int().positive().optional(),
    title: z.string().trim().min(3, "Give the programme a title").max(100),
    description: z.string().trim().max(1000).default(""),
    ageMin: z.number().int().min(3).max(19),
    ageMax: z.number().int().min(3).max(19),
    mode: z.enum(["in_person", "online"]),
    venue: z.string().trim().max(200).default(""),
    startDate: day,
    endDate: day,
    schedule: z.string().trim().min(2, "Say the days and times").max(200),
    priceKobo: z.number().int().min(0, "Enter the price").max(100_000_000, "That price is too high"),
    seats: z.number().int().min(1, "At least one place").max(1000),
    whatsappLink: z.string().trim().max(300).default("").refine((v) => !v || /^https:\/\/(chat\.whatsapp\.com|wa\.me)\//.test(v), "Use a WhatsApp group link"),
    classLink: z.string().trim().max(300).default("").refine((v) => !v || /^https:\/\//.test(v), "The live class link must start with https://"),
    active: z.boolean().default(true),
  })
  .refine((v) => v.ageMax >= v.ageMin, { message: "The oldest age must not be lower than the youngest", path: ["ageMax"] })
  .refine((v) => v.endDate >= v.startDate, { message: "The end date must not be before the start date", path: ["endDate"] })
  .refine((v) => v.mode === "online" || v.venue.length >= 3, { message: "Enter the venue", path: ["venue"] });

export type InputType = z.input<typeof schema>;
export type OutputType = { id: number; classroomId: number };

export const postAdminHolidayProgramSave = (body: InputType) => apiCall<OutputType>("POST", "admin/holiday_program_save", schema.parse(body));
