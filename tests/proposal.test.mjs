import assert from "node:assert/strict";
import test from "node:test";
import { demoCommit, demoRefund } from "../src/model.mjs";
import { claimFor, fundingSeries, walletPositions } from "../src/proposal-state.mjs";
import { encodeEvidence, readEvidence, isPhoenixRules } from "../src/evidence.mjs";

const market = { id: "sample", demo: true, yes: 0, no: 0, target: 10, commitEnd: 1000,
  marketEnd: 400_000, positions: {}, backers: 0, launched: false, events: [{ kind: "create", at: 10 }] };

test("funded and underfunded claim paths follow vault state and remain claimed after serialization", () => {
  const funded = demoCommit(market, "alice", "yes", 12, 100);
  assert.equal(claimFor(funded, funded.positions.alice, 1100), null);
  const launched = { ...funded, launched: true };
  assert.equal(claimFor(launched, launched.positions.alice, 1100).type, "claim");
  assert.equal(claimFor(launched, { ...launched.positions.alice, claimed: true }, 1100).claimed, true);
  const underfunded = demoCommit(market, "bob", "no", 3, 100);
  assert.equal(claimFor(underfunded, underfunded.positions.bob, 500), null);
  assert.deepEqual(claimFor(underfunded, underfunded.positions.bob, 1100), {
    type: "refund", amount: 3, claimed: false, reason: "The funding window closed below the target.",
  });
  const refunded = JSON.parse(JSON.stringify(demoRefund(underfunded, "bob", 1100)));
  assert.equal(claimFor(refunded, refunded.positions.bob, 1200).claimed, true);
  assert.equal(claimFor(funded, funded.positions.alice, 101_000).type, "refund");
});

test("switching wallets hides the previous wallet's positions while the next wallet loads", () => {
  const position = { yes: 10, no: 0, claimed: false };
  const snapshot = { wallet: "alice", positions: { sample: position } };
  assert.deepEqual(walletPositions(snapshot, "alice"), { sample: position });
  assert.deepEqual(walletPositions(snapshot, "bob"), {});
  assert.deepEqual(walletPositions(snapshot, ""), {});
});

test("the funding series reconciles each side, subtracts refunds, and rejects incomplete history", () => {
  const committed = demoCommit(market, "bob", "no", 3.123456, 100);
  const refunded = demoRefund(committed, "bob", 1100);
  assert.deepEqual(fundingSeries(refunded, refunded.events, true).map(point => point.total), [0, 3.123456, 0]);
  assert.deepEqual(fundingSeries(committed, committed.events, false), []);
  assert.deepEqual(fundingSeries(committed, committed.events.slice(1), true), []);
  assert.deepEqual(fundingSeries({ ...committed, no: 0, yes: 3.123456 }, committed.events, true), []);
  assert.deepEqual(fundingSeries(committed, [market.events[0], { ...committed.events[1], at: null }], true), []);
  assert.deepEqual(fundingSeries(market, market.events, true), []);
});

test("only the original vault authority can append a valid Phoenix observation for that vault", () => {
  const vault = "4yVYY6ogdcmLhpy7D3Gfsb6Jq9i7zWU3BxbRoDJA3PfS";
  const input = { market: "Phoenix SOL", priceType: "mark", quote: "USD", value: "112.50",
    observedAt: Date.parse("2026-11-17T13:00:00Z"), source: "https://www.phoenix.trade/markets/SOL" };
  const memo = encodeEvidence(vault, input);
  const upload = input.observedAt + 5_000;
  assert.equal(isPhoenixRules({ source: input.source, yes: "Phoenix SOL mark above 100 USD at expiry." }), true);
  assert.equal(isPhoenixRules({ source: "https://phoenix.trade.example/markets/SOL", yes: "Phoenix SOL" }), false);
  assert.deepEqual(readEvidence(memo, vault, "alice", ["alice"], upload), { ...input, submitter: "alice", uploadedAt: upload });
  assert.equal(readEvidence(memo, vault, "alice", ["mallory"], upload), null);
  assert.equal(readEvidence(memo, "some-other-vault", "alice", ["alice"], upload), null);
  assert.equal(readEvidence(memo, vault, "alice", ["alice"], input.observedAt - 1), null);
  const correction = { ...input, value: "112.51", corrects: "5PaL687fUAcKS6xYRH3ztxDP9JCvpbyt13coGnEzHKiDyp7mXroUazi6knu1NwW8mrJtF3Fd9B8VrGSet5XFx7Bn" };
  assert.equal(readEvidence(encodeEvidence(vault, correction), vault, "alice", ["alice"], upload).corrects, correction.corrects);
  assert.equal(readEvidence(memo, vault, "alice", ["alice"], upload).value, "112.50");
});
