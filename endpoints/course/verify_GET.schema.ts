import { apiCall } from "../../helpers/apiCall";

export type OutputType =
  | { valid: false }
  | { valid: true; code: string; studentName: string; courseTitle: string; scorePercent: number; issuedAt: string };

export const getCertificate = (code: string) => apiCall<OutputType>("GET", `course/verify?code=${encodeURIComponent(code)}`);