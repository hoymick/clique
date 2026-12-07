# Clique

Clique lets a community fund the opening liquidity for its own YES/NO prediction market. A creator publishes a question, settlement rules, a deadline and a funding target. Backers commit to either side. If the vault launches, those commitments set the opening price and backers can claim liquidity-provider (LP) shares. If the vault cannot launch, eligible backers can claim a refund.

[Open Clique](https://clique.hoymick240.workers.dev) · [Watch the 103-second walkthrough](https://clique.hoymick240.workers.dev/submission/) · [Inspect the devnet receipts](DEVNET-VERIFICATION.json)

## What changed during the hackathon

| Shipped December 7, 2026 | What a reviewer can check |
| --- | --- |
| [Proposal timeline, funding insights and claims](https://github.com/hoymick/clique/pull/6) | Open a proposal to inspect funding progress, the YES/NO split and dated events. Open Claims with a connected wallet to see eligible LP claims or refunds. |
| [Live and Demo switch](https://github.com/hoymick/clique/commit/f368b92e39da8bf43771a5e7520cdc3cdd4a2955) | The top-right switch selects Solana mainnet or devnet. Demo opens by default. Simulation is available separately in the footer. |
| [Ask Clique](https://github.com/hoymick/clique/pull/7) | Open the penguin on a proposal and ask how much funding remains or what its settlement rules say. The wallet handles approvals. |

## Follow the funds

The underlying PREDICT pm-AMM commitment vault pools contributions before a market exists. A creator can propose a question without personally supplying all its opening capital. Once the target and timing conditions are met, anyone can submit the launch transaction. A YES or NO commitment contributes liquidity and influences the opening price. The backer receives LP shares when claimed.

The November 17, 2026 developer run predates the hackathon. Its eight devnet transaction signatures cover two separate vaults. The walkthrough uses browser simulation. Independent user, trade-volume and fee figures are unverified.

| Funding outcome | Evidence |
| --- | --- |
| Target reached | 25 mUSDC on each side. The record includes a [market launch](https://explorer.solana.com/tx/5uyRohEpj91i7n2qHntzwSbqUWrLBbLQYuLGVAAzLaBWLSvZt3VewHNmvssecPWoLSBRD5SVTLaSWvAXA2fz1hBT?cluster=devnet) and an [LP claim](https://explorer.solana.com/tx/2MWuMyULWeMruZcyHVuJZfkua8YzivV9ARAHEbTVf3q4shnY9S3oSV6gsNmninTzsGHDuwg5XLbCzMmn8fYpqwow?cluster=devnet) with a positive LP-share balance. |
| Target missed | A separate underfunded vault exercised the [refund](https://explorer.solana.com/tx/25MXVk6LZpgc7ABgQcDwsKAyAHTQ1Xj9GJtWXE1kDHRguG5wXTHJL3qjLqcBMTJqs9Liio4Hw5NKcg5YBLQ6xDiE?cluster=devnet). The verification record includes the claimed-position check. |

## Try it in five minutes

1. Open Clique and follow **Simulation** in the footer, then select **Get started**. Propose a market using **Use Phoenix SOL question**, set the liquidity goal to **10 USDC**, and create it.
2. Commit **6 USDC on YES** and **6 on NO**. Open **Funding insights** and **Market timeline** to see the split, chart, and dated events. Try simulated support beside **Amount raised**.
3. Expand **Test the full journey**, close the window, and select **Launch market**. Close the proposal and select **Claims → Claim LP shares**. Refresh and reopen **Claims** to see the saved claim.
4. Create another proposal with a **20 USDC** goal. Commit **7 USDC**, close its funding window, and open **Claims → Claim refund**. The refund returns the 7 simulated USDC. The proposal chart shows commitments rising and then falling back to zero.
5. Open the public [funded vault](https://clique.hoymick240.workers.dev/?mode=devnet&vault=4yVYY6ogdcmLhpy7D3Gfsb6Jq9i7zWU3BxbRoDJA3PfS) and [refunded vault](https://clique.hoymick240.workers.dev/?mode=devnet&vault=3bHwi9VJMU8pSKcSofT6ysxotbuorepswsjKYyoMB3ZW) to inspect recorded devnet examples. To send new transactions, connect Phantom, Solflare, or your browser test wallet with devnet SOL and mUSDC.

In the updated build, public Timeline and Funding Insights read the proposal account and up to 500 recent Solana address-history entries. Scheduled dates, confirmed transactions and vault-derived eligibility each have their own labels. The chart uses net commitments and requires timestamped history that reconciles to both onchain sides. Legacy proposals still show current totals and any recovered events. The browser-local Activity log is independent.

Claims uses the same PREDICT launch, claim and refund instructions as proposal detail. The list is scoped to your current wallet and proposals Clique can discover. Refunds are denominated in mUSDC, and LP claims represent a share of liquidity. Browser test wallets reconnect to their stored keys. Phantom can reconnect silently when trusted. Solflare can reopen its connected account or prompt you to reconnect through the wallet picker.

## Run

Node 22+ recommended.

```sh
npm ci
npm run dev
npm run build
npm test
```

## Environments

**Simulation:** complete browser-local simulation with explicitly labelled sample markets and funds. Get started gives 1,000 demo USDC. The wallet can add more simulated funds. Propose a market, commit on YES/NO, and expand **Test the full journey** to close the demo funding window. Funded vaults can launch and contributors can claim LP shares; underfunded vaults can refund. Demo records survive refresh in localStorage. Custom demo proposals cannot be shared across devices.

**Demo — Solana devnet (default):** actual `@pm-amm/sdk` calls, not a simulated fallback. The app opens on this independent dataset. Open Simulation from the footer. `?mode=demo` opens the simulation directly. Only vaults using the `CLQ: ` name prefix and the devnet mock-USDC mint are listed. The title, funding target, deadlines, authority, commitments, launch and claim state are read from chain. Devnet topics are displayed as Community. Rules and creator evidence are stored in Solana transactions.

Implemented operations:

- Create a commitment vault (`send.createVault`)
- Commit on YES or NO (`send.vaultCommit`)
- Launch after funding closes (`send.launchVaultMarket`)
- Claim LP shares (`send.claimCommitter`)
- Claim eligible refunds (`send.refundCommit`)
- Read vaults and wallet positions; request faucet mUSDC; link to public Explorer receipts

The wallet picker offers Phantom, Solflare and a devnet-only browser test wallet. Browser test keys stay in the visitor’s browser. Clearing site data removes access to the browser test wallet.

[Open the step-by-step test wallet funding guide](https://clique.hoymick240.workers.dev/?mode=devnet&guide=funding). It walks testers through creating a wallet, requesting devnet SOL from the official faucet, claiming mUSDC in Clique and checking both balances.

## Deposit or withdraw SOL and USDC

1. Select **Demo** and create or open your devnet test wallet.
2. Open the connected wallet to see both balances. Choose **Deposit** and copy the receiving address. Each participant uses their own wallet address. On devnet, use **Get devnet SOL** to fund that address for fees and use the wallet’s test-token faucet for mUSDC.
3. Choose **Withdraw**, select the asset, enter the recipient wallet and amount, and choose **Review withdrawal**. Check the network and full address before confirming. After confirmation, open the Explorer receipt.

These controls transfer assets held in the wallet. Funds committed to a vault follow the LP claim or refund rules below.

## How are the odds and the outcome decided?

During funding, the split between YES and NO commitments sets the opening price. For example, 70 mUSDC on YES and 30 on NO implies an opening YES price of about 70%. That figure reflects what backers funded. It cannot verify an event.

At creation, the creator signs the evidence source, YES condition and NO or missing-data rule. Participants can inspect these under **Settlement rules**. The creator is responsible for checking the source at the deadline and resolving the market. Clique shows the creator’s recorded Phoenix evidence alongside the original rules. Evidence is a separate action from onchain resolution. After launch, backers can use **Claim LP shares** to receive their share of the liquidity pool. Picking the eventual winning side during funding does not itself earn a prediction payout.

## Published networks

**Mainnet** uses Phantom, real SOL and USDC. Open a shared mainnet vault by address or propose a market. Clique saves opened mainnet vaults in your browser. Use the top-right toggle to turn **Live** on for Mainnet or off for **Demo** (devnet and test funds). **Simulation** is available in the footer and runs locally in the browser. Devnet remains the default.

## Protocol semantics

Binary commitment vaults create liquidity-provider positions. YES/NO commitments determine the opening price; they do not directly mint outcome tokens. Commitments are locked during funding. Launch requires meeting the target, closing the funding window, and at least 300 seconds remaining before market expiry. Launch is permissionless and is not automatically submitted by a background keeper. If a vault cannot launch under protocol rules, eligible contributors can request a refund. The onchain program remains the final authority on eligibility.

LP value can decrease. PREDICT's USDC swap fees go to protocol / creator, not automatically to LPs. Resolution is creator-controlled; Clique does not implement an oracle or dispute mechanism. This first version ends at LP claiming; it does not provide a trading screen or LP withdrawal interface.

## Devnet configuration

- RPC: `https://api.devnet.solana.com`
- Program: `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`
- mUSDC mint: `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ`
- SDK: `@pm-amm/sdk@0.2.0`
- Faucet: `https://pm-amm-devnet.vercel.app/api/faucet`
- Test SOL: `https://faucet.solana.com/`

Confirmation uses HTTPS signature polling instead of WebSockets. No private RPC credentials are bundled.

## Validation and known limits

- TypeScript and production build checked.
- Run `npm test` for protocol and confirmation tests plus claim eligibility, wallet isolation, incomplete history, creator authority and World ID verification tests.
- Browser demo exercised through creation, commitment review, launch, LP claim and refund.
- **Live devnet lifecycle verified on 17 November 2026:** creation, YES and NO commitments, permissionless launch, LP claim and refund all confirmed successfully. [Public receipts](DEVNET-VERIFICATION.json) include postchecks for LP shares, returned funds and creator-signed settlement rules. These are developer integration transactions, not user traction.
- `scripts/devnet-smoke.cjs` uses a generated, ephemeral test key and attempts a create / commit / launch / LP-claim / refund flow. It never reads a user's wallet. Pass a funded test-only key path as the first argument; successful results write only public addresses and transaction signatures to `DEVNET-VERIFICATION.json`.

Reference: https://predict-pm-amm.dev/hackathon.md and https://predict-pm-amm.dev/llms.txt.

## Signed settlement rules

Every new Clique vault records an HTTPS outcome source, a YES condition, and a NO / missing-data fallback in a creator-signed Solana Memo instruction in the same transaction as `initializeVault`. The combined memo is limited to 450 UTF-8 bytes. Readers require the original authority signature and a matching initialize-vault instruction before displaying those rules as verified. This makes the original terms auditable; it does not enforce honest creator resolution or add an oracle. Rules from arbitrary later memos are not accepted.

`node scripts/check-rules-tx.cjs` verifies that the maximum-size question plus rules fits a signed Solana transaction (1003 bytes, under 1232). The devnet account-history lookup is bounded to 500 signatures; a vault whose original transaction cannot be reached will not accept new commitments through Clique until its rules can be verified.

## Phoenix creator evidence

Use the Phoenix SOL template to set the original rules. The creator can expand **Attach creator evidence** to record a manual SOL mark or index price with its units, a source or timestamped capture URL and the observation time in UTC. A Solana transaction signs the evidence and binds it to the proposal vault. The transaction block time is the upload time. A correction appends a new signed entry that references the earlier one.

Phoenix documents [live mark-price snapshots and market data](https://www.phoenix.trade/learn/trade-perps-with-api). Clique uses a manual record where an exact historical mark or index observation at expiry is needed. A live Phoenix quote does not substantiate an earlier observation. Open the timestamped capture and compare its time and price type with the original signed rules. Publishing evidence does not execute a resolution transaction. Simulation stores clearly marked local evidence.

## World ID verified support

World ID support is optional and works independently of a Solana wallet and vault funding. Clique requests World ID 4.0 Proof of Human, checks it with the Developer Portal on the Worker, and binds the action and signal to the Solana devnet proposal and World ID environment. Proofs are passed transiently from IDKit to the Worker and then to the verifier. Only a proposal-scoped hash of a verified nullifier is retained. A SQLite unique key in the proposal's Durable Object makes duplicate writes atomic. Simulator and browser-local support counts are labelled separately.

1. In the [World Developer Portal](https://developer.world.org), create an app and enable World ID 4.0 relying-party registration. Obtain its App ID, RP ID and RP signing key. Use the same IDs throughout an environment. Configure the app for the Clique origin if the portal requests an origin.
2. For a local World ID simulator trial, put `WORLD_ID_APP_ID`, `WORLD_ID_RP_ID`, `WORLD_ID_RP_SIGNING_KEY`, and `WORLD_ID_ENVIRONMENT=staging` in a local, ignored `.dev.vars`. Run `npm run build` and `npx wrangler dev` so the frontend and API share an origin. Open a devnet proposal and use the [World ID simulator](https://simulator.worldcoin.org/) for a World ID 4.0 Proof of Human. When support is unconfigured, the main app and devnet claims remain usable.
3. For a production World ID rollout on the devnet app, use the production-enabled RP registration and set `WORLD_ID_ENVIRONMENT` to `production`. Supply the four values with Cloudflare Worker secrets or variables. Use `npx wrangler secret put WORLD_ID_RP_SIGNING_KEY` for the signing key and never put it in frontend or Vite variables. Deploy this repository with Wrangler to register the SQLite Durable Object.
4. Test with a real Proof of Human credential. Repeat support on the same proposal and verify the count remains unchanged. Then support another proposal and verify its count increments. This account-backed check remains pending.

Official references: [IDKit integration](https://docs.world.org/world-id/idkit/integrate), [Proof of Human credential](https://docs.world.org/world-id/idkit/credentials), [Verify API](https://docs.world.org/api-reference/developer-portal/verify).

## License

Application source is MIT licensed. Bundled Lilita One and Nunito retain their SIL Open Font Licenses in `public/fonts/LilitaOne-OFL.txt` and `public/fonts/Nunito-OFL.txt`. Earlier Geist assets retain their license in `public/fonts/OFL.txt`. The optional proof-of-work funding helper is a minimal port of the MIT-licensed [Ellipsis Labs faucet CLI](https://github.com/jarry-xiao/proof-of-work-faucet); it uses only explicitly generated test keys.

## Walkthrough media

A refreshed 103-second, 1080p product walkthrough is available on the judge page. It uses actual interface captures, captions and original synthesized ambient audio, and explicitly labels simulated activity. To regenerate from the captures, run `python scripts/render-demo.py --font-root /usr/share/fonts/truetype/dejavu --work-dir /tmp/clique-video`; Pillow, NumPy and ffmpeg are required. The interface walkthrough is simulated; separately verified live devnet transactions are linked from the judge guide.

## Dependency review — 17 November 2026

See [DEPENDENCY-REVIEW.md](docs/DEPENDENCY-REVIEW.md). The UUID override uses the patched CommonJS-compatible 11.x release. Nine transitive audit findings remain; this testnet release is not a mainnet security assessment.

## Submission packet

[Ready-to-paste submission fields](docs/SUBMISSION-FIELDS.md) and [final verification status](docs/FINAL-VERIFICATION.md). The integration test requests builder funding and reuses existing mUSDC when a funded test key is supplied, avoiding unnecessary faucet claims.

## Cloudflare hosting

See [Cloudflare setup](docs/CLOUDFLARE.md) for Workers & Pages deployment from this repository or `npm run deploy:cloudflare` from an authenticated CLI.

## Ask Clique

Tap the penguin on the home page or in an open proposal. Drag it to move it. The browser remembers its position, and arrow keys can move it while focused. Choose a proposal from the chat menu or open a proposal for its loaded settlement rules.

Funding, commitment splits and deadlines come from the market view. Rule explanations and other supported questions use Cloudflare Workers AI, with a shared daily limit of 100 model calls. The app sends the typed question and selected market’s public snapshot for AI answers. It reads your connected commitment locally for personal claim questions. Chat can explain market data while wallet controls handle transaction approvals.

## Share, save and follow

- Share a question through a network-specific link. Custom demo proposals stay in their originating browser; use devnet for cross-device funding.
- Choose **Share on Discord** to copy the market link and open Discord. Paste the link into a channel or direct message.
- Watchlist stores up to 100 questions per network in this browser. Saving never commits funds.
- Activity stores up to 200 actions made here, filtered by network and connected wallet. Onchain entries require confirmed transaction signatures and link to Explorer. Simulated activity is labelled.
- Mobile navigation, accessible focus indicators, responsive dialogs and reduced-motion support are included.

Clearing site data clears local watchlists and activity. Past or external wallet transactions are not imported.
