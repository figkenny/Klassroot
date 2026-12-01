import { requireFinance } from "../../helpers/financeTeam";
import { runEndpoint } from "../../helpers/runEndpoint";
import { settleWithdrawal } from "../../helpers/withdrawalSettle";
import { schema, type OutputType } from "./pay_POST.schema";

// The Head of Finance (or an admin) marks a batch of withdrawals as paid, or rejects and refunds them.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    await requireFinance(actor, { pay: true });
    let done = 0;
    for (const id of Array.from(new Set(input.ids))) {
      if (await settleWithdrawal(actor.id, id, input.approve)) done++;
    }
    return { done, skipped: new Set(input.ids).size - done } satisfies OutputType;
  });
}
