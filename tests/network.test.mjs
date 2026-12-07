import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
mkdirSync(".sites-runtime", { recursive: true });
buildSync({
  entryPoints: ["src/chain.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  external: ["@anchor-lang/core", "@pm-amm/sdk", "@solana/spl-token", "@solana/web3.js"],
  outfile: ".sites-runtime/chain-tests.cjs",
});
const { forNetwork } = require("../.sites-runtime/chain-tests.cjs");
const { Keypair, PublicKey } = require("@solana/web3.js");
const main = forNetwork("mainnet");
const dev = forNetwork("devnet");
const mint = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

test("network clients use separate real/test collateral and explorer clusters", () => {
  assert.notEqual(main, dev);
  assert.equal(main.collateralMint, mint);
  assert.equal(
    dev.collateralMint,
    "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ",
  );
  assert.equal(
    main.explorer("receipt", true),
    "https://explorer.solana.com/tx/receipt",
  );
  assert.match(dev.explorer("receipt", true), /cluster=devnet$/);
});

test("mainnet rejects browser test keys and test faucets before touching storage or network", async () => {
  assert.throws(() => main.connectTestWallet(), /cannot connect to mainnet/);
  await assert.rejects(main.faucet(), /no mainnet faucet/);
  await assert.rejects(main.balances(), /Connect your wallet/);
});

test("mainnet connection requires an installed external wallet", async () => {
  globalThis.window = {};
  try {
    await assert.rejects(main.connectExternalWallet(), /Phantom/);
  } finally {
    delete globalThis.window;
  }
});

test("mainnet transaction uses real USDC, checks cluster, and stops at rejected wallet approval", async () => {
  const owner = Keypair.generate().publicKey;
  const handlers = {};
  let prompts = 0;
  let networkCalls = [];
  let genesis = "wrong-network";
  const provider = {
    isPhantom: true,
    publicKey: owner,
    connect: async () => ({ publicKey: owner }),
    signTransaction: async (tx) => {
      prompts++;
      assert(tx.feePayer.equals(owner));
      assert(
        tx.instructions.some((ix) =>
          ix.keys.some((k) => k.pubkey.equals(new PublicKey(mint))),
        ),
      );
      throw new Error("User rejected wallet approval");
    },
    on: (event, fn) => {
      handlers[event] = fn;
    },
    removeListener: (event) => {
      delete handlers[event];
    },
  };
  const originalFetch = globalThis.fetch;
  globalThis.window = { phantom: { solana: provider } };
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), "https://solana-rpc.publicnode.com");
    const request = JSON.parse(options.body);
    networkCalls.push(request.method);
    let result;
    if (request.method === "getLatestBlockhash")
      result = {
        context: { slot: 1 },
        value: {
          blockhash: Keypair.generate().publicKey.toBase58(),
          lastValidBlockHeight: 999999999,
        },
      };
    else if (request.method === "getGenesisHash") result = genesis;
    else throw Error("Unexpected RPC: " + request.method);
    return new Response(
      JSON.stringify({ jsonrpc: "2.0", id: request.id, result }),
      { headers: { "content-type": "application/json" } },
    );
  };
  const proposal = {
    title: "Will this mainnet test require approval?",
    target: 10,
    commitHours: 1,
    marketHours: 1,
    rules: {
      source: "https://example.org",
      yes: "YES if the published condition is met.",
      no: "NO otherwise or if evidence is missing.",
    },
  };
  try {
    assert.equal(await main.connectExternalWallet(), owner.toBase58());
    await assert.rejects(
      main.createProposal(proposal),
      /RPC network does not match/,
    );
    assert.equal(prompts, 0);
    genesis = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
    await assert.rejects(
      main.createProposal(proposal),
      /User rejected wallet approval/,
    );
    assert.equal(prompts, 1);
    assert(!networkCalls.includes("sendTransaction"));
    provider.publicKey = Keypair.generate().publicKey;
    await assert.rejects(main.createProposal(proposal), /account changed/);
    assert.equal(prompts, 1);
    handlers.accountChanged();
    await assert.rejects(main.balances(), /Connect your wallet/);
  } finally {
    main.disconnectTestWallet();
    globalThis.fetch = originalFetch;
    delete globalThis.window;
  }
});

