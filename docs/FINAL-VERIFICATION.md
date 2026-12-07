# Final verification — 17 November 2026

The complete Clique funding lifecycle passed on **Solana devnet**. All transaction receipts confirmed without errors. These are developer integration transactions using free test tokens, not product traction.

## Verified onchain

| Check | Result |
| --- | --- |
| Create two vaults with signed rules | Confirmed |
| Commit YES and NO | 25 mUSDC on each side of the funded vault |
| Commit to the underfunded vault | 10 mUSDC |
| Launch after the funding deadline | Funded vault launched |
| Claim LP shares | Positive onchain LP share balance |
| Refund underfunded vault | Position marked claimed; 10 mUSDC returned |
| Ending test wallet balance | 950 mUSDC, from 1,000 initially |
| Settlement terms | Creator signer, initialization instruction and signed memo verified |

## Public receipts

[Machine-readable verification report](../DEVNET-VERIFICATION.json). The report includes every signature, account address, timestamp and postcheck.

- [Create funded vault](https://explorer.solana.com/tx/5PaL687fUAcKS6xYRH3ztxDP9JCvpbyt13coGnEzHKiDyp7mXroUazi6knu1NwW8mrJtF3Fd9B8VrGSet5XFx7Bn?cluster=devnet)
- [Create underfunded vault](https://explorer.solana.com/tx/MvXfiRJ93Sc5NecSyzFo1wEqtKTBGu9r5KaQTkhJZn3r21Gnd5LdgQfHmvSRV6JE7aoAYm12erRsiM75Ymo9BQH?cluster=devnet)
- [Launch](https://explorer.solana.com/tx/5uyRohEpj91i7n2qHntzwSbqUWrLBbLQYuLGVAAzLaBWLSvZt3VewHNmvssecPWoLSBRD5SVTLaSWvAXA2fz1hBT?cluster=devnet)
- [Claim LP shares](https://explorer.solana.com/tx/2MWuMyULWeMruZcyHVuJZfkua8YzivV9ARAHEbTVf3q4shnY9S3oSV6gsNmninTzsGHDuwg5XLbCzMmn8fYpqwow?cluster=devnet)
- [Refund](https://explorer.solana.com/tx/25MXVk6LZpgc7ABgQcDwsKAyAHTQ1Xj9GJtWXE1kDHRguG5wXTHJL3qjLqcBMTJqs9Liio4Hw5NKcg5YBLQ6xDiE?cluster=devnet)

## Automated and product checks

- 27 automated tests, including confirmation success, failure, expiry and timeout.
- Maximum signed question-and-rules transaction: 1,003 bytes (Solana limit: 1,232).
- TypeScript and production build.
- Devnet is the default. Optional mainnet uses Phantom, separate sessions, real USDC and genesis-hash verification before signing. Mainnet reads and mock-wallet checks passed; real mainnet transactions have not been verified.
- Browser simulation stays isolated and explicitly labelled.
- Nine transitive dependency audit nodes remain documented in DEPENDENCY-REVIEW.md.

## Submission status

The app, verified devnet receipts, labelled walkthrough and submission text are prepared. An actual hackathon submission has not been made. Additional wallet support, trading screens, LP withdrawals and an oracle/dispute system remain outside this build’s stated scope.

## Product refresh verified 18 November 2026

27 tests pass. Browser checks exercised saving, sharing, proposal creation, commitment review, activity, launch, LP claim and refund in simulation. The prior mobile check at 390 × 844 found no document overflow. Network watchlists are separate. Activity is browser-local and requires confirmed signatures for onchain records. No real mainnet transaction was sent.

The updated walkthrough labels simulated activity. Existing public devnet receipts remain separately linked. Source remains private: provide judges access before submitting if required. No hackathon submission was made by this update.

## Proposal and claims update — 7 December 2026

| Area | Checks |
| --- | --- |
| Simulation | Mobile Chromium exercised creating and overfunding a Phoenix proposal, inspecting the timeline and chart, launching, claiming LP shares, recording simulated support and preserving earlier evidence after a correction. A second proposal ended below target and returned a refund. Both items stayed claimed after reload. |
| Devnet reads | Fresh Chromium sessions used live Solana RPC data for the two recorded vaults. Both rendered correct Explorer receipts and reconciled funding charts. The funded vault showed 50 mUSDC, and the refunded vault returned to 0 mUSDC. |
| Wallet switching | A mocked Phantom provider with live devnet position reads showed the recorded wallet’s completed LP claim and refund after reload, and cleared both when the provider switched accounts. |
| Phoenix evidence | Creator authority and append-only corrections passed local tests. Solana devnet transaction simulation accepted the vault reference and signed-Memo instruction structure without broadcasting. |
| World ID | Local mocked verifier with real SQLite tested concurrent duplicates, replays, cross-proposal and cross-environment rejection, and independent counts. Wrangler served the disabled API state locally. Real World ID proof verification remains pending RP credentials and a test or production identity. |
| Build | 35 automated tests, production build, Cloudflare dry run, and the 1,003-byte signed creation transaction check passed. |

The existing public Worker was checked and still serves the earlier build. The 17 November receipts above were read again on devnet. No new funding, claim, refund or evidence transaction was broadcast for this update. The PREDICT faucet reported its daily cap, RPC airdrops were closed, and the existing proof-of-work helper found no funded eligible faucet. Deploying the updated Worker requires authorization for the existing Cloudflare account.
