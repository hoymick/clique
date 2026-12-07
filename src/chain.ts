import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  VersionedTransaction,
  TransactionInstruction,
  ComputeBudgetProgram,
  SystemProgram,
  NONCE_ACCOUNT_LENGTH,
} from "@solana/web3.js";
import { AnchorProvider } from "@anchor-lang/core";
import { createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { installHttpConfirmation } from "./confirmation.mjs";
import { PmAmmClient } from "@pm-amm/sdk";
import { Buffer } from "buffer";
import { encodeRules } from "./rules.mjs";
import { encodeEvidence } from "./evidence.mjs";
import { proposalHistory } from "./chain-history";
import type { EvidenceInput, Market, Position, Proposal, Rules } from "./types";
type Network = "devnet" | "mainnet";
type ExternalProvider = {
  isPhantom?: boolean;
  isSolflare?: boolean;
  publicKey?: { toString(): string };
  connect(options?: { onlyIfTrusted: boolean }): Promise<{ publicKey: { toString(): string } } | void>;
  signTransaction<T extends Transaction | VersionedTransaction>(
    tx: T,
  ): Promise<T>;
  on?(event: string, listener: () => void): void;
  removeListener?(event: string, listener: () => void): void;
};
function createChain(network: Network) {
  const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
  const rulesCache = new Map<string, Rules>();
  const RPC =
    network === "mainnet"
      ? "https://solana-rpc.publicnode.com"
      : "https://api.devnet.solana.com";
  const PROGRAM = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
  const MINT = new PublicKey(
    network === "mainnet"
      ? "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
      : "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ",
  );
  const connection = new Connection(RPC, {
    commitment: "confirmed",
    confirmTransactionInitialTimeout: 45000,
    disableRetryOnRateLimit: true,
    fetch: (url, options) =>
      fetch(url, { ...options, signal: AbortSignal.timeout(20000) }),
  });
  installHttpConfirmation(connection);
  const readHistory = proposalHistory(connection, PROGRAM, MEMO);
  function wallet(kp: Keypair) {
    const sign = <T extends Transaction | VersionedTransaction>(tx: T): T => {
      if (tx instanceof VersionedTransaction) tx.sign([kp]);
      else tx.partialSign(kp);
      return tx;
    };
    return {
      publicKey: kp.publicKey,
      payer: kp,
      signTransaction: async <T extends Transaction | VersionedTransaction>(
        tx: T,
      ) => sign(tx),
      signAllTransactions: async <T extends Transaction | VersionedTransaction>(
        txs: T[],
      ) => txs.map(sign),
    };
  }
  let connectAttempt = 0;
  let session: {
    client: PmAmmClient;
    publicKey: PublicKey;
    cleanup?: () => void;
  } | null = null;
  const reader = PmAmmClient.readOnly(connection, PROGRAM, MINT);
  const explorer = (address: string, tx = false) =>
    `https://explorer.solana.com/${tx ? "tx" : "address"}/${address}${network === "devnet" ? "?cluster=devnet" : ""}`;
  function connectTestWallet(create = true) {
    if (network !== "devnet")
      throw new Error("Browser test wallets cannot connect to mainnet.");
    let kp: Keypair;
    const saved = localStorage.getItem("clique-devnet-wallet-v1");
    if (saved) {
      try {
        kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(saved)));
      } catch {
        throw new Error(
          "Saved test wallet could not be read. Clear Clique site data to create a new one.",
        );
      }
    } else {
      if (!create) throw new Error("No saved browser test wallet.");
      kp = Keypair.generate();
      localStorage.setItem(
        "clique-devnet-wallet-v1",
        JSON.stringify([...kp.secretKey]),
      );
    }
    disconnectTestWallet();
    session = {
      client: PmAmmClient.fromProvider(
        new AnchorProvider(connection, wallet(kp), { commitment: "confirmed" }),
        PROGRAM,
        MINT,
      ),
      publicKey: kp.publicKey,
    };
    return kp.publicKey.toBase58();
  }
  async function replaceInvalidTestWallet() {
    const current = active();
    if (network !== "devnet") throw new Error("Recovery requires devnet.");
    const info = await connection.getAccountInfo(current.publicKey, "confirmed");
    if (!info || info.owner.equals(SystemProgram.programId) && (info.data.length === 0 ||
        info.data.length === NONCE_ACCOUNT_LENGTH && info.data.readUInt32LE(4) === 1))
      throw new Error("This wallet can receive devnet SOL. Fund it and retry.");
    if (current !== session) throw new Error("Reconnect your test wallet and retry.");
    const key = "clique-devnet-wallet-v1";
    const saved = localStorage.getItem(key);
    if (!saved || !Keypair.fromSecretKey(Uint8Array.from(JSON.parse(saved))).publicKey.equals(current.publicKey))
      throw new Error("Reconnect your browser test wallet to create a replacement.");
    localStorage.setItem(key + "-archived-" + current.publicKey.toBase58(), saved);
    localStorage.setItem(key, JSON.stringify([...Keypair.generate().secretKey]));
    return connectTestWallet();
  }
  async function connectExternalWallet(onChange: () => void = () => {}, brand: "Phantom" | "Solflare" = "Phantom", trusted = false) {
    const wallets = window as unknown as {
      phantom?: { solana?: ExternalProvider };
      solflare?: ExternalProvider;
    };
    const provider = brand === "Solflare" ? wallets.solflare : wallets.phantom?.solana;
    if (!provider || (brand === "Phantom" ? !provider.isPhantom : !provider.isSolflare))
      throw new Error(`Open Clique in the ${brand} wallet browser or install its browser extension, then reconnect.`);
    const attempt = ++connectAttempt;
    if (trusted && brand === "Solflare" && !provider.publicKey) throw new Error("Reconnect Solflare to continue.");
    const response = trusted && provider.publicKey ? undefined : await provider.connect(trusted ? { onlyIfTrusted: true } : undefined);
    if (attempt !== connectAttempt) throw new Error("Wallet connection was superseded.");
    const account = provider.publicKey ?? response?.publicKey;
    if (!account) throw new Error(`${brand} did not return a connected account.`);
    const publicKey = new PublicKey(account.toString());
    disconnectTestWallet();
    const invalidate = () => {
      if (session?.publicKey !== publicKey) return;
      disconnectTestWallet();
      onChange();
    };
    const check = () => {
      if (session?.publicKey !== publicKey) throw new Error("Wallet changed. Reconnect before signing.");
      if (
        !provider.publicKey ||
        provider.publicKey.toString() !== publicKey.toBase58()
      )
        throw new Error("Wallet account changed. Reconnect before signing.");
    };
    const checkNetwork = async () => {
      const expected =
        network === "mainnet"
          ? "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d"
          : "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
      if ((await connection.getGenesisHash()) !== expected)
        throw new Error(
          "RPC network does not match the selected network. Signing stopped.",
        );
    };
    const externalWallet = {
      publicKey,
      signTransaction: async <T extends Transaction | VersionedTransaction>(
        tx: T,
      ): Promise<T> => {
        check();
        await checkNetwork();
        const signed = await provider.signTransaction(tx);
        check();
        return signed;
      },
      signAllTransactions: async <T extends Transaction | VersionedTransaction>(
        txs: T[],
      ): Promise<T[]> => {
        const signed: T[] = [];
        for (const tx of txs) {
          check();
          await checkNetwork();
          signed.push(await provider.signTransaction(tx));
          check();
        }
        return signed;
      },
    };
    provider.on?.("accountChanged", invalidate);
    provider.on?.("disconnect", invalidate);
    session = {
      publicKey,
      client: PmAmmClient.fromProvider(
        new AnchorProvider(connection, externalWallet, {
          commitment: "confirmed",
        }),
        PROGRAM,
        MINT,
      ),
      cleanup: () => {
        provider.removeListener?.("accountChanged", invalidate);
        provider.removeListener?.("disconnect", invalidate);
      },
    };
    return publicKey.toBase58();
  }
  function disconnectTestWallet() {
    connectAttempt++;
    session?.cleanup?.();
    session = null;
  }
  function active() {
    if (!session)
      throw new Error("Connect your wallet on the selected network first.");
    return session;
  }
  async function balances() {
    const { publicKey } = active();
    const [sol, usdc] = await Promise.all([
      connection.getBalance(publicKey),
      connection
        .getTokenAccountBalance(getAssociatedTokenAddressSync(MINT, publicKey))
        .then((r) => r.value.uiAmount || 0)
        .catch((e) => {
          if (String(e).includes("could not find account")) return 0;
          throw e;
        }),
    ]);
    return { sol: sol / 1e9, usdc };
  }
  function reviewWithdrawal(asset: "SOL" | "USDC", amount: string, address: string) {
    const decimals = asset === "SOL" ? 9 : 6;
    const parts = amount.trim().split(".");
    if (!/^\d{1,20}(?:\.\d+)?$/.test(amount.trim()) || (parts[1]?.length || 0) > decimals)
      throw new Error(`Enter a positive amount with at most ${decimals} decimal places.`);
    const units = BigInt(parts[0] + (parts[1] || "").padEnd(decimals, "0"));
    if (units <= 0n || units > 18446744073709551615n) throw new Error("Enter a valid withdrawal amount.");
    const sender = active().publicKey;
    let recipient: PublicKey;
    try { recipient = new PublicKey(address.trim()); }
    catch { throw new Error("Enter a valid Solana wallet address."); }
    if (!PublicKey.isOnCurve(recipient.toBytes()) || recipient.equals(sender))
      throw new Error("Enter another wallet’s public address.");
    return { asset, units, recipient, sender };
  }
  async function withdraw(asset: "SOL" | "USDC", amount: string, address: string, expectedSender: string) {
    const current = active();
    const {units, recipient, sender} = reviewWithdrawal(asset, amount, address);
    if (sender.toBase58() !== expectedSender) throw new Error("Wallet changed. Review again.");
    const account = await connection.getAccountInfo(recipient, "confirmed");
    if (account && (!account.owner.equals(SystemProgram.programId) || account.data.length || account.executable))
      throw new Error("Use the recipient’s wallet address, not a token or program account.");
    if (current !== session) throw new Error("Wallet changed. Review again.");
    if (asset === "SOL")
      return current.client.sendIxs([SystemProgram.transfer({fromPubkey:sender,toPubkey:recipient,lamports:units})]);
    const destination = getAssociatedTokenAddressSync(MINT, recipient);
    return current.client.sendIxs([
      createAssociatedTokenAccountIdempotentInstruction(sender, destination, recipient, MINT),
      createTransferCheckedInstruction(getAssociatedTokenAddressSync(MINT,sender), MINT, destination, sender, units, 6),
    ]);
  }
  async function faucet() {
    if (network !== "devnet")
      throw new Error("There is no mainnet faucet. Mainnet uses real USDC.");
    const { publicKey } = active();
    const r = await fetch("https://pm-amm-devnet.vercel.app/api/faucet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        wallet: publicKey.toBase58(),
      }),
      signal: AbortSignal.timeout(30000),
    });
    const b = await r.json();
    if (!r.ok || !b.ok)
      throw new Error(b.error || "The faucet is unavailable. Try again later.");
    if (b.signature) {
      const confirmation = await connection.confirmTransaction(
        b.signature,
        "confirmed",
      );
      if (confirmation.value.err)
        throw new Error(
          "Test-fund transaction failed. Check its receipt: " +
            explorer(b.signature, true),
        );
    }
    return { signature: b.signature, amount: b.amount };
  }
  const decode = (n: number[]) =>
    new TextDecoder().decode(Uint8Array.from(n)).replace(/\0/g, "").trim();
  const savedVaultsKey = `clique-${network}-saved-vaults-v1`;
  function savedVaults(): string[] {
    try {
      const ids = JSON.parse(localStorage.getItem(savedVaultsKey) || "[]");
      return Array.isArray(ids)
        ? ids.filter((id): id is string => typeof id === "string").slice(0, 20)
        : [];
    } catch {
      return [];
    }
  }
  function rememberVault(id: string) {
    localStorage.setItem(
      savedVaultsKey,
      JSON.stringify(
        [id, ...savedVaults().filter((x) => x !== id)].slice(0, 20),
      ),
    );
  }
  async function fetchVaults(extraAddress?: string): Promise<Market[]> {
    let all;
    if (network === "mainnet") {
      const ids = [
        ...new Set([...(extraAddress ? [extraAddress] : []), ...savedVaults()]),
      ].slice(0, 20);
      all = await Promise.all(
        ids.map(async (id) => {
          const publicKey = new PublicKey(id);
          const account = await reader.fetchVault(publicKey);
          if (
            !account ||
            !account.collateralMint.equals(MINT) ||
            !decode(account.name).startsWith("CLQ: ")
          ) {
            if (id === extraAddress)
              throw new Error(
                "This address is not a Clique mainnet USDC vault. Check the network and vault address.",
              );
            return null;
          }
          return { publicKey, account };
        }),
      );
      all = all.filter((row) => row !== null);
      if (extraAddress) rememberVault(extraAddress);
    } else {
      all = await reader.fetchAllVaults();
      if (extraAddress && !all.some(row=>row.publicKey.toBase58() === extraAddress)) {
        const publicKey = new PublicKey(extraAddress);
        const account = await reader.fetchVault(publicKey);
        if (!account || !account.collateralMint.equals(MINT) || !decode(account.name).startsWith('CLQ: '))
          throw new Error('This address is not a Clique devnet mUSDC vault. Check the network and vault address.');
        all = [{publicKey,account},...all];
      }
    }
    return all
      .filter(
        (x) =>
          x.account.collateralMint.equals(MINT) &&
          decode(x.account.name).startsWith("CLQ: "),
      )
      .map(({ publicKey, account: a }) => ({
        id: publicKey.toBase58(),
        title: decode(a.name).slice(5),
        category: "Community",
        description: `A community-funded prediction market on Solana ${network}. Commitments set the opening YES / NO price and become liquidity-provider shares if the market launches.`,
        creator:
          a.authority.toBase58().slice(0, 4) +
          "…" +
          a.authority.toBase58().slice(-4),
        authority: a.authority.toBase58(),
        commitEnd: a.commitEndTs.toNumber() * 1000,
        marketEnd: a.marketEndTs.toNumber() * 1000,
        yes: a.yesTotal.toNumber() / 1e6,
        no: a.noTotal.toNumber() / 1e6,
        target: a.minTotal.toNumber() / 1e6,
        backers: a.commitCount,
        launched: a.launched,
        marketAddress: a.launched ? a.market.toBase58() : undefined,
        rules: rulesCache.get(publicKey.toBase58()),
        demo: false,
      }));
  }
  async function fetchPositions(ids: string[], owner: string): Promise<{ positions: Record<string, Position>; incomplete: boolean }> {
    const publicKey = new PublicKey(owner);
    const positions: Record<string, Position> = {};
    let incomplete = false;
    for (let index = 0; index < ids.length; index += 100) {
      const batch = ids.slice(index, index + 100);
      try {
        const accounts = await reader.program.account.commitPosition.fetchMultiple(
          batch.map(id => reader.commitPosition(new PublicKey(id), publicKey)), "confirmed",
        );
        accounts.forEach((p, i) => {
          if (p && p.owner.equals(publicKey) && p.vault.equals(new PublicKey(batch[i]))) {
            positions[batch[i]] = {
              yes: p.yesAmount.toNumber() / 1e6, no: p.noAmount.toNumber() / 1e6, claimed: p.claimed,
            };
          }
        });
      } catch {
        incomplete = true;
      }
    }
    return { positions, incomplete };
  }

  async function createProposal(p: Proposal) {
    const { client, publicKey } = active();
    if (network === "devnet") {
      const payer = await connection.getAccountInfo(publicKey, "confirmed");
      if (!payer || payer.lamports === 0)
        throw new Error("This wallet needs devnet SOL for fees and vault creation. Fund the wallet below, then retry.");
      let eligible = payer.owner.equals(SystemProgram.programId) && payer.data.length === 0;
      if (payer.owner.equals(SystemProgram.programId) && payer.data.length === NONCE_ACCOUNT_LENGTH) {
        eligible = payer.data.readUInt32LE(4) === 1;
      }
      if (!eligible)
        throw new Error("This address cannot pay Solana fees. Switch to a devnet Phantom wallet below and retry.");
    }
    const id = Keypair.generate().publicKey.toBuffer().readUIntLE(0, 6);
    const vault = client.vaultPda(id);
    const ix = await client.ix.initializeVault({
      authority: publicKey,
      vaultId: id,
      name: "CLQ: " + p.title.trim(),
      commitDurationSecs: Math.round(p.commitHours * 3600),
      marketDurationSecs: Math.round(p.marketHours * 3600),
      minTotal: Math.round(p.target * 1e6),
    });
    const memo = new TransactionInstruction({
      programId: MEMO,
      keys: [{ pubkey: publicKey, isSigner: true, isWritable: false }],
      data: Buffer.from(encodeRules(p.rules)),
    });
    const signature = await client.sendIxs([
      ComputeBudgetProgram.setComputeUnitLimit({ units: 250000 }),
      ix,
      memo,
    ]);
    rulesCache.set(vault.toBase58(), { ...p.rules, signature });
    if (network === "mainnet") {
      try {
        rememberVault(vault.toBase58());
      } catch {
        /* A confirmed transaction must still return its receipt if storage is full. */
      }
    }
    return { vaultPda: vault.toBase58(), signature };
  }
  async function fetchHistory(id: string, authority: string) {
    const history = await readHistory(id, authority);
    if (history.rules) rulesCache.set(id, history.rules);
    return { ...history, rules: history.rules ?? rulesCache.get(id) ?? null };
  }

  async function fetchClaimReceipt(market: Market, owner: string, type: "claim" | "refund") {
    if (!market.authority || !owner) return undefined;
    const position = reader.commitPosition(new PublicKey(market.id), new PublicKey(owner));
    const history = await readHistory(market.id, market.authority, position);
    return history.events.reverse().find(event => event.kind === type && event.position === position.toBase58())?.signature;
  }

  async function readOutcome(vault: string, market: string) {
    const marketAddress = new PublicKey(market);
    const proposal = await reader.fetchVault(new PublicKey(vault));
    if (!proposal?.launched || !proposal.market.equals(marketAddress)) return null;
    const account = await reader.fetchMarket(marketAddress);
    if (!account) return null;
    return {
      expiry: account.endTs.toNumber() * 1000,
      winner: !account.resolved ? null : account.winningSide === 0 ? "YES" as const : "NO" as const,
    };
  }

  async function publishEvidence(id: string, input: EvidenceInput) {
    const current = active();
    const vault = new PublicKey(id);
    const account = await reader.fetchVault(vault);
    if (!account || !account.authority.equals(current.publicKey) || current !== session) {
      throw new Error("Only the proposal authority can publish creator evidence.");
    }
    if (input.observedAt > Date.now()) throw new Error("The observation time cannot be in the future.");
    const memo = new TransactionInstruction({
      programId: MEMO,
      keys: [{ pubkey: current.publicKey, isSigner: true, isWritable: false }],
      data: Buffer.from(encodeEvidence(id, input)),
    });
    // A zero-lamport instruction references the vault in RPC address history.
    return current.client.sendIxs([SystemProgram.transfer({
      fromPubkey: current.publicKey, toPubkey: vault, lamports: 0,
    }), memo]);
  }

  async function commit(id: string, side: "yes" | "no", amount: number) {
    return active().client.send.vaultCommit(new PublicKey(id), side, amount);
  }
  async function launch(id: string) {
    return active().client.send.launchVaultMarket(new PublicKey(id));
  }
  async function refund(id: string) {
    return active().client.send.refundCommit(new PublicKey(id));
  }
  async function claim(id: string, market: string) {
    return active().client.send.claimCommitter(
      new PublicKey(id),
      new PublicKey(market),
    );
  }
  function readableError(e: unknown) {
    const s = e instanceof Error ? e.message : String(e);
    if (/reject|denied|declined|cancelled|canceled|4001/i.test(s)) return "Wallet approval was cancelled. You can try again.";
    if (/Confirmation timed out|Transaction expired/.test(s)) return s;
    if (/429|rate.limit/i.test(s))
      return `Solana ${network} is busy. Wait a moment, then refresh. Your funds have not been simulated.`;
    if (/Failed to fetch|fetch failed|NetworkError|timeout/i.test(s))
      return `Could not reach Solana ${network}. Check your connection and try again. Demo mode remains available.`;
    if (/insufficient.*lamport|insufficient.*fund|0x1\b/i.test(s))
      return network === "mainnet"
        ? "Your wallet needs mainnet SOL for fees and real USDC for commitments."
        : "Your test wallet needs devnet SOL or mUSDC. Use Get test funds, then try again.";
    return s.slice(0, 240);
  }

  return {
    network,
    collateralMint: MINT.toBase58(),
    replaceInvalidTestWallet,
    connectExternalWallet,
    connectTestWallet,
    disconnectTestWallet,
    balances,
    reviewWithdrawal,
    withdraw,
    faucet,
    fetchVaults,
    fetchPositions,
    createProposal,
    fetchHistory,
    fetchClaimReceipt,
    readOutcome,
    publishEvidence,
    commit,
    launch,
    refund,
    claim,
    explorer,
    readableError,
  };
}
const clients = {
  devnet: createChain("devnet"),
  mainnet: createChain("mainnet"),
};
export function forNetwork(network: Network) {
  return clients[network];
}
