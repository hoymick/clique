const prefix = "CLIQUE_EVIDENCE_V1:";
const publicKey = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const signature = /^[1-9A-HJ-NP-Za-km-z]{87,88}$/;

export function isPhoenixRules(rules) {
  if (!rules?.source) return false;
  try {
    const url = new URL(rules.source);
    return url.protocol === "https:" && /^(www\.)?phoenix\.trade$/.test(url.hostname)
      && /\bSOL\b/i.test(url.pathname + " " + rules.yes);
  } catch {
    return false;
  }
}

export function normalizeEvidence(value) {
  if (!value || value.market !== "Phoenix SOL" || !["mark", "index"].includes(value.priceType)
      || typeof value.value !== "string" || !/^\d{1,12}(\.\d{1,9})?$/.test(value.value) || Number(value.value) <= 0
      || !["USD", "USDC"].includes(value.quote) || typeof value.source !== "string"
      || !Number.isSafeInteger(value.observedAt) || value.observedAt <= 0
      || value.observedAt > 8.64e15 || value.observedAt % 1000 !== 0
      || (value.corrects != null && !signature.test(value.corrects) && !/^demo-[\da-f-]{36}$/.test(value.corrects))) return null;
  try {
    const url = new URL(value.source);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return {
      market: "Phoenix SOL", priceType: value.priceType, value: value.value, quote: value.quote,
      source: url.href, observedAt: value.observedAt, ...(value.corrects ? { corrects: value.corrects } : {}),
    };
  } catch {
    return null;
  }
}

export function encodeEvidence(vault, input) {
  const evidence = normalizeEvidence(input);
  if (!publicKey.test(vault) || !evidence || (evidence.corrects && !signature.test(evidence.corrects))) {
    throw new Error("Enter a valid price, UTC observation time and HTTPS source or capture.");
  }
  const { market, ...fields } = evidence;
  const memo = prefix + JSON.stringify({ vault, ...fields });
  if (new TextEncoder().encode(memo).length > 450) throw new Error("The evidence is too long. Use a shorter source URL.");
  return memo;
}

export function readEvidence(memo, vault, authority, signers, uploadedAt) {
  if (!signers.includes(authority) || typeof memo !== "string" || !memo.startsWith(prefix)
      || new TextEncoder().encode(memo).length > 450) return null;
  try {
    const raw = JSON.parse(memo.slice(prefix.length));
    const input = normalizeEvidence({ ...raw, market: "Phoenix SOL" });
    if (raw.vault !== vault || !input || (input.corrects && !signature.test(input.corrects))
        || (uploadedAt != null && input.observedAt > uploadedAt)) return null;
    return { ...input, submitter: authority, uploadedAt };
  } catch {
    return null;
  }
}
