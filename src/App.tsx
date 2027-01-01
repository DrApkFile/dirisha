import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { correctTranscript } from "./order/confusions";
import { selectTranscript } from "./order/select";
import { addItem, dismissQuestion, removeLine, setQuantity, setSize } from "./order/edit";
import { answerItem, answerModifier, answerQuantity, answerSize, askFor, formatCents, parseOrder, readBack, type ParsedOrder, type Question } from "./order/parse";
import { MENU, isSized, priceOf, type Size } from "./order/menu";
import { openLaneCall, type LaneCall } from "./realtime/laneCall";
import { checkFrame } from "./realtime/framing";
import type { Segment } from "./realtime/events";
import { QUICK_REPLIES, SAMPLES, type Sample } from "./samples";
import { matchSpelled } from "./order/spell";
import { withCaution, LIVE_RULES } from "./order/caution";
import { prerenderedUrl, sendCorrection, signReply, translateClip, type PrerenderedReplies } from "./api";

type Mode = "sample" | "live";
type Busy = null | "reading" | "signing";
/** Where one car is in the flow. Send to kitchen is only reachable from "confirmed". */
type Step = "waiting" | "heard" | "asking" | "signed_back" | "confirmed" | "sent";

interface Heard {
  text: string;
  /** The other reading of the same clip, when the two readings would make different tickets. */
  otherReading?: string | undefined;
  /** Every other reading of the same clip whose ticket differs from the chosen one, offered as one tap in the fix panel. */
  otherReadings?: readonly string[] | undefined;
  segments: readonly Segment[];
  confidence: number | null;
  ms: number | null;
  source: "recorded" | "live" | "camera" | "typed";
  recordedAt?: string;
}

interface Recorded {
  model: string;
  recorded_at: string;
  samples: Record<string, { status: string; text: string | null; confidence: number | null; segments: Segment[]; wall_ms: number; recorded_at?: string }>;
}

/** Keeps the reading that explains most of the order with the menu (src/order/select.ts). */
function pickReading(reads: { text: string; segments: readonly Segment[]; confidence: number | null }[]) {
  const sel = selectTranscript(reads.map((r, i) => ({ model: String(i), text: r.text, confidence: r.confidence })));
  const chosen = reads[Number(sel.chosen.model)]!;
  const other = reads.find((r) => r !== chosen && r.text !== chosen.text);
  const seen = new Set([ticketSummary(sel.order)]);
  const otherReadings = sel.disagree ? reads.map((r) => r.text).filter((t) => { const p = parseOrder(t); if (p.lines.length === 0) return false; const k = ticketSummary(p); if (seen.has(k)) return false; seen.add(k); return true; }) : [];
  return { text: chosen.text, segments: chosen.segments, confidence: chosen.confidence, otherReading: sel.disagree ? other?.text : undefined, otherReadings };
}

/** A short, plain summary of a ticket, used to label a reading's button ("2 Cheeseburger, large Fries"). */
function ticketSummary(o: ParsedOrder): string {
  const lines = o.lines.map((l) => `${l.quantity} ${l.size ? `${l.size} ` : ""}${l.name}`);
  return lines.length ? lines.join(", ") : "Nothing from the menu";
}



const STEPS: { id: Step; label: string }[] = [
  { id: "waiting", label: "Driver signs" },
  { id: "heard", label: "IRIS 5 reads" },
  { id: "asking", label: "Ticket checked" },
  { id: "signed_back", label: "Signed back" },
  { id: "confirmed", label: "Driver confirms" },
  { id: "sent", label: "Kitchen" },
];

/** The step the car is on now: steps before it show as done. "heard" means the ticket checked clean, so signing back is next. */
function stepIndex(s: Step): number {
  switch (s) {
    case "waiting": return 0;
    case "asking": return 2;
    case "heard": return 3;
    case "signed_back": return 4;
    case "confirmed": return 5;
    case "sent": return STEPS.length;
  }
}

