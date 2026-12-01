import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ classId: z.coerce.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type RosterItem = { studentId: number; name: string; avatarUrl: string | null; paidKobo: number; joinedAt: string };
export type OutputType = { items: RosterItem[] };

export const getClassStudents = (classId: number) => apiCall<OutputType>("GET", `class/students?classId=${classId}`);