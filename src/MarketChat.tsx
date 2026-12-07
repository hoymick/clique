import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Send, X } from "lucide-react";
import { chatSnapshot, marketAnswer } from "./market-chat.mjs";
import type { Market, Mode, Position, Rules } from "./types";

type Entry = { role: "user" | "assistant"; body: string; source?: "Market data" | "AI" };
const prompts = ["How is funding going?", "What is the YES/NO split?", "Explain the settlement rules"];

type Point = { x: number; y: number };
const positionKey = "clique-market-chat-position-v1";
const margin = 12;
const launcherSize = 60;
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(min, value), Math.max(min, max));

function fit(position: Point): Point {
  return {
    x: clamp(position.x, margin, innerWidth - launcherSize - margin),
    y: clamp(position.y, margin, innerHeight - launcherSize - margin),
  };
}

function savedPosition(): Point | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(positionKey) ?? "null");
    if (Number.isFinite(value?.x) && Number.isFinite(value?.y)) return fit(value);
  } catch {}
}

function rememberPosition(position: Point) {
  try { localStorage.setItem(positionKey, JSON.stringify(position)); } catch {}
}

export function MarketChat({ mode, markets, market, rules, getPosition }: {
  mode: Mode;
  markets: Market[];
  market?: Market;
  rules?: Rules;
  getPosition: (market: Market) => Position | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [location, setLocation] = useState(savedPosition);
  const drag = useRef<{ pointer: number; origin: Point; offset: Point; last?: Point } | null>(null);
  const suppressClick = useRef(false);
  const [selection, setSelection] = useState("");
  const [draft, setDraft] = useState("");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const context = market ?? markets.find(item => item.id === selection);
  useEffect(() => () => { request.current?.abort(); }, []);
  useEffect(() => {
    const resize = () => setLocation(current => current && fit(current));
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  useEffect(() => {
    if (!open) return;
    input.current?.focus({ preventScroll: true });
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      launcher.current?.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [open]);
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [entries, pending, open]);

  function startDrag(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    suppressClick.current = false;
    drag.current = {
      pointer: event.pointerId,
      origin: { x: event.clientX, y: event.clientY },
      offset: { x: event.clientX - rect.left, y: event.clientY - rect.top },
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    if (!current.last && Math.hypot(event.clientX - current.origin.x, event.clientY - current.origin.y) < 5) return;
    current.last = fit({ x: event.clientX - current.offset.x, y: event.clientY - current.offset.y });
    suppressClick.current = true;
    setLocation(current.last);
  }

  function finishDrag(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    if (current.last) rememberPosition(current.last);
    drag.current = null;
  }

  const below = location ? innerHeight - location.y - launcherSize - 10 - margin : 0;
  const above = location ? location.y - 10 - margin : 0;
  const panelWidth = Math.min(355, innerWidth - 36);

  function close() {
    setOpen(false);
    launcher.current?.focus();
  }

  async function ask(text: string) {
    const question = text.trim();
    if (!question || question.length > 420 || request.current) return;
    setDraft("");
    setEntries(previous => [...previous.slice(-17), { role: "user", body: question }]);
    const snapshot = chatSnapshot(context, market ? rules : context?.rules, mode, Date.now());
    const answer = marketAnswer(question, snapshot, context && getPosition(context));
    if (answer) {
      setEntries(previous => [...previous, { role: "assistant", body: answer, source: "Market data" }]);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    try {
      const response = await fetch("/api/market-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, snapshot }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
      });
      const result = await response.json();
      if (!response.ok || typeof result.answer !== "string") throw new Error(result.error || "The AI is temporarily unavailable.");
      if (!controller.signal.aborted) {
        setEntries(previous => [...previous, { role: "assistant", body: result.answer, source: "AI" }]);
      }
    } catch (error) {
      if (!controller.signal.aborted) setEntries(previous => [...previous, {
        role: "assistant",
        body: error instanceof Error && (error.message.startsWith("The AI") || error.message.startsWith("Enter a question"))
          ? error.message : "The AI is temporarily unavailable. You can still ask about funding, the YES/NO split, or deadlines.",
      }]);
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setPending(false);
      }
    }
  }

  return <div className="market-chat"
    style={location ? { left: location.x, top: location.y, right: "auto", bottom: "auto" } : undefined}>
    {open && <section className="market-chat-panel" aria-label="Ask Clique market chat" style={location ? {
      position: "absolute",
      left: clamp(location.x + launcherSize - panelWidth, margin, innerWidth - margin - panelWidth) - location.x,
      ...(above >= below ? { bottom: launcherSize + 10 } : { top: launcherSize + 10 }),
      maxHeight: Math.min(510, Math.max(150, above, below)),
    } : undefined}>
      <header>
        <div><h2>Ask Clique</h2><small>{mode === "mainnet" ? "Mainnet" : mode === "devnet" ? "Devnet Demo" : "Simulation"}</small></div>
        <button type="button" className="market-chat-close" aria-label="Close market chat" onClick={close}><X size={20}/></button>
      </header>
      {market ? <p className="market-chat-context">{market.title}</p> : markets.length > 0 && (
        <select className="market-chat-context" aria-label="Market to read" value={selection} disabled={pending}
          onChange={event => { setSelection(event.target.value); setEntries([]); }}>
          <option value="">Choose a market</option>
          {markets.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      )}
      <div className="market-chat-thread" ref={thread} role="log" aria-label="Conversation">
        {entries.length === 0 && <p className="market-chat-intro">{context ? "Ask about this market’s funding, deadlines, or settlement rules." : "Choose a market or ask how Clique works."}</p>}
        {entries.map((entry, index) => <div className={`market-chat-entry ${entry.role}`} key={index}>
          {entry.source && <small>{entry.source}</small>}
          <p>{entry.body}</p>
        </div>)}
        {pending && <p className="market-chat-intro" role="status">Reading market context…</p>}
      </div>
      {entries.length === 0 && <div className="market-chat-prompts">
        {(context ? prompts : ["How does Clique work?"]).map(prompt => (
          <button type="button" key={prompt} disabled={pending} onClick={() => void ask(prompt)}>{prompt}</button>
        ))}
      </div>}
      <form onSubmit={event => { event.preventDefault(); void ask(draft); }}>
        <input ref={input} aria-label="Ask a market question" value={draft} maxLength={420}
          onChange={event => setDraft(event.target.value)} placeholder="Ask a question…" />
        <button type="submit" aria-label="Send question" disabled={pending || !draft.trim()}><Send size={17}/></button>
      </form>
    </section>}
    <button ref={launcher} type="button" className="market-chat-launcher" aria-label="Ask Clique" aria-expanded={open}
      title="Ask Clique · drag to move"
      onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={finishDrag} onPointerCancel={finishDrag}
      onKeyDown={event => {
        const delta: Record<string, Point> = {
          ArrowUp: { x: 0, y: -16 }, ArrowDown: { x: 0, y: 16 },
          ArrowLeft: { x: -16, y: 0 }, ArrowRight: { x: 16, y: 0 },
        };
        const step = delta[event.key];
        if (!step) return;
        event.preventDefault();
        const rect = event.currentTarget.getBoundingClientRect();
        const next = fit({ x: rect.left + step.x, y: rect.top + step.y });
        setLocation(next);
        rememberPosition(next);
      }}
      onClick={event => {
        if (event.detail !== 0 && suppressClick.current) { suppressClick.current = false; return; }
        if (open) close(); else setOpen(true);
      }}>
      <img src="/clique-penguin.webp" alt="" width="45" height="45" />
    </button>
  </div>;
}
