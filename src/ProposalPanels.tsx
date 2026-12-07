import { useEffect, useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import { claimFor, fundingSeries } from "./proposal-state.mjs";
import { progress, vaultState } from "./model.mjs";
import { isPhoenixRules, normalizeEvidence } from "./evidence.mjs";
import type { Market, Mode, Position, ProposalHistory, Rules, EvidenceInput } from "./types";

const number = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 6 });
const utc = (time: number | null) => time === null ? "Time unavailable" : new Date(time).toISOString().slice(0, 19).replace("T", " ") + " UTC";
type Explorer = (signature: string) => string;
type HistoryProps = { market: Market; history: ProposalHistory | null; loading: boolean };
const eventLabels = { create: "Proposal created", commit: "Commitment", launch: "Market launched", claim: "LP shares claimed", refund: "Refund claimed" };

function ReceiptLink({ signature, explorer }: { signature: string; explorer: Explorer }) {
  return <a href={explorer(signature)} target="_blank" rel="noreferrer">Explorer receipt <ExternalLink size={12} /></a>;
}

export function MarketTimeline({ market, history, loading, now, token, explorer }: HistoryProps & { now: number; token: string; explorer: Explorer }) {
  const events = market.demo ? market.events ?? [] : history?.events ?? [];
  const state = vaultState(market, now);
  const chronological = [
    ...events.map((event, index) => ({
      id: index,
      at: event.at,
      label: event.kind === "commit" ? `${event.side?.toUpperCase() ?? ""} commitment${event.units ? ` · ${number(event.units / 1e6)} ${token}` : ""}` : eventLabels[event.kind],
      status: market.demo ? "Simulated event" : "Confirmed transaction",
      signature: event.signature,
    })),
    { id: -1, at: market.commitEnd, label: "Funding deadline", status: market.demo ? "Simulation schedule" : "Scheduled deadline", signature: undefined },
  ].sort((a, b) => (a.at ?? -Infinity) - (b.at ?? -Infinity));
  const missingCreation = !events.some(event => event.kind === "create");
  const missingLaunch = market.launched && !events.some(event => event.kind === "launch");
  const positionState = market.launched ? "LP shares available to eligible backers" : state === "refundable"
    ? "Refunds available to eligible backers" : state === "ready" ? "Ready to launch" : "Funding open";
  const phaseTime = market.launched
    ? events.find(event => event.kind === "launch")?.at
    : state === "refundable"
      ? (market.demo || history?.complete) && market.yes + market.no < market.target && !events.some(event => event.kind === "refund")
        ? market.commitEnd : undefined
      : undefined;
  return <section className="proposal-panel">
    <h3>Market timeline</h3>
    {loading && <p role="status">Checking proposal history…</p>}
    {missingCreation && <p>Creation history unavailable{market.rules?.signature && <> · <ReceiptLink signature={market.rules.signature} explorer={explorer} /></>}.</p>}
    <ol className="timeline-list">
      {chronological.map(event => <li key={event.id}>
        <strong>{event.label}</strong>
        <small>{event.status} · {utc(event.at)}</small>
        {event.signature && <ReceiptLink signature={event.signature} explorer={explorer} />}
      </li>)}
      {missingLaunch && <li><strong>Market launched</strong><small>Vault state · launch time and receipt unavailable</small></li>}
      <li><strong>{positionState}</strong><small>{market.demo ? "Simulated vault state" : "Derived from vault state"}{phaseTime != null ? ` · from ${utc(phaseTime)}` : ""}</small></li>
    </ol>
    {!market.demo && !loading && history?.complete !== true && <p>Some transaction history is unavailable. Current eligibility is based on the vault.</p>}
  </section>;
}

