import { apiCall } from "../../helpers/apiCall";

export type KpDayRow = { day: string; season: number; pool: number; issued: number; expired: number; participants: number; noSale: boolean };
export type OutputType = {
  launchDay: string;
  basePool: number;
  ngnPerUsd: number;
  season: number;
  dayOfSeason: number;
  todayPool: number;
  issued: number;
  cap: number;
  holders: number;
  inCirculation: number;
  days: KpDayRow[];
  // Klassroot fee income given up as point discounts on classes
  discounts: { todayKobo: number; monthKobo: number; allKobo: number; classesAll: number; classesAllPaid: number };
};

export const getAdminKp = () => apiCall<OutputType>("GET", "admin/kp");
