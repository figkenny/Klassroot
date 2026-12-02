import { apiCall } from "../../helpers/apiCall";

export type AdminHolidayProgram = {
  id: number;
  title: string;
  description: string;
  ageMin: number;
  ageMax: number;
  mode: "in_person" | "online";
  venue: string;
  startDate: Date;
  endDate: Date;
  schedule: string;
  priceKobo: number;
  seats: number;
  whatsappLink: string | null;
  classLink: string | null;
  active: boolean;
  classroomId: number | null;
  paidCount: number;
  paidKobo: number;
  joinedCount: number;
};
export type AdminHolidayRegistration = {
  id: number;
  programId: number;
  reference: string;
  childName: string;
  childAge: number;
  parentName: string;
  parentPhone: string;
  parentEmail: string;
  notes: string | null;
  amountKobo: number;
  status: "pending" | "paid";
  paidAt: Date | null;
  createdAt: Date;
};
export type OutputType = { programs: AdminHolidayProgram[]; registrations: AdminHolidayRegistration[] };

export const getAdminHoliday = () => apiCall<OutputType>("GET", "admin/holiday");