export function FundingInsights({ market, history, loading, token }: HistoryProps & { token: string }) {
  const total = market.yes + market.no;
  const points = useMemo(() => fundingSeries(market, market.demo ? market.events ?? [] : history?.events ?? [],
    market.demo ? !!market.events?.some(event => event.kind === "create") : history?.complete === true), [market, history]);
  const amount = (value: number) => `${number(value)} ${token}`;
  const percent = (value: number) => total ? ` · ${(100 * value / total).toFixed(1)}%` : "";
  const start = points[0]?.at;
  const end = points.at(-1)?.at;
  const max = Math.max(1, ...points.map(point => point.total));
  const path = points.map((point, index) => {
    const x = start === end ? 150 : 12 + (point.at - start) / (end! - start) * 276;
    const y = 102 - point.total / max * 88;
    return index ? `H ${x} V ${y}` : `M ${x} ${y}`;
  }).join(" ");
  return <section className="proposal-panel">
    <h3>Funding insights</h3>
    <p>{market.demo ? "Simulated balances in this browser." : token === "mUSDC" ? "Solana devnet test balances." : "Solana mainnet USDC."} Totals reflect any refunds already returned.</p>
    <dl className="proposal-metrics">
      <div><dt>Target</dt><dd>{amount(market.target)}</dd></div>
      <div><dt>Total committed</dt><dd>{amount(total)}</dd></div>
      <div><dt>Still needed</dt><dd>{amount(Math.max(0, market.target - total))}</dd></div>
      <div><dt>YES committed</dt><dd>{amount(market.yes)}{percent(market.yes)}</dd></div>
      <div><dt>NO committed</dt><dd>{amount(market.no)}{percent(market.no)}</dd></div>
    </dl>
    <div className="progress" aria-label="Funding goal" role="progressbar" aria-valuenow={Math.round(progress(market))}><div style={{ width: progress(market) + "%" }}/></div>
    {!!points.length ? <figure className="funding-chart">
      <figcaption>Cumulative net commitments ({token})</figcaption>
      <svg viewBox="0 0 300 114" role="img" aria-label={`Commitments from 0 to ${amount(total)}. Peak ${amount(Math.max(...points.map(point => point.total)))}.`}>
        <path d="M12 12V102H288" className="chart-axis"/>
        <path d={path} className="chart-line"/>
      </svg>
      <div className="chart-times"><small>{utc(start!)}</small><small>{utc(end!)}</small></div>
      <details><summary>View chart data</summary><ul>{points.map((point, i) => <li key={i}>{utc(point.at)} · {amount(point.total)}</li>)}</ul></details>
    </figure> : <p>{loading ? "Checking timestamped commitments…" : "A funding chart appears when timestamped commitments are available and match the vault totals."}</p>}
  </section>;
}

function ClaimedReceipt({ market, owner, type, signature, findReceipt, explorer }: {
  market: Market; owner: string; type: "claim" | "refund"; signature?: string;
  findReceipt: (market: Market, owner: string, type: "claim" | "refund") => Promise<string | undefined>; explorer: Explorer;
}) {
  const [confirmed, setConfirmed] = useState<string>();
  useEffect(() => {
    if (!owner || signature) return;
    let active = true;
    findReceipt(market, owner, type).then(result => {
      if (active) setConfirmed(result);
    }).catch(() => {});
    return () => { active = false; };
  }, [market.id, owner, signature, type, findReceipt]);
  const receipt = signature ?? confirmed;
  return receipt ? <ReceiptLink signature={receipt} explorer={explorer}/> : null;
}

