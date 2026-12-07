import { signRequest } from "@worldcoin/idkit-core/signing";
import { hashSignal } from "@worldcoin/idkit-core/hashing";
import bs58 from "bs58";

const DEVNET = "https://api.devnet.solana.com";
const PROGRAM = "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y";
const COLLATERAL = "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ";
const vaultDiscriminator = [14, 195, 87, 111, 213, 201, 5, 129];
const proposalPrefix = new TextEncoder().encode("CLQ: ");

const json = (data, status = 200) => Response.json(data, {
  status,
  headers: { "Cache-Control": "no-store" },
});

function nullifier(value) {
  return typeof value === "string" && /^0x[0-9a-f]{1,64}$/i.test(value) ? BigInt(value).toString(10) : null;
}

export function supportScope(vault, environment) {
  return `clique-solana-devnet-${environment}-${vault}`;
}

async function hasVault(vault, fetcher) {
  const result = await fetcher(DEVNET, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo",
      params: [vault, { encoding: "base64", commitment: "confirmed", dataSlice: { offset: 0, length: 85 } }] }),
    signal: AbortSignal.timeout(8000),
  });
  const rpc = await result.json();
  if (!result.ok || rpc.error) throw new Error("Vault lookup unavailable");
  const account = rpc.result?.value;
  if (account?.owner !== PROGRAM) return false;
  const bytes = Uint8Array.from(atob(account.data[0]), char => char.charCodeAt(0));
  return vaultDiscriminator.every((byte, index) => bytes[index] === byte)
    && bs58.encode(bytes.slice(48, 80)) === COLLATERAL
    && proposalPrefix.every((byte, index) => bytes[80 + index] === byte);
}

async function readProof(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let read = 0;
  let body = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    read += value.length;
    if (read > 16_384) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
  try { return JSON.parse(body + decoder.decode()); } catch { return null; }
}

export async function supportRequest(request, env, { fetcher = fetch, vaultExists = hasVault } = {}) {
  const url = new URL(request.url);
  const route = /^\/api\/support\/([1-9A-HJ-NP-Za-km-z]{32,44})(?:\/(challenge|verify))?$/.exec(url.pathname);
  if (!route) return json({ error: "Proposal not found." }, 404);
  const [, vault, operation] = route;
  if (bs58.decode(vault).length !== 32) return json({ error: "Invalid proposal address." }, 400);
  if (request.method !== (operation ? "POST" : "GET")) return json({ error: "Method not allowed." }, 405);
  if (operation && request.headers.get("Origin") !== url.origin) return json({ error: "Use the Clique proposal page." }, 403);

  const environment = env.WORLD_ID_ENVIRONMENT;
  if (!["staging", "production"].includes(environment) || !env.WORLD_ID_APP_ID || !env.WORLD_ID_RP_ID
      || !env.WORLD_ID_RP_SIGNING_KEY || !env.SUPPORTERS) return json({ enabled: false }, operation ? 503 : 200);
  const scope = supportScope(vault, environment);
  const store = env.SUPPORTERS.getByName(scope);

  try {
    if (!operation) return json({ enabled: true, environment, count: await store.count() });
    if (!await vaultExists(vault, fetcher)) return json({ error: "This devnet proposal was not found." }, 404);
    if (operation === "challenge") {
      const { sig, nonce, createdAt, expiresAt } = signRequest({
        signingKeyHex: env.WORLD_ID_RP_SIGNING_KEY, action: scope,
      });
      return json({
        app_id: env.WORLD_ID_APP_ID, action: scope, signal: scope, environment,
        rp_context: { rp_id: env.WORLD_ID_RP_ID, nonce, created_at: createdAt, expires_at: expiresAt, signature: sig },
      });
    }
    const payload = await readProof(request);
    const response = payload?.responses?.[0];
    const claimed = nullifier(response?.nullifier);
    if (payload?.protocol_version !== "4.0" || payload.environment !== environment || payload.action !== scope
        || !Array.isArray(payload.responses) || payload.responses.length !== 1 || response.identifier !== "proof_of_human"
        || response.issuer_schema_id !== 1 || response.signal_hash !== hashSignal(scope) || !claimed) {
      return json({ error: "The proof does not match this proposal or verification environment." }, 400);
    }
    const verification = await fetcher(`https://developer.world.org/api/v4/verify/${encodeURIComponent(env.WORLD_ID_RP_ID)}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    if (!verification.ok) return json({ error: "World ID could not verify this proof." }, verification.status >= 500 ? 503 : 400);
    const verified = await verification.json();
    if (verified.success !== true || verified.environment !== environment || (verified.action != null && verified.action !== scope) || !Array.isArray(verified.results)
        || !verified.results.some(result => result.success === true && result.identifier === "proof_of_human" && nullifier(result.nullifier) === claimed)) {
      return json({ error: "World ID could not verify this proof." }, 400);
    }
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${scope}:${claimed}`));
    const key = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    return json(await store.record(key));
  } catch {
    return json({ error: "Support verification is temporarily unavailable. Try again." }, 503);
  }
}

export function supporterStore(sql) {
  sql.exec("CREATE TABLE IF NOT EXISTS supporters (key TEXT PRIMARY KEY) WITHOUT ROWID");
  const count = () => sql.exec("SELECT COUNT(*) AS count FROM supporters").one().count;
  return {
    count,
    record(key) {
      const result = sql.exec("INSERT INTO supporters (key) VALUES (?) ON CONFLICT DO NOTHING RETURNING key", key);
      const added = result.toArray().length === 1;
      return { count: count(), added };
    },
  };
}
