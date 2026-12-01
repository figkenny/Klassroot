// Pure rules for the tutor-recruiting commission, shared by the server, the pages and the tests.
// Whoever invited a tutor to Klassroot earns this share of everything that tutor earns, for life. It is paid
// by Klassroot out of its service fee, so the tutor's own earnings are not reduced. The admin can change the
// percentage (0 switches it off); this is the starting value.
export const TUTOR_RECRUIT_BPS = 200; // 2.00%
export const TUTOR_RECRUIT_MAX_BPS = 1000; // the admin cannot set more than 10%
export const SETTING_TUTOR_RECRUIT_BPS = "tutor_recruit_bps";
// Whoever invited a tutor also earns this share of the tutor's one-time platform fee, paid by Klassroot out of that fee.
export const TUTOR_FEE_COMMISSION_BPS = 1000; // 10.00%

export const clampRecruitBps = (n: number): number =>
  Number.isFinite(n) ? Math.max(0, Math.min(TUTOR_RECRUIT_MAX_BPS, Math.round(n))) : TUTOR_RECRUIT_BPS;

// Reads the stored setting text (undefined = never set, so the starting value applies).
export const parseRecruitBps = (stored: string | null | undefined): number => {
  if (stored === null || stored === undefined) return TUTOR_RECRUIT_BPS;
  const n = parseInt(stored, 10);
  return Number.isFinite(n) ? clampRecruitBps(n) : TUTOR_RECRUIT_BPS;
};

export const recruitCommissionKobo = (tutorEarnedKobo: number, bps: number = TUTOR_RECRUIT_BPS): number =>
  tutorEarnedKobo > 0 && bps > 0 ? Math.floor((tutorEarnedKobo * bps) / 10_000) : 0;

export const recruitPercentLabel = (bps: number = TUTOR_RECRUIT_BPS): string => `${Math.round(bps) / 100}%`;