export function ClaimsCenter({ markets, positions, connected, owner, now, mode, token, busy, status, error, connect, refresh, open, act, receiptFor, findReceipt, explorer }: {
  markets: Market[]; positions: Record<string, Position>; connected: boolean; owner: string; now: number;
  mode: Mode; token: string; busy: string; status: string; error: string; connect: () => void; refresh: () => void;
  open: (market: Market) => void; act: (type: "claim" | "refund", market: Market) => void;
  receiptFor: (market: Market, type: "claim" | "refund") => string | undefined;
  findReceipt: (market: Market, owner: string, type: "claim" | "refund") => Promise<string | undefined>; explorer: Explorer;
}) {
  const rows = connected ? markets.flatMap(market => {
    const position = mode === "demo" ? market.positions?.you : positions[market.id];
    const claim = claimFor(market, position, now);
    return position && claim ? [{ market, claim, position }] : [];
  }).sort((a, b) => Number(a.claim.claimed) - Number(b.claim.claimed)) : [];
  return <section className="claims-center" aria-label="Claims center">
    <div className="section-heading"><div><h2>Claims</h2><p>{mode === "demo" ? "Simulation claims in this browser." : `LP shares and refunds for your wallet across ${mode === "mainnet" ? "saved mainnet vaults" : "discovered devnet proposals"}.`}</p></div>
      {connected && mode !== "demo" && <button className="button secondary" onClick={refresh} disabled={!!busy}>Refresh claims</button>}
    </div>
    {!connected ? <button className="button primary" onClick={connect} disabled={!!busy}>Connect wallet to view claims</button> : <>
      {(status || busy) && <p role="status">{busy || status}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {!rows.length && !status && <p>No LP shares or refunds are available for this wallet yet.</p>}
      <ul className="claim-list">{rows.map(({ market, claim, position }) => {
        const signature = receiptFor(market, claim.type);
        const share = market.yes + market.no > 0 ? Math.min(100, 100 * (position.yes + position.no) / (market.yes + market.no)) : 0;
        return <li key={owner + market.id}>
          <div>
            <button className="activity-title" onClick={() => open(market)} disabled={!!busy}>{market.title}</button>
            <strong>{claim.type === "claim" ? "LP shares" : "Refund"}{claim.claimed ? " · Claimed" : ""}</strong>
            <p>{claim.claimed && claim.type === "refund" ? "Your commitment was returned." : claim.reason}</p>
            <small>{claim.type === "refund" ? `${number(claim.amount!)} ${token}` : `LP shares · ${share.toLocaleString("en-US", { maximumSignificantDigits: 4 })}% of launch liquidity (estimated)`}</small>
          </div>
          {claim.claimed ? mode !== "demo" && <ClaimedReceipt market={market} owner={owner} type={claim.type}
              signature={signature} findReceipt={findReceipt} explorer={explorer}/>
            : <button className="button primary" disabled={!!busy} onClick={() => act(claim.type, market)}>
              {claim.type === "claim" ? "Claim LP shares" : "Claim refund"}
            </button>}
        </li>;
      })}</ul>
    </>}
  </section>;
}

function EvidenceForm({ busy, publish, corrections }: { busy: boolean; publish: (input: EvidenceInput) => Promise<void>; corrections: { signature: string; label: string }[] }) {
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  return <form onSubmit={async event => {
    event.preventDefault();
    setError("");
    setSaved(false);
    const form = event.currentTarget;
    const values = new FormData(form);
    const time = String(values.get("observed") ?? "");
    const input = normalizeEvidence({
      market: "Phoenix SOL", priceType: values.get("type"), value: values.get("value"), quote: values.get("quote"),
      source: values.get("source"), observedAt: time ? Date.parse(time + "Z") : NaN, corrects: values.get("corrects") || undefined,
    });
    if (!input || input.observedAt > Date.now()) {
      setError("Enter a positive price, an HTTPS source and a valid observation time in UTC.");
      return;
    }
    try {
      await publish(input as EvidenceInput);
      form.reset();
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Evidence could not be published.");
    }
  }}>
    <div className="evidence-grid">
      <label className="field">Market<input value="Phoenix SOL" readOnly /></label>
      <label className="field">Price type<select name="type"><option value="mark">Mark</option><option value="index">Index</option></select></label>
      <label className="field">Observed price<input name="value" inputMode="decimal" required /></label>
      <label className="field">Quote currency<select name="quote"><option>USD</option><option>USDC</option></select></label>
    </div>
    <label className="field">Observation time (UTC)<input type="datetime-local" name="observed" step="1" required /></label>
    <label className="field">Source or timestamped capture URL<input type="url" name="source" placeholder="https://" required /></label>
    {corrections.length > 0 && <label className="field">Corrects an earlier entry<select name="corrects"><option value="">New observation</option>
      {corrections.map(item => <option key={item.signature} value={item.signature}>{item.label}</option>)}
    </select></label>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {saved && <p role="status">Evidence published.</p>}
    <button className="button primary" disabled={busy}>Publish manual observation</button>
  </form>;
}

export function EvidencePanel({ market, history, rules, loading, canPublish, busy, publish, reload, explorer, readOutcome }: HistoryProps & {
  rules?: Rules; canPublish: boolean; busy: boolean; publish: (input: EvidenceInput) => Promise<void>;
  reload: () => void; explorer: Explorer;
  readOutcome: (vault: string, market: string) => Promise<{ expiry: number; winner: "YES" | "NO" | null } | null>;
}) {
  const phoenix = isPhoenixRules(rules);
  const evidence = market.demo ? market.evidence ?? [] : history?.evidence ?? [];
  const [showForm, setShowForm] = useState(false);
  const [outcome, setOutcome] = useState<{ expiry: number; winner: "YES" | "NO" | null } | null>(null);
  useEffect(() => {
    if (!phoenix || market.demo || !market.marketAddress) return;
    let current = true;
    readOutcome(market.id, market.marketAddress).then(value => {
      if (current) setOutcome(value);
    }).catch(() => {});
    return () => { current = false; };
  }, [phoenix, market.id, market.marketAddress, market.demo, history]);
  return <section className="proposal-panel settlement-display">
    <h3>Settlement rules and evidence</h3>
    {rules ? <>
      <a href={rules.source} target="_blank" rel="noreferrer">Original rules source <ExternalLink size={12}/></a>
      <p><b>YES</b> {rules.yes}</p><p><b>NO</b> {rules.no}</p>
      {rules.signature && <ReceiptLink signature={rules.signature} explorer={explorer}/>}
    </> : <p>{loading ? "Checking creator-signed rules…" : market.demo ? "This sample has no original settlement rules." : "Verified creation rules are unavailable. Commitments are disabled."}</p>}
    {phoenix && <div className="evidence-section">
      <h4>Phoenix price evidence</h4>
      <p>Creator observations are published separately from onchain resolution. Use a capture from the time required by the original rules.</p>
      {outcome && <p>Onchain outcome: <strong>{outcome.winner ?? "Awaiting creator resolution"}</strong></p>}
      {evidence.length === 0 && <p>{loading ? "Checking for evidence…" : "No creator observations found in the available history."}</p>}
      <ol className="timeline-list">{evidence.map((row, index) => <li key={row.signature}>
        <strong>{row.market} {row.priceType} · {row.value} {row.quote}</strong>
        <small>{market.demo ? "Simulated manual observation" : "Creator-signed manual observation"}{row.corrects ? " · Correction" : ""}</small>
        <small>Observed {utc(row.observedAt)}</small><small>Uploaded {utc(row.uploadedAt)}</small>
        <small className="break-address">Submitted by {row.submitter}</small>
        {row.observedAt !== (outcome?.expiry ?? market.marketEnd) && <small>Observation and market expiry differ. Check the original timing rule.</small>}
        {isPhoenixRules({ source: row.source, yes: "Phoenix SOL" }) && <small>The live Phoenix page shows current prices. Use a timestamped capture to substantiate a past observation.</small>}
        <a href={row.source} target="_blank" rel="noreferrer">Open source or capture <ExternalLink size={12}/></a>
        {!market.demo && <ReceiptLink signature={row.signature} explorer={explorer}/>}
        {row.corrects && (market.demo
          ? <small>Corrects entry {evidence.findIndex(item => item.signature === row.corrects) + 1 || "outside available history"}</small>
          : <a href={explorer(row.corrects)} target="_blank" rel="noreferrer">Earlier evidence <ExternalLink size={12}/></a>)}
        <small>Entry {index + 1}</small>
      </li>)}</ol>
      {canPublish && <details open={showForm} onToggle={event => setShowForm(event.currentTarget.open)}>
        <summary>Attach creator evidence</summary>
        <p>Market expiry is {utc(outcome?.expiry ?? market.marketEnd)}. Upload a permanent HTTPS link to the source or a timestamped capture.</p>
        <EvidenceForm busy={busy} publish={publish} corrections={evidence.map((row, index) => ({ signature: row.signature, label: `Entry ${index + 1} · ${utc(row.observedAt)}` }))}/>
      </details>}
      {!market.demo && <button className="text-button" disabled={loading || busy} onClick={reload}>Refresh proposal history</button>}
    </div>}
  </section>;
}
