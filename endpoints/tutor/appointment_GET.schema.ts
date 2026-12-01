import { apiCall } from "../../helpers/apiCall";

export type OutputType =
  | { valid: false }
  | {
      valid: true;
      code: string;
      tutorName: string;
      subjects: string;
      issuedAt: string;
      certificateCode: string | null;
      certified: boolean; // true once the platform fee is paid
      certifiedAt: string | null;
    };

export const getAppointment = (code: string) => apiCall<OutputType>("GET", `tutor/appointment?code=${encodeURIComponent(code)}`);
