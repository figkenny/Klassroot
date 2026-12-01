// Rules for sending money from one member's balance to another's. Shared by the server, the screens and the tests.

export const MIN_TRANSFER_KOBO = 10_000; // ₦100
export const MAX_TRANSFER_KOBO = 10_000_000; // ₦100,000 each time
export const MAX_TRANSFERS_PER_DAY = 20;
export const MAX_TRANSFER_TOTAL_PER_DAY_KOBO = 30_000_000; // ₦300,000 in 24 hours

export const validTransferAmount = (kobo: number): boolean => Number.isInteger(kobo) && kobo >= MIN_TRANSFER_KOBO && kobo <= MAX_TRANSFER_KOBO;

// Shows enough for the sender to check they picked the right person, without exposing a full name to someone who is guessing emails.
// "Adaobi Okafor" -> "Adaobi O."
export const maskedName = (displayName: string): string => {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "A Klassroot member";
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1].charAt(0).toUpperCase()}.`;
};

// the email is compared in lower case
export const cleanEmail = (email: string): string => email.trim().toLowerCase();
