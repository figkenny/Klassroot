import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { MAX_CLASS_PRICE_KOBO, MIN_CLASS_PRICE_KOBO } from "../../helpers/classroomRules";

// Every limit is spelled out in plain words, so the tutor is told exactly which field is wrong and by how much.
export const CLASS_LIMITS = {
  title: { min: 5, max: 100 },
  description: { min: 20, max: 1500 },
  subject: { min: 2, max: 60 },
  capacity: { max: 1_000_000 },
  duration: { min: 15, max: 600 },
} as const;

const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG")}`;

export const schema = z.object({
  title: z
    .string({ required_error: "Class title: please write a title" })
    .trim()
    .min(CLASS_LIMITS.title.min, `Class title: write at least ${CLASS_LIMITS.title.min} characters`)
    .max(CLASS_LIMITS.title.max, `Class title: use at most ${CLASS_LIMITS.title.max} characters`),
  description: z
    .string({ required_error: "Description: please describe what students will learn" })
    .trim()
    .min(CLASS_LIMITS.description.min, `Description: write at least ${CLASS_LIMITS.description.min} characters about what students will learn`)
    .max(CLASS_LIMITS.description.max, `Description: use at most ${CLASS_LIMITS.description.max} characters`),
  // "secondary" (default, so older apps keep working): subject must be on the senior secondary list.
  // "higher": a university / higher institution course, typed as a code and title, e.g. "MAT 101: Elementary Mathematics I".
  level: z.enum(["secondary", "higher"]).default("secondary"),
  // each class teaches exactly one subject or course
  subject: z
    .string({ required_error: "Subject: choose or enter the subject" })
    .trim()
    .min(CLASS_LIMITS.subject.min, `Subject: choose or enter the subject (at least ${CLASS_LIMITS.subject.min} characters)`)
    .max(CLASS_LIMITS.subject.max, `Subject or course: use at most ${CLASS_LIMITS.subject.max} characters`),
  priceKobo: z
    .number({ invalid_type_error: "Price: enter the price in naira, for example 1500", required_error: "Price: enter the price in naira" })
    .int("Price: enter a whole amount in naira")
    .min(MIN_CLASS_PRICE_KOBO, `Price: the lowest price is ${naira(MIN_CLASS_PRICE_KOBO)}`)
    .max(MAX_CLASS_PRICE_KOBO, `Price: the highest price is ${naira(MAX_CLASS_PRICE_KOBO)}`),
  // 0 (or left out) = no limit on students. Classes are not live, so they can stay open for as long as the tutor likes.
  capacity: z
    .number({ invalid_type_error: "Student limit: enter a number, or leave it empty for no limit" })
    .int("Student limit: enter a whole number, or leave it empty for no limit")
    .min(0, "Student limit: it can't be negative. Leave it empty for no limit")
    .max(CLASS_LIMITS.capacity.max, `Student limit: use at most ${CLASS_LIMITS.capacity.max.toLocaleString("en-NG")}`)
    .default(0),
  // Both optional: a class with no start time is open all the time (the length is then 0 = not scheduled)
  startsAt: z.string().datetime({ offset: true, message: "Start time: pick a valid date and time, or leave it empty" }).nullish(),
  durationMinutes: z
    .number({ invalid_type_error: "Length: enter the class length in minutes" })
    .int("Length: enter a whole number of minutes")
    .min(CLASS_LIMITS.duration.min, `Length: at least ${CLASS_LIMITS.duration.min} minutes`)
    .max(CLASS_LIMITS.duration.max, `Length: at most ${CLASS_LIMITS.duration.max} minutes`)
    .nullish(),
  joinLink: z
    .union([
      z.literal(""),
      z
        .string()
        .trim()
        .url("Class link: enter a valid web address, for example https://meet.google.com/abc-defg-hij")
        .startsWith("https://", "Class link: it must start with https://"),
    ])
    .default(""),
  // optional: stop taking new students automatically at this time
  enrollUntil: z.string().datetime({ offset: true, message: "Stop taking students: pick a valid date and time, or leave it empty" }).nullish(),
});

export type InputType = z.input<typeof schema>;
export type OutputType = { id: number };

// Plain-words message for the first thing wrong with a class form, or null when it is fine.
export const firstClassProblem = (body: InputType): string | null => {
  const r = schema.safeParse(body);
  return r.success ? null : r.error.issues[0]?.message ?? "Something in the form isn't right. Please check every field.";
};

export const postClassCreate = (body: InputType) => apiCall<OutputType>("POST", "class/create", schema.parse(body));
