import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { courseBody } from "./create_POST.schema";

export const schema = courseBody.extend({ id: z.number().int().positive() });

export type InputType = z.input<typeof schema>;
export type OutputType = { status: string };

export const postCourseUpdate = (body: InputType) => apiCall<OutputType>("POST", "course/update", schema.parse(body));