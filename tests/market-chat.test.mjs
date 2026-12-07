import test from "node:test";
import assert from "node:assert/strict";
import { chatSnapshot, marketAnswer } from "../src/market-chat.mjs";
import { marketChat } from "../worker/market-chat.mjs";

const market = {
  title: "Will the vote pass this year?", target: 50, yes: 12, no: 8,
  commitEnd: Date.parse("2026-12-08T16:00:00Z"), marketEnd: Date.parse("2026-12-09T16:00:00Z"),
};
const snapshot = chatSnapshot(market, { yes: "YES if the vote passes.", no: "NO otherwise." }, "devnet", market.commitEnd - 1000);
const origin = "https://clique.example";
const requestFor = (data, from = origin) => new Request(origin + "/api/market-chat", {
  method: "POST", headers: { Origin: from }, body: JSON.stringify(data),
});

test("market chat uses real snapshot figures, network labels and UTC deadlines", () => {
  assert.match(marketAnswer("How is funding going?", snapshot), /20 mUSDC committed against a 50 mUSDC target\. 30 mUSDC remains/);
  assert.match(marketAnswer("What is the YES/NO split?", snapshot), /YES has 12 mUSDC and NO has 8 mUSDC/);
  assert.match(marketAnswer("When does it close?", snapshot), /2026-12-08 16:00 UTC/);
  const live = chatSnapshot(market, null, "mainnet", market.commitEnd + 1000);
  assert.match(marketAnswer("Can I claim?", live, { yes: 2, no: 0, claimed: false }), /2 USDC.*review your refund/);
  assert.equal(marketAnswer("Explain the settlement rules", snapshot), null);
});

test("the inference endpoint forwards public context, enforces its quota and rejects cross-origin requests", async () => {
  let calls = 0;
  let allowChat = true;
  const env = {
    SUPPORTERS: { getByName: () => ({ takeChatSlot: async () => allowChat }) },
    AI: { run: async (_model, options) => {
      calls++;
      const user = JSON.parse(options.messages[1].content);
      assert.equal(user.snapshot.rules.yes, snapshot.rules.yes);
      assert.equal(user.snapshot.network, "Solana devnet");
      assert.equal(user.snapshot.wallet, undefined);
      return { response: "The rules use the published vote." };
    } },
  };
  const payload = { question: "Explain these rules", snapshot: { ...snapshot, wallet: "private data" } };
  assert.equal((await marketChat(requestFor(payload, "https://elsewhere.example"), env)).status, 403);
  assert.equal((await marketChat(requestFor(payload), {})).status, 503);
  assert.deepEqual(await (await marketChat(requestFor(payload), env)).json(), { answer: "The rules use the published vote." });
  allowChat = false;
  assert.equal((await marketChat(requestFor(payload), env)).status, 429);
  assert.equal(calls, 1);
});