export function App() {
  const [mode, setMode] = useState<Mode>("sample");
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [heard, setHeard] = useState<Heard | null>(null);
  const [order, setOrder] = useState<ParsedOrder | null>(null);
  const [step, setStep] = useState<Step>("waiting");
  const [sample, setSample] = useState<Sample | null>(null);
  const [recorded, setRecorded] = useState<Recorded | null>(null);
  const [editing, setEditing] = useState(false);
  const [interim, setInterim] = useState("");
  const [signingNow, setSigningNow] = useState(false);
  const [callState, setCallState] = useState("off");
  const [replyText, setReplyText] = useState("");
  const [lastSigned, setLastSigned] = useState<string | null>(null);
  // True once the ticket changes after the last read-back, so the old read-back is never mistaken for the current order.
  const [signedIsOld, setSignedIsOld] = useState(false);
  const [fixing, setFixing] = useState<string | null>(null);
  const [fixText, setFixText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [ticketNo, setTicketNo] = useState(101);

  const driverVideo = useRef<HTMLVideoElement>(null);
  const avatarVideo = useRef<HTMLVideoElement>(null);
  const prerendered = useRef<PrerenderedReplies | null>(null);
  // Which unclear item the driver is fingerspelling on the live camera, if any.
  const spellFor = useRef<number | null>(null);
  const orderRef = useRef<ParsedOrder | null>(null);
  const [spelling, setSpelling] = useState(false);
  const call = useRef<LaneCall | null>(null);

  useEffect(() => {
    fetch("/samples/outputs.json").then((r) => (r.ok ? r.json() : null)).then((j) => setRecorded(j as Recorded | null)).catch(() => setRecorded(null));
    fetch("/samples/replies.json").then((r) => (r.ok ? r.json() : null)).then((j) => { prerendered.current = j as PrerenderedReplies | null; }).catch(() => undefined);
  }, []);
  useEffect(() => () => void call.current?.hangUp(), []);
  useEffect(() => { orderRef.current = order; }, [order]);
  // While the window is open, check the light every 2 seconds and tell the driver if it would help.
  const [lightHint, setLightHint] = useState<string | null>(null);
  const [spellNote, setSpellNote] = useState<string | null>(null);
  useEffect(() => {
    if (callState !== "live") return;
    const canvas = document.createElement("canvas");
    const t = setInterval(() => { const v = driverVideo.current; const c = v ? checkFrame(v, canvas) : null; setLightHint(c?.hint ?? null); }, 2000);
    return () => { clearInterval(t); setLightHint(null); };
  }, [callState]);

  const take = useCallback((h: Heard) => {
    // The crew's own correction is taken as typed; IRIS 5's text first gets its known mix-ups undone.
    const fixed = h.source === "typed" ? { text: h.text, changes: [] } : correctTranscript(h.text);
    const parsed = withCaution(parseOrder(fixed.text), [], LIVE_RULES, fixed.text);
    setHeard(h);
    setOrder(parsed);
    setEditing(false);
    setInterim("");
    setNote(fixed.changes.length ? `Dirisha read ${fixed.changes.map((c) => `“${c.from}” as “${c.to}”`).join(", ")} (a known IRIS 5 mix-up). The read-back checks it with the driver.` : null);
    setStep(parsed.complete ? "heard" : "asking");
  }, []);

  /** The avatar signs to the driver: over the live call when there is one, otherwise as a generated video. */
  const sign = useCallback(async (text: string) => {
    setLastSigned(text);
    setSignedIsOld(false);
    if (call.current) { call.current.sign(text); return; }
    setBusy("signing");
    try {
      const url = prerenderedUrl(prerendered.current, text) ?? (await signReply(text));
      const v = avatarVideo.current;
      if (v) { v.srcObject = null; v.src = url; await v.play().catch(() => undefined); }
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      setBusy(null);
    }
  }, []);

  async function showClip(s: Sample) {
    const v = driverVideo.current;
    if (v) { v.srcObject = null; v.src = s.file; v.muted = true; await v.play().catch(() => undefined); }
  }

  /** A fingerspelled word: Dirisha matches IRIS 5's loose letters to one menu item, or asks again. */
  function takeSpelled(h: Heard) {
    const m = matchSpelled(h.text);
    const item = m ? MENU.find((x) => x.id === m.itemId)! : null;
    const parsed = item ? parseOrder(`one ${item.aliases[0]}`) : parseOrder(h.text.replace(/[^A-Za-z ]/g, " ") || "unclear");
    setHeard(h); setOrder(parsed); setEditing(false); setInterim("");
    setSpellNote(m && item ? `Spelled “${m.heard}”: the only close match on the menu is ${item.name.replace(/ \(\d+\)$/, "")}. The read-back checks it with the driver.` : "The spelling matched nothing on the menu clearly enough, so Dirisha asks again instead of guessing.");
    setStep(parsed.complete ? "heard" : "asking");
  }

  async function playSample(s: Sample) {
    setError(null); setSample(s); setLastSigned(null); setStep("waiting"); setOrder(null); setHeard(null); setSpellNote(null);
    await showClip(s);
    if (s.spell) {
      // Fingerspelling is read as filmed only: a still lead-in made IRIS 5 lose letters (decision 26).
      const r = recorded?.samples[s.id];
      if (r?.status === "completed" && r.text) { takeSpelled({ text: r.text, segments: r.segments, confidence: r.confidence, ms: r.wall_ms, source: "recorded", recordedAt: r.recorded_at ?? recorded!.recorded_at }); return; }
      setBusy("reading");
      try {
        const t = await translateClip(await (await fetch(s.file)).blob());
        if (t.status !== "completed" || t.text === null) throw new Error(t.error?.message ?? `Sign-Speak: ${t.status}`);
        takeSpelled({ text: t.text, segments: t.segments, confidence: null, ms: null, source: "live" });
      } catch (e) { setError(String((e as Error).message)); } finally { setBusy(null); }
      return;
    }
    const rec = recorded?.samples[s.id];
    const recPad = recorded?.samples[`${s.id}-pad`];
    const recSlow = recorded?.samples[`${s.id}-padslow`];
    if (rec?.status === "completed" && rec.text) {
      const reads = [rec, recPad, recSlow].filter((r): r is NonNullable<typeof r> => r?.status === "completed" && r.text !== null);
      const pick = pickReading(reads.map((r) => ({ text: r.text!, segments: r.segments, confidence: r.confidence })));
      take({ ...pick, ms: Math.max(...reads.map((r) => r.wall_ms)), source: "recorded", recordedAt: recorded!.recorded_at });
      return;
    }
    await runLive(s);
  }

  async function runLive(s: Sample) {
    setError(null); setBusy("reading"); setSample(s);
    await showClip(s);
    const t0 = performance.now();
    try {
      // Read the clip three ways at once: as filmed, with half a second of still lead-in, and slowed to 0.75x
      // with the lead-in. IRIS 5 skips the first moments of a clip, so a sign on the first frame can be lost.
      const files = [s.file, s.file.replace(/\.mp4$/, "-pad.mp4"), s.file.replace(/\.mp4$/, "-padslow.mp4")];
      const reads = await Promise.all(files.map(async (f) => translateClip(await (await fetch(f)).blob())));
      const done = reads.filter((t) => t.status === "completed" && t.text !== null);
      if (done.length === 0) throw new Error(reads[0]?.error?.message ?? `Sign-Speak: ${reads[0]?.status}`);
      const pick = pickReading(done.map((t) => ({ text: t.text!, segments: t.segments, confidence: null })));
      take({ ...pick, ms: Math.round(performance.now() - t0), source: "live" });
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      setBusy(null);
    }
  }

  async function openWindow() {
    setError(null);
    try {
      call.current = await openLaneCall("v2-subject-2", {
        onState: setCallState,
        onAvatar: (stream) => { const v = avatarVideo.current; if (v) { v.src = ""; v.srcObject = stream; void v.play().catch(() => undefined); } },
        onEvent: (e) => {
          if (e.type === "sign_activity_detection.activity") setSigningNow(e.state === "signing");
          if (e.type === "slr.transcript.delta") setInterim(e.text);
          if (e.type === "slr.transcript.done") {
            const idx = spellFor.current;
            if (idx !== null && orderRef.current) {
              // The driver was asked to fingerspell one unclear item: match the letters to the menu for that item only.
              spellFor.current = null; setSpelling(false);
              const m = matchSpelled(e.text);
              if (m) {
                const next = answerItem(orderRef.current, idx, m.name);
                setOrder(next); setStep(next.complete ? "heard" : "asking");
                setSpellNote(`Spelled “${m.heard}”: the only close match on the menu is ${m.name.replace(/ \(\d+\)$/, "")}.`);
              } else {
                setNote(`The spelling (“${e.text}”) matched nothing on the menu clearly enough. Tap the item, or ask again.`);
              }
              return;
            }
            take({ text: e.text, segments: e.segments, confidence: e.confidence ?? null, ms: null, source: "camera" });
          }
          if (e.type === "error") setError(`${e.error.code}: ${e.error.message}`);
        },
      });
      const v = driverVideo.current;
      if (v) { v.src = ""; v.srcObject = call.current.camera; v.muted = true; void v.play().catch(() => undefined); }
    } catch (e) {
      setError(String((e as Error).message));
      setCallState("off");
    }
  }

  async function closeWindow() {
    await call.current?.hangUp();
    call.current = null;
  }

  function signBack() {
    if (!order) return;
    setEditing(false);
    void sign(readBack(order));
    if (order.complete) setStep("signed_back");
  }

  function tapSize(i: number, size: Size) {
    if (!order) return;
    const next = answerSize(order, i, size);
    setOrder(next);
    setStep(next.complete ? "heard" : "asking");
  }

  function tapModifier(i: number, m: string | null) {
    if (!order) return;
    const next = answerModifier(order, i, m);
    setOrder(next);
    setStep(next.complete ? "heard" : "asking");
  }

  function tapQuantity(i: number, n: number) {
    if (!order) return;
    const next = answerQuantity(order, i, n);
    setOrder(next);
    setStep(next.complete ? "heard" : "asking");
  }

  function apply(next: ParsedOrder) {
    setOrder(next);
    setStep(next.complete ? "heard" : "asking");
  }

  function tapItem(i: number, name: string) {
    if (!order) return;
    const next = answerItem(order, i, name);
    setOrder(next);
    setStep(next.complete ? "heard" : "asking");
  }

  async function correct(segmentId: string) {
    const text = fixText.trim();
    if (!text) return;
    try {
      // A recorded answer's segments belong to the key that recorded it, so Sign-Speak can't take
      // feedback on them from this site. Fix the ticket here and say how to send a real correction.
      if (heard?.source === "recorded") {
        setNote("Ticket corrected. This answer was recorded earlier, so press Run it live now first if you want the correction sent to Sign-Speak.");
      } else {
        await sendCorrection(segmentId, text);
        setNote(`Correction sent to Sign-Speak to improve IRIS 5: "${text}"`);
      }
      if (heard) take({ ...heard, text, source: "typed" });
    } catch (e) {
      setError(String((e as Error).message));
    }
    setFixing(null);
    setFixText("");
  }

  function sendToKitchen() {
    setStep("sent");
    setTicketNo((n) => n + 1);
  }

  const status = useMemo(() => {
    switch (step) {
      case "waiting": return { text: "Waiting for a car", tone: "idle" };
      case "heard": return { text: "Ready to sign back", tone: "info" };
      case "asking": return { text: "Needs an answer", tone: "warn" };
      case "signed_back": return { text: "Waiting for the driver's yes", tone: "info" };
      case "confirmed": return { text: "Confirmed by the driver", tone: "ok" };
      case "sent": return { text: "Sent to the kitchen", tone: "ok" };
    }
  }, [step]);

  const current = stepIndex(step);

  return (
    <div className="app">
      <header className="bar">
        <div className="brand">
          <WindowMark />
          <div>
            <strong>Dirisha</strong>
            <span>A drive-thru window you can sign to</span>
          </div>
        </div>
        <div className="seg" role="tablist" aria-label="Mode">
          <button role="tab" aria-selected={mode === "sample"} className={mode === "sample" ? "on" : ""} onClick={() => { void closeWindow(); setMode("sample"); }}>Sample orders</button>
          <button role="tab" aria-selected={mode === "live"} className={mode === "live" ? "on" : ""} onClick={() => setMode("live")}>Live camera</button>
        </div>
        <span className="powered">Recognition and avatar by Sign-Speak IRIS 5</span>
      </header>

      <ol className="flow" aria-label="Order steps">
        {STEPS.map((s, i) => (
          <li key={s.id} className={i < current ? "done" : i === current ? "now" : ""}>
            <span className="dot">{i < current ? "✓" : i + 1}</span>
            <span className="step-label">{s.label}</span>
          </li>
        ))}
      </ol>
      <p className="flow-now">Step {Math.min(current + 1, STEPS.length)} of {STEPS.length}: {current >= STEPS.length ? "Sent to the kitchen" : STEPS[current]!.label}</p>

      <main className="grid">
        <section className="card lane" aria-label="Order point (what the driver sees)">
          <div className="card-head">
            <h2>Order point</h2>
            <span className="hint">What the driver sees</span>
          </div>
          <div className="screens">
            <figure className="screen">
              <video ref={driverVideo} playsInline muted loop={mode === "sample"} aria-label="Signer" />
              {mode === "sample" && !sample && <div className="placeholder">Press a sample order to play a signed order here</div>}
              {mode === "live" && callState === "live" && <div className="signbox" aria-hidden="true"><span>Keep your hands inside the box</span></div>}
              <span className="chip">{mode === "sample" ? "Signed by Sign-Speak's avatar" : signingNow ? "● Signing" : callState === "off" || callState === "ended" ? "Camera off" : "Camera on"}</span>
              {(interim || heard) && <p className="caption">{interim || heard?.text}</p>}
            </figure>
            <figure className="screen">
              <video ref={avatarVideo} playsInline aria-label="The window signing back" />
              {!lastSigned && <div className="placeholder">The window's answers are signed here</div>}
              <span className="chip">{busy === "signing" ? "Signing back…" : "The window signs back"}</span>
              {lastSigned && <p className={signedIsOld ? "caption soft old" : "caption soft"}>{signedIsOld ? `Before the change: ${lastSigned}` : lastSigned}</p>}
            </figure>
          </div>

          {mode === "sample" ? (
            <div className="samples">
              <p className="lead">Press an order. No camera or signing needed.</p>
              <div className="sample-grid">
                {SAMPLES.map((s, i) => (
                  <button key={s.id} className={`sample ${sample?.id === s.id ? "picked" : ""}`} disabled={busy !== null} onClick={() => void playSample(s)}>
                    <span className="n">{i + 1}</span>
                    <span className="t">{s.label}</span>
                    <span className="d">{s.expect}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="samples">
              <p className="lead">Sign your order to the camera. Dirisha starts reading when you start signing toward it and stops when you stop. No button to hold.</p>
              {lightHint && <p className="ok" role="status">{lightHint}</p>}
              {callState === "off" || callState === "ended" ? (
                <button className="primary big" onClick={() => void openWindow()}>Open the window</button>
              ) : (
                <button className="big" onClick={() => void closeWindow()}>Close the window · {callState}</button>
              )}
            </div>
          )}

          {heard && (
            <div className="heard">
              <div className="row">
                <span className="label">IRIS 5 heard</span>
                <span className="meta">
                  {heard.source === "recorded" && <>Recorded answer · {new Date(heard.recordedAt!).toUTCString().slice(5, 22)} UTC</>}
                  {heard.source === "live" && <>Live call · {(heard.ms! / 1000).toFixed(1)} s</>}
                  {heard.source === "camera" && <>Live camera</>}
                  {heard.source === "typed" && <>Corrected by crew</>}
                  {heard.confidence !== null && <> · confidence {heard.confidence.toFixed(2)}</>}
                </span>
              </div>
              <p className="said">“{heard.text}”</p>
              {spellNote && <p className="other">{spellNote}</p>}
              {heard.otherReading && (
                <p className="other">Another reading differed: “{heard.otherReading.replace(/[.!?]+$/, "")}.” The read-back will check this order with the driver.</p>
              )}
              {heard.source === "recorded" && sample && (
                <button className="link" disabled={busy !== null} onClick={() => void runLive(sample)}>
                  {busy === "reading" ? "Reading the clip with IRIS 5…" : "Run it live now"}
                </button>
              )}
            </div>
          )}
          {busy === "reading" && !heard && <p className="reading">Reading the signing with IRIS 5…</p>}

          {order && order.questions.length > 0 && (
            <div className="asks" aria-live="polite">
              {order.questions.map((q, i) => (
                <QuestionCard key={`${q.kind}-${i}-${q.heard}`} q={q} onSize={(s) => tapSize(i, s)} onItem={(n) => tapItem(i, n)} onQuantity={(n) => tapQuantity(i, n)} onModifier={(m) => tapModifier(i, m)} onDismiss={() => apply(dismissQuestion(order, i))} onSign={() => void sign(askFor(q))} onSpell={call.current && (q.kind === "unknown_item" || q.kind === "ambiguous_item") ? () => { spellFor.current = i; setSpelling(true); void sign("Please fingerspell it, letter by letter."); } : undefined} spelling={spelling && spellFor.current === i} />
              ))}
            </div>
          )}

          {editing && order && step !== "sent" && (
            <div className="fixpanel" aria-label="Fix one thing">
              <p className="label">Fix one thing, no need to sign again</p>
              {(heard?.otherReadings ?? []).some((t) => ticketSummary(parseOrder(t)) !== ticketSummary(order)) && (
                <div className="readings">
                  <p className="hint">IRIS 5 read the same signing differently. Tap the one the driver meant:</p>
                  {heard!.otherReadings!.filter((t) => ticketSummary(parseOrder(t)) !== ticketSummary(order)).map((t) => (
                    <button key={t} onClick={() => apply(parseOrder(t))}>{ticketSummary(parseOrder(t))}</button>
                  ))}
                </div>
              )}
              <ul>
                {order.lines.map((l, i) => {
                  const item = MENU.find((m) => m.id === l.itemId)!;
                  return (
                    <li key={`${l.itemId}-${i}`}>
                      <span className="name">{l.name}</span>
                      <span className="stepper">
                        <button aria-label={`One fewer ${l.name}`} onClick={() => apply(l.quantity > 1 ? setQuantity(order, i, l.quantity - 1) : removeLine(order, i))}>−</button>
                        <b>{l.quantity}</b>
                        <button aria-label={`One more ${l.name}`} onClick={() => apply(setQuantity(order, i, l.quantity + 1))}>+</button>
                      </span>
                      {isSized(item) && (
                        <span className="sizes">
                          {(["small", "medium", "large"] as const).map((z) => (
                            <button key={z} className={l.size === z ? "on" : ""} onClick={() => apply(setSize(order, i, z))}>{z[0]!.toUpperCase()}</button>
                          ))}
                        </span>
                      )}
                      <button className="ghost" aria-label={`Remove ${l.name}`} onClick={() => apply(removeLine(order, i))}>Remove</button>
                    </li>
                  );
                })}
              </ul>
              <p className="label">Something missing? Tap it</p>
              <div className="menu-grid">
                {MENU.map((m) => <button key={m.id} onClick={() => apply(addItem(order, m.id))}>{m.name.replace(/ \(\d+\)$/, "")}</button>)}
              </div>
            </div>
          )}

          {step === "signed_back" && (
            <div className="confirm">
              <p>The order was signed back. Did the driver sign yes?</p>
              <div className="row-btns">
                <button className="primary" onClick={() => setStep("confirmed")}>Driver signed yes</button>
                <button onClick={() => { setEditing(true); setSignedIsOld(true); setStep(order?.complete ? "heard" : "asking"); }}>Driver wants a change</button>
              </div>
            </div>
          )}
        </section>

        <section className="card crew" aria-label="Crew screen">
          <div className="card-head">
            <h2>Crew screen</h2>
            <span className={`pill ${status.tone}`}>{status.text}</span>
          </div>

          <div className="ticket">
            <div className="ticket-head">
              <span>Lane 1 · Ticket #{ticketNo}</span>
              <span>{order ? itemCount(order) : "—"}</span>
            </div>
            {!order && <p className="empty">The ticket fills in as the driver signs.</p>}
            {order && (
              <ul className="lines">
                {order.lines.map((l, i) => (
                  <li key={i}>
                    <span className="qty">{l.quantity}</span>
                    <span className="item">
                      {l.name}
                      {l.size && <span className="tag size">{l.size}</span>}
                      {l.without.map((w) => <span key={`n${w}`} className="tag no">no {w}</span>)}
                      {l.extra.map((x) => <span key={`x${x}`} className="tag extra">extra {x}</span>)}
                    </span>
                    <span className="price">{formatCents(l.lineTotal)}</span>
                  </li>
                ))}
                {order.questions.map((q, i) => (
                  <li key={`q${i}`} className="pending">
                    <span className="qty">?</span>
                    <span className="item">{q.kind === "needs_size" ? `${q.name}: size not given` : q.kind === "needs_quantity" ? `${q.name}: how many?` : q.kind === "needs_modifier" ? `${q.name}: ${q.mode === "without" ? "no" : "extra"} what?` : `Unclear: “${q.heard}”`}</span>
                    <span className="price">—</span>
                  </li>
                ))}
              </ul>
            )}
            {order && (
              <div className="total">
                <span>Total</span>
                <strong>{formatCents(order.total)}</strong>
              </div>
            )}
          </div>

          {order && (
            <div className="actions">
              <button className="primary" onClick={signBack} disabled={busy === "signing" || step === "sent"}>
                {order.complete ? "Sign the order back" : "Sign the question"}
              </button>
              <button className="go" onClick={sendToKitchen} disabled={step !== "confirmed"} title={step === "confirmed" ? "" : "The driver confirms the signed-back order first"}>
                Send to kitchen
              </button>
            </div>
          )}
          {order && step !== "confirmed" && step !== "sent" && <p className="rule">The kitchen only gets an order the driver has seen signed back and confirmed.</p>}
          {step === "sent" && order && <p className="ok">Ticket sent: {itemCount(order)}, {formatCents(order.total)}.</p>}

          {heard && heard.segments.length > 0 && (
            <div className="block">
              <p className="label">Wrong? Fix what IRIS 5 heard</p>
              {heard.segments.map((s) => (
                <div key={s.id} className="fixrow">
                  {fixing === s.id ? (
                    <form onSubmit={(e) => { e.preventDefault(); void correct(s.id); }}>
                      <input value={fixText} onChange={(e) => setFixText(e.target.value)} aria-label="What the driver meant" autoFocus />
                      <button type="submit" className="primary">Send fix</button>
                    </form>
                  ) : (
                    <>
                      <span>“{s.text}”</span>
                      <button onClick={() => { setFixing(s.id); setFixText(s.text); }}>Fix</button>
                    </>
                  )}
                </div>
              ))}
              {note && <p className="ok">{note}</p>}
            </div>
          )}

          <div className="block">
            <p className="label">Answer the driver in sign</p>
            <div className="quick">
              {QUICK_REPLIES.map((r) => (
                <button key={r} onClick={() => void sign(r)} disabled={busy === "signing"}>{r}</button>
              ))}
            </div>
            <form className="reply" onSubmit={(e) => { e.preventDefault(); const t = replyText.trim(); if (t) void sign(t); setReplyText(""); }}>
              <input value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Type anything to sign it" aria-label="Reply" maxLength={500} />
              <button type="submit">Sign it</button>
            </form>
          </div>

          <details className="menu">
            <summary>Menu Dirisha knows ({MENU.length} items)</summary>
            <ul>
              {MENU.map((m, i) => (
                <li key={m.id}>
                  <span><b className="menunum">#{i + 1}</b> {m.name}</span>
                  <span>{isSized(m) ? `${formatCents(priceOf(m, "small")!)}–${formatCents(priceOf(m, "large")!)}` : formatCents(priceOf(m, null)!)}</span>
                </li>
              ))}
            </ul>
          </details>
        </section>
      </main>

      {error && <p className="error" role="alert">{error}</p>}
      <footer>
        Built for counters with no signing staff, not to replace interpreters. IRIS 5 turns signing into English; Dirisha's own code turns English into a ticket and never guesses an item, size or amount.
        {" "}<a href="/proof">How we measured it</a>
      </footer>
    </div>
  );
}

function itemCount(o: ParsedOrder): string {
  const n = o.lines.reduce((sum, l) => sum + l.quantity, 0);
  return `${n} ${n === 1 ? "item" : "items"}`;
}

function QuestionCard({ q, onSize, onItem, onQuantity, onModifier, onDismiss, onSign, onSpell, spelling }: { q: Question; onSize: (s: Size) => void; onItem: (name: string) => void; onQuantity: (n: number) => void; onModifier: (m: string | null) => void; onDismiss: () => void; onSign: () => void; onSpell?: (() => void) | undefined; spelling?: boolean }) {
  return (
    <div className="ask">
      <div className="ask-text">
        <span className="ask-icon" aria-hidden>?</span>
        <div>
          <strong>{askFor(q)}</strong>
          <span className="from">Heard “{q.heard}”</span>
        </div>
      </div>
      <div className="row-btns">
        {q.kind === "needs_size" && (["small", "medium", "large"] as const).map((s) => <button key={s} onClick={() => onSize(s)}>{s[0]!.toUpperCase() + s.slice(1)}</button>)}
        {q.kind === "ambiguous_item" && q.options.map((o) => <button key={o} onClick={() => onItem(o)}>{o}</button>)}
        {q.kind === "needs_quantity" && [1, 2, 3, 4, 5, 6].map((n) => <button key={n} className="num" onClick={() => onQuantity(n)}>{n}</button>)}
        {q.kind === "needs_modifier" && q.options.map((o) => <button key={o} onClick={() => onModifier(o)}>{o[0]!.toUpperCase() + o.slice(1)}</button>)}
        {q.kind === "needs_modifier" && <button className="ghost" onClick={() => onModifier(null)}>Nothing</button>}
        {q.kind === "unknown_item" && MENU.map((m) => <button key={m.id} onClick={() => onItem(m.name)}>{m.name.replace(/ \(\d+\)$/, "")}</button>)}
        {(q.kind === "unknown_item" || q.kind === "ambiguous_item") && <button className="ghost" onClick={onDismiss}>{q.kind === "unknown_item" ? "Not an item" : "None of these"}</button>}
        <button className="ghost" onClick={onSign}>Sign this question</button>
        {onSpell && <button className="ghost" onClick={onSpell} disabled={spelling}>{spelling ? "Watching for the spelling…" : "Ask the driver to spell it"}</button>}
      </div>
    </div>
  );
}

function WindowMark() {
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden>
      <rect x="1" y="1" width="32" height="32" rx="9" fill="#1E4FD8" />
      <rect x="8" y="9" width="18" height="16" rx="3" fill="none" stroke="#fff" strokeWidth="2.2" />
      <path d="M8 15h18" stroke="#fff" strokeWidth="2.2" />
      <path d="M13 21c1.2 1.4 2.5 2 4 2s2.8-.6 4-2" stroke="#9EC1FF" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}
