// Withdrawals are PAID every Friday (Nigeria time, WAT = UTC+1, no daylight saving).
// Members can request a withdrawal on any other day; on Friday itself requests are closed while payments go out.
const WAT_OFFSET_MS = 60 * 60 * 1000;
const FRIDAY = 5;

export const PAYMENT_DAY_NAME = "Friday";

// Day of the week in Nigeria (0 = Sunday ... 6 = Saturday)
export const nigeriaWeekday = (at: Date = new Date()): number => new Date(at.getTime() + WAT_OFFSET_MS).getUTCDay();

export const isPaymentDay = (at: Date = new Date()): boolean => nigeriaWeekday(at) === FRIDAY;

export const PAYMENT_DAY_CLOSED_MESSAGE =
  "Friday is our payment day, so withdrawal requests are closed today. You can request a withdrawal any other day of the week, and all requests are paid on Friday.";
