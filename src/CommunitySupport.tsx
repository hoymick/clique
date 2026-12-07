import { lazy, Suspense, useEffect, useState } from "react";
import type { Market, Mode } from "./types";
import type { Challenge } from "./WorldSupportWidget";

const WorldSupportWidget = lazy(() => import("./WorldSupportWidget"));

export function CommunitySupport({ market, mode, busy, simulate }: {
  market: Market; mode: Mode; busy: boolean; simulate: () => void;
}) {
  const endpoint = "/api/support/" + market.id;
  const [status, setStatus] = useState<{ enabled: boolean; count?: number; environment?: string } | null>(null);
  const [challenge, setChallenge] = useState<Challenge>();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (mode !== "devnet") return;
    const abort = new AbortController();
    fetch(endpoint, { signal: abort.signal }).then(response => response.json()).then(setStatus)
      .catch(() => { if (!abort.signal.aborted) setStatus({ enabled: false }); });
    return () => abort.abort();
  }, [endpoint, mode]);

  async function start() {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(endpoint + "/challenge", { method: "POST" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "World ID is unavailable.");
      setChallenge(body);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "World ID is unavailable.");
    } finally {
      setPending(false);
    }
  }
  return <>
    <div className="support-summary">
      <div><span>Amount raised</span><strong>{(market.yes + market.no).toLocaleString("en-US", { maximumFractionDigits: 6 })} {mode === "demo" ? "simulated USDC" : mode === "mainnet" ? "USDC" : "mUSDC"}</strong></div>
      {mode === "demo" ? <>
        <div><span>Simulated supporters</span><strong>{market.simulatedSupport ? "1" : "0"}</strong></div>
        <button className="button secondary" onClick={simulate} disabled={busy || market.simulatedSupport}>
          {market.simulatedSupport ? "Simulated support added" : "Simulate supporting this proposal"}
        </button>
      </> : mode === "devnet" && <>
        <div><span>{status?.environment === "staging" ? "World ID test supporters" : "Verified supporters"}</span>
          <strong>{status?.enabled ? status.count : status === null ? "Checking…" : "Unavailable"}</strong></div>
        {status?.enabled && <button className="button secondary" disabled={busy || pending || !!challenge} onClick={start}>Support this proposal</button>}
      </>}
    </div>
    {message && <p role="status">{message}</p>}
    {challenge && <Suspense fallback={<p role="status">Loading World ID…</p>}>
      <WorldSupportWidget challenge={challenge} endpoint={endpoint} close={() => setChallenge(undefined)} finished={(count, added) => {
        setStatus(current => ({ ...current, enabled: true, count }));
        setMessage(added ? "Your support was recorded." : "You already supported this proposal.");
        setChallenge(undefined);
      }}/>
    </Suspense>}
  </>;
}
