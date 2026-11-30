import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ courseId: z.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type OutputType = { result: "deleted" | "archived" };

export const postCourseRemove = (body: InputType) => apiCall<OutputType>("POST", "course/remove", schema.parse(body));