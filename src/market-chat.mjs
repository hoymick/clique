import { vaultState } from "./model.mjs";

export function chatSnapshot(market, rules, mode, now) {
  const network = { mainnet: "Solana mainnet", devnet: "Solana devnet", demo: "Browser simulation" }[mode];
  if (!market) return { network };
  return {
    network,
    title: market.title,
    status: vaultState(market, now),
    target: market.target,
    yes: market.yes,
    no: market.no,
    token: mode === "devnet" ? "mUSDC" : mode === "demo" ? "simulated USDC" : "USDC",
    fundingDeadline: new Date(market.commitEnd).toISOString(),
    tradingDeadline: new Date(market.marketEnd).toISOString(),
    rules: rules ? { yes: rules.yes, no: rules.no } : null,
  };
}

export function marketAnswer(question, snapshot, position) {
  const ask = question.toLowerCase();
  const total = (snapshot.yes ?? 0) + (snapshot.no ?? 0);
  const amount = value => `${value.toLocaleString("en-US", { maximumFractionDigits: 6 })} ${snapshot.token}`;
  if (/\b(my wallet|my position|my commitment|how much did i|can i claim|what can i claim|am i eligible|what (?:can|could) i (?:claim|refund))\b/.test(ask)) {
    if (!snapshot.title) return "Select a proposal first. You can also open Claims to see available claims for your connected wallet.";
    if (!position) return "There’s no commitment visible for this market in your connected session. Connect your wallet and check Claims for eligibility.";
    if (position.claimed) return "Your commitment is already marked claimed. Open Claims for any available receipt.";
    const committed = amount(position.yes + position.no);
    if (snapshot.status === "refundable") return `Your unclaimed commitment is ${committed}. Open Claims to review your refund.`;
    if (snapshot.status === "live" || snapshot.status === "ended") return `You committed ${committed}. Open Claims to review the LP shares available to your wallet.`;
    return `You committed ${committed}. Claims become available after launch or once the vault becomes refundable.`;
  }
  if (/\b(what is clique|how does clique work|how do i use clique|what can you do)\b/.test(ask)) {
    return "Clique lets communities fund YES/NO prediction markets. A proposal has a liquidity target and deadline. A funded proposal can launch, while an eligible underfunded vault can be refunded. Select a market to ask about its funding, deadline or settlement rules.";
  }
  if (!snapshot.title) return null;
  if (/\b(split|odds|opening price|how much (?:was |is )?(?:on |committed to )?(?:yes|no))\b/.test(ask)) {
    const split = total > 0 ? ` That’s ${(snapshot.yes / total * 100).toFixed(1)}% of commitments on YES.` : "";
    return `YES has ${amount(snapshot.yes)} and NO has ${amount(snapshot.no)}.${split} These commitments shape the opening price.`;
  }
  if (/\b(deadline|expiry|expires?|when.*clos\w*|when.*end\w*)\b/.test(ask) && !/\b(rules?|settle\w*|resolv\w*)\b/.test(ask)) {
    return `Funding deadline: ${snapshot.fundingDeadline.slice(0, 16).replace("T", " ")} UTC. Scheduled trading deadline: ${snapshot.tradingDeadline.slice(0, 16).replace("T", " ")} UTC.`;
  }
  if (/\b(how much.*(raise|commit|fund)|still needed|funding status|how.*funding|funding progress|target)\b/.test(ask)) {
    const remaining = Math.max(0, snapshot.target - total);
    const progress = remaining > 0 ? `${amount(remaining)} remains to reach the target.` : "The current commitments meet the target.";
    return `The vault has ${amount(total)} committed against a ${amount(snapshot.target)} target. ${progress}`;
  }
  return null;
}