test("mainnet saved-vault reads avoid paid broad indexing and reject missing shared accounts", async () => {
  const originalFetch = globalThis.fetch;
  const ids = [];
  globalThis.localStorage = {
    getItem: () => JSON.stringify(ids),
    setItem: () => {},
  };
  const calls = [];
  globalThis.fetch = async (_url, options) => {
    const request = JSON.parse(options.body);
    calls.push(request.method);
    assert.equal(request.method, "getAccountInfo");
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        id: request.id,
        result: { context: { slot: 1 }, value: null },
      }),
      { headers: { "content-type": "application/json" } },
    );
  };
  try {
    assert.deepEqual(await main.fetchVaults(), []);
    assert.deepEqual(calls, []);
    const missing = Keypair.generate().publicKey.toBase58();
    await assert.rejects(main.fetchVaults(missing), /not a Clique mainnet/);
    ids.push(missing);
    assert.deepEqual(await main.fetchVaults(), []);
    assert(!calls.includes("getProgramAccounts"));
    globalThis.fetch = async () => {
      throw new Error("RPC unavailable");
    };
    await assert.rejects(main.fetchVaults(), /RPC unavailable/);
  } finally {
    globalThis.fetch = originalFetch;
    delete globalThis.localStorage;
  }
});

test('devnet shared links directly check an address absent from the indexed list', async()=>{
  const originalFetch=globalThis.fetch;const calls=[];
  globalThis.fetch=async(_url,options)=>{
    const req=JSON.parse(options.body);calls.push(req.method);
    return new Response(JSON.stringify({jsonrpc:'2.0',id:req.id,result:req.method==='getProgramAccounts'?[]:{context:{slot:1},value:null}}),{headers:{'content-type':'application/json'}});
  };
  try {await assert.rejects(dev.fetchVaults(Keypair.generate().publicKey.toBase58()),/not a Clique devnet/);assert.deepEqual(calls,['getProgramAccounts','getAccountInfo']);}
  finally {globalThis.fetch=originalFetch;}
});

test("restoring a browser test wallet never generates or replaces a key", () => {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  try {
    assert.throws(() => dev.connectTestWallet(false), /No saved browser test wallet/);
    assert.equal(storage.size, 0);
    const address = dev.connectTestWallet();
    const stored = storage.get("clique-devnet-wallet-v1");
    dev.disconnectTestWallet();
    assert.equal(dev.connectTestWallet(false), address);
    assert.equal(storage.get("clique-devnet-wallet-v1"), stored);
    storage.set("clique-devnet-wallet-v1", "corrupt");
    assert.throws(() => dev.connectTestWallet(false), /could not be read/);
    assert.equal(storage.get("clique-devnet-wallet-v1"), "corrupt");
  } finally {
    dev.disconnectTestWallet();
    delete globalThis.localStorage;
  }
});

test("public history binds each receipt to its transaction even if RPC returns a batch out of order", async () => {
  const { createHash } = await import("node:crypto");
  const { default: bs58 } = await import("bs58");
  const vault = Keypair.generate().publicKey.toBase58();
  const owner = Keypair.generate().publicKey.toBase58();
  const programId = "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y";
  const makeTx = (signature, kind, blockTime) => ({
    blockTime, slot: blockTime,
    meta: { err: null, fee: 5000, preBalances: [], postBalances: [], innerInstructions: [] },
    transaction: {
      signatures: [signature],
      message: {
        recentBlockhash: owner,
        accountKeys: [{ pubkey: owner, signer: true, writable: true }, { pubkey: vault, signer: false, writable: true }],
        instructions: [{
          programId, accounts: [owner, vault],
          data: bs58.encode(createHash("sha256").update("global:" + kind).digest().subarray(0, 8)),
        }],
      },
    },
  });
  const fixtures = { create: makeTx("create", "initialize_vault", 20), launch: makeTx("launch", "launch_vault_market", 30) };
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    const payload = JSON.parse(options.body);
    const reply = (request, result) => ({ jsonrpc: "2.0", id: request.id, result });
    const body = Array.isArray(payload)
      ? [...payload].reverse().map(request => reply(request, fixtures[request.params[0]]))
      : reply(payload, [{ signature: "launch", slot: 30, err: null, memo: null },
        { signature: "create", slot: 20, err: null, memo: null }]);
    return Response.json(body);
  };
  try {
    const history = await dev.fetchHistory(vault, owner);
    assert.deepEqual(history.events.map(event => [event.kind, event.signature]), [
      ["create", "create"], ["launch", "launch"],
    ]);
    assert.equal(history.complete, true);
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});
