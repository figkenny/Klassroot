// Every member's invite code is derived from their account number, e.g. account 125 -> "JA3H".
export const makeReferralCode = (userId: number) => `JA${userId.toString(36).toUpperCase()}`;

export const parseReferralCode = (code: string): number | null => {
  const m = /^JA([0-9A-Z]{1,8})$/.exec(code.trim().toUpperCase());
  if (!m) return null;
  const id = parseInt(m[1], 36);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};