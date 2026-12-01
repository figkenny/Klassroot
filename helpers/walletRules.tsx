// Pure wallet rules (shared by the server, the screens and the automated tests).
//
// Money a member DEPOSITS stays in their balance for paying for classes and other Klassroot services, but it
// cannot be withdrawn back out until it has been spent. Money they EARN (tasks, offers, teaching, referrals)
// is withdrawable. This stops the platform being used to move money through (deposit then withdraw).
export const computeWithdrawable = (args: {
  balanceKobo: number;
  depositsKobo: number; // total confirmed deposits
  spentKobo: number; // net money spent on tasks and classes (refunds already subtracted)
}): { lockedKobo: number; withdrawableKobo: number } => {
  const unspentDeposits = Math.max(0, args.depositsKobo - Math.max(0, args.spentKobo));
  const lockedKobo = Math.min(unspentDeposits, Math.max(0, args.balanceKobo));
  return { lockedKobo, withdrawableKobo: Math.max(0, args.balanceKobo - lockedKobo) };
};