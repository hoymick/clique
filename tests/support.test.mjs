import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { hashSignal } from "@worldcoin/idkit-core/hashing";
import { supporterStore, supportRequest, supportScope } from "../worker/support.mjs";
const vault = "4yVYY6ogdcmLhpy7D3Gfsb6Jq9i7zWU3BxbRoDJA3PfS";
const other = "3bHwi9VJMU8pSKcSofT6ysxotbuorepswsjKYyoMB3ZW";
const origin = "https://clique.example";
function harness(t) {
  const databases = new Map();
  const env = {
    WORLD_ID_ENVIRONMENT: "staging", WORLD_ID_APP_ID: "app_test", WORLD_ID_RP_ID: "rp_test",
    // Disposable synthetic key used solely to test RP request signing.
    WORLD_ID_RP_SIGNING_KEY: "ab".repeat(32),
    SUPPORTERS: { getByName(scope) {
      if (!databases.has(scope)) databases.set(scope, new DatabaseSync(":memory:"));
      return supporterStore({
        exec(query, ...args) {
          const statement = databases.get(scope).prepare(query);
          if (query.startsWith("CREATE")) statement.run();
          return { one: () => statement.get(...args), toArray: () => statement.all(...args) };
        },
      });
    } },
  };
  t.after(() => { for (const db of databases.values()) db.close(); });
  return env;
}
function proofFor(vault, environment = "staging", nullifier = "0x0123") {
  const action = supportScope(vault, environment);
  return { protocol_version: "4.0", environment, action, nonce: "0x01", responses: [
    { identifier: "proof_of_human", issuer_schema_id: 1, nullifier, signal_hash: hashSignal(action), proof: ["0x1"] },
  ] };
}
function makeRequest(vault, operation, proof) {
  return new Request(origin + "/api/support/" + vault + (operation ? "/" + operation : ""), {
    method: operation ? "POST" : "GET", headers: { Origin: origin }, body: proof ? JSON.stringify(proof) : undefined,
  });
}
const vaultExists = async () => true;
const fetcher = async (_url, options) => {
  const proof = JSON.parse(options.body);
  await Promise.resolve();
  return Response.json({ success: true, environment: proof.environment, action: proof.action,
    results: [{ success: true, identifier: "proof_of_human", nullifier: proof.responses[0].nullifier }],
  });
};

test("parallel and replayed World ID proofs increment once; another proposal has its own count", async t => {
  const env = harness(t);
  const verify = (vault, proof) => supportRequest(makeRequest(vault, "verify", proof), env, { fetcher, vaultExists });
  const attempts = await Promise.all(Array.from({ length: 12 }, (_, i) => verify(vault, proofFor(vault, "staging", i % 2 ? "0x000123" : "0x123")).then(r => r.json())));
  assert.equal(attempts.filter(result => result.added).length, 1);
  assert(attempts.every(result => result.count === 1));
  assert.equal((await verify(other, proofFor(vault))).status, 400);
  assert.equal((await verify(vault, proofFor(vault, "production"))).status, 400);
  const wrongSignal = proofFor(vault);
  wrongSignal.responses[0].signal_hash = hashSignal(supportScope(other, "staging"));
  assert.equal((await verify(vault, wrongSignal)).status, 400);
  assert.deepEqual(await (await verify(other, proofFor(other))).json(), { count: 1, added: true });
  assert.deepEqual(await (await supportRequest(makeRequest(vault), env)).json(),
    { enabled: true, environment: "staging", count: 1 });
});

test("World ID fails closed without config, with bad origin, or on verifier rejection", async t => {
  const env = harness(t);
  assert.deepEqual(await (await supportRequest(makeRequest(vault), {})).json(), { enabled: false });
  const signed = await supportRequest(makeRequest(vault, "challenge"), env, { vaultExists });
  const challenge = await signed.json();
  assert.equal(challenge.action, supportScope(vault, "staging"));
  assert.equal(challenge.rp_context.rp_id, "rp_test");
  assert.match(challenge.rp_context.signature, /^0x[0-9a-f]{130}$/);
  const crossOrigin = new Request(origin + "/api/support/" + vault + "/verify", { method: "POST", headers: { Origin: "https://elsewhere.example" } });
  assert.equal((await supportRequest(crossOrigin, env)).status, 403);
  const failure = await supportRequest(makeRequest(vault, "verify", proofFor(vault)), env, { vaultExists, fetcher: async () =>
    Response.json({ success: true, environment: "production", results: [] }),
  });
  assert.equal(failure.status, 400);
  assert.equal((await (await supportRequest(makeRequest(vault), env)).json()).count, 0);
});
