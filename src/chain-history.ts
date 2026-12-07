import { PublicKey, type Connection, type ParsedTransactionWithMeta } from "@solana/web3.js";
import { Buffer } from "buffer";
import bs58 from "bs58";
import { decodeRules } from "./rules.mjs";
import { readEvidence } from "./evidence.mjs";
import type { ProposalEvent, ProposalHistory } from "./types";

const instructions = [
  { kind: "create", name: "initialize_vault" },
  { kind: "commit", name: "vault_commit", position: 5 },
  { kind: "launch", name: "launch_vault_market" },
  { kind: "claim", name: "claim_committer", position: 3 },
  { kind: "refund", name: "refund_commit", position: 5 },
] as const;

export function proposalHistory(connection: Connection, program: PublicKey, memoProgram: PublicKey) {
  const cache = new Map<string, ParsedTransactionWithMeta>();
  let discriminators: Promise<Buffer[]> | undefined;
  return async (id: string, authority: string, position?: PublicKey): Promise<ProposalHistory> => {
    const vault = new PublicKey(id);
    const result: ProposalHistory = { events: [], evidence: [], rules: null, complete: true };
    let before: string | undefined;
    const signatures: string[] = [];
    // Newest first from RPC. Reverse once to preserve ledger ordering even in the same second.
    try {
      const maxPages = position ? 1 : 5;
      for (let page = 0; page < maxPages; page++) {
        const rows = await connection.getSignaturesForAddress(position ?? vault, { limit: 100, before }, "confirmed");
        signatures.push(...rows.filter(row => !row.err).map(row => row.signature));
        if (rows.length < 100) break;
        before = rows.at(-1)?.signature;
        if (page === maxPages - 1) result.complete = false;
      }
    } catch {
      result.complete = false;
    }
    const selectors = await (discriminators ??= Promise.all(instructions.map(async ({ name }) =>
      Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("global:" + name))).subarray(0, 8),
    )));
    const ordered = [...new Set(signatures)].reverse();
    for (let i = 0; i < ordered.length; i += 8) {
      const batch = ordered.slice(i, i + 8);
      const missing = batch.filter(signature => !cache.has(signature));
      try {
        if (missing.length) {
          const txs = await connection.getParsedTransactions(missing, {
            commitment: "confirmed", maxSupportedTransactionVersion: 0,
          });
          const requested = new Set(missing);
          for (const tx of txs) {
            const signature = tx?.transaction.signatures[0];
            if (signature && requested.has(signature) && tx.meta && !tx.meta.err) cache.set(signature, tx);
          }
        }
      } catch {
        result.complete = false;
      }
      for (const signature of batch) {
        const tx = cache.get(signature);
        if (!tx) {
          result.complete = false;
          continue;
        }
        const at = tx.blockTime == null ? null : tx.blockTime * 1000;
        const message = tx.transaction.message;
        const signers = message.accountKeys.filter(key => key.signer).map(key => key.pubkey.toBase58());
        const memos = message.instructions.flatMap(ix => ix.programId.equals(memoProgram) && "parsed" in ix ? [ix.parsed] : []);
        for (const memo of memos) {
          const evidence = readEvidence(memo, id, authority, signers, at);
          if (evidence && !result.evidence.some(row => row.signature === signature)) {
            result.evidence.push({ ...evidence, signature } as ProposalHistory["evidence"][number]);
          }
        }
        const all = message.instructions.flatMap((ix, index) => [
          ix, ...(tx.meta?.innerInstructions?.find(group => group.index === index)?.instructions ?? []),
        ]);
        for (const ix of all) {
          if (!ix.programId.equals(program) || !("data" in ix) || !ix.accounts[1]?.equals(vault)) continue;
          const data = Buffer.from(bs58.decode(ix.data));
          const instruction = instructions[selectors.findIndex(selector => selector.equals(data.subarray(0, 8)))];
          if (!instruction) continue;
          const event: ProposalEvent = { kind: instruction.kind, at, signature };
          if ("position" in instruction) event.position = ix.accounts[instruction.position]?.toBase58();
          if (instruction.kind === "commit" && data.length === 17 && data[8] <= 1) {
            event.side = data[8] === 0 ? "yes" : "no";
            event.units = Number(data.readBigUInt64LE(9));
          }
          if (instruction.kind === "create") {
            if (!ix.accounts[0]?.equals(new PublicKey(authority))) continue;
            if (signers.includes(authority)) {
              const rules = memos.map(decodeRules).filter(rule => rule !== null);
              if (rules.length === 1) result.rules = { ...rules[0], signature };
            }
          }
          result.events.push(event);
        }
      }
    }
    while (cache.size > 700) cache.delete(cache.keys().next().value!);
    if (!result.events.some(event => event.kind === "create")) result.complete = false;
    return result;
  };
}
