import { vaultState } from "./model.mjs";

/** @returns {{type: "claim" | "refund", claimed: boolean, reason: string, amount?: number} | null} */
export function claimFor(market, position, now) {
  if (!position || position.yes + position.no <= 0) return null;
  if (market.launched && (market.demo || market.marketAddress)) {
    return { type: "claim", claimed: position.claimed, reason: "The market launched with community liquidity." };
  }
  if (vaultState(market, now) !== "refundable") return null;
  return {
    type: "refund",
    claimed: position.claimed,
    amount: position.yes + position.no,
    reason: market.yes + market.no < market.target
      ? "The funding window closed below the target."
      : "The launch window expired.",
  };
}

export function walletPositions(snapshot, wallet) {
  return wallet && snapshot.wallet === wallet ? snapshot.positions : {};
}

const raw = (n) => Math.round(n * 1e6);

// Keep the chart anchored to the same onchain or simulated totals shown in Insights.
export function fundingSeries(market, events, complete) {
  const creation = events.find((event) => event.kind === "create");
  if (!complete || !creation || creation.at == null) return [];
  const totals = { yes: 0, no: 0 };
  const positions = new Map();
  const points = [{ at: creation.at, total: 0 }];
  for (const event of events) {
    if (event.kind !== "commit" && event.kind !== "refund") continue;
    if (event.at == null || event.at < points.at(-1).at || !event.position) return [];
    const position = positions.get(event.position) ?? { yes: 0, no: 0 };
    if (event.kind === "commit") {
      if (!(event.side in totals) || !Number.isSafeInteger(event.units) || event.units <= 0) return [];
      position[event.side] += event.units;
      totals[event.side] += event.units;
      positions.set(event.position, position);
    } else {
      if (!positions.has(event.position)) return [];
      totals.yes -= position.yes;
      totals.no -= position.no;
      positions.delete(event.position);
    }
    points.push({ at: event.at, total: (totals.yes + totals.no) / 1e6 });
  }
  if (totals.yes !== raw(market.yes) || totals.no !== raw(market.no) || points.length < 2) return [];
  return points;
}
