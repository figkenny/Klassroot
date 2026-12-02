import { apiCall } from "../../helpers/apiCall";

export type HolidayProgram = {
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
  seatsLeft: number;
  // always null now: holiday classes are run by Klassroot itself
  tutorName: string | null;
};
export type OutputType = { programs: HolidayProgram[]; paymentsOn: boolean };

export const getHolidayPrograms = () => apiCall<OutputType>("GET", "holiday/programs");
