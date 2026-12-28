import { useCallback, useEffect, useRef, useState } from "react";
import { askFor, formatCents, parseOrder, readBack, type ParsedOrder } from "./order/parse";
import { MENU, isSized, priceOf } from "./order/menu";
import { openLaneCall, type LaneCall } from "./realtime/laneCall";
import type { Segment } from "./realtime/events";
import { SAMPLES, type Sample } from "./samples";
import { sendCorrection, signReply, translateClip } from "./api";

type Mode = "sample" | "live";
type Phase = "idle" | "reading" | "heard" | "replying" | "error";

interface Heard {
  text: string;
  segments: readonly Segment[];
  order: ParsedOrder;
}

const QUICK_REPLIES = [
  "Please drive to the first window.",
  "Sorry, we are out of that today.",
  "Your food will be ready in two minutes.",
  "Thank you! Have a good day.",
];

export function App() {
  const [mode, setMode] = useState<Mode>("sample");
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [heard, setHeard] = useState<Heard | null>(null);
  const [live, setLive] = useState<string>("");
  const [signing, setSigning] = useState(false);
  const [callState, setCallState] = useState<string>("off");
  const [sentToKitchen, setSentToKitchen] = useState<ParsedOrder | null>(null);
  const [replyText, setReplyText] = useState("");
  const [lastReply, setLastReply] = useState<string | null>(null);
  const [fixing, setFixing] = useState<string | null>(null);
  const [fixText, setFixText] = useState("");
  const [fixSent, setFixSent] = useState<string | null>(null);
  /** The order is only sent to the kitchen after the window has signed it back to the driver. */
  const [readBackDone, setReadBackDone] = useState(false);

  const driverVideo = useRef<HTMLVideoElement>(null);
  const avatarVideo = useRef<HTMLVideoElement>(null);
  const call = useRef<LaneCall | null>(null);

  const takeOrder = useCallback((text: string, segments: readonly Segment[]) => {
    setHeard({ text, segments, order: parseOrder(text) });
    setLive("");
    setPhase("heard");
    setSentToKitchen(null);
    setFixSent(null);
    setReadBackDone(false);
  }, []);

  /** The avatar signs to the driver: over the live call when there is one, otherwise as a video. */
  const sign = useCallback(async (text: string) => {
    setLastReply(text);
    if (call.current) {
      call.current.sign(text);
      return;
    }
    setPhase("replying");
    try {
      const url = await signReply(text);
      if (avatarVideo.current) {
        avatarVideo.current.srcObject = null;
        avatarVideo.current.src = url;
        await avatarVideo.current.play().catch(() => undefined);
      }
      setPhase("heard");
    } catch (e) {
      setError(String((e as Error).message));
      setPhase("error");
    }
  }, []);

  async function playSample(s: Sample) {
    setError(null);
    setHeard(null);
    setLastReply(null);
    setPhase("reading");
    const v = driverVideo.current;
    if (v) {
      v.srcObject = null;
      v.src = s.file;
      v.muted = true;
      await v.play().catch(() => undefined);
    }
    try {
      const blob = await (await fetch(s.file)).blob();
      const t = await translateClip(blob);
      if (t.status !== "completed" || t.text === null) throw new Error(t.error?.message ?? `Sign-Speak: ${t.status}`);
      takeOrder(t.text, t.segments);
    } catch (e) {
      setError(String((e as Error).message));
      setPhase("error");
    }
  }

  async function goLive() {
    setError(null);
    try {
      call.current = await openLaneCall("v2-subject-2", {
        onState: setCallState,
        onAvatar: (stream) => {
          if (avatarVideo.current) {
            avatarVideo.current.src = "";
            avatarVideo.current.srcObject = stream;
            void avatarVideo.current.play().catch(() => undefined);
          }
        },
        onEvent: (e) => {
          if (e.type === "sign_activity_detection.activity") setSigning(e.state === "signing");
          if (e.type === "slr.transcript.delta") setLive(e.text);
          if (e.type === "slr.transcript.done") takeOrder(e.text, e.segments);
          if (e.type === "error") setError(`${e.error.code}: ${e.error.message}`);
        },
      });
      if (driverVideo.current) {
        driverVideo.current.src = "";
        driverVideo.current.srcObject = call.current.camera;
        driverVideo.current.muted = true;
        void driverVideo.current.play().catch(() => undefined);
      }
    } catch (e) {
      setError(String((e as Error).message));
      setCallState("off");
    }
  }

  async function endLive() {
    await call.current?.hangUp();
    call.current = null;
  }

  useEffect(() => () => void call.current?.hangUp(), []);

  async function correct(segmentId: string) {
    if (!fixText.trim()) return;
    try {
      await sendCorrection(segmentId, fixText.trim());
      setFixSent(`Correction sent to Sign-Speak: "${fixText.trim()}"`);
      takeOrder(fixText.trim(), heard?.segments ?? []);
    } catch (e) {
      setError(String((e as Error).message));
    }
    setFixing(null);
    setFixText("");
  }

  const order = heard?.order ?? null;

  return (
    <div className="page">
      <header className="top">
        <div>
          <h1>Dirisha</h1>
          <p className="tag">A drive-thru window you can sign to. Swahili for "window".</p>
        </div>
        <div className="modes" role="tablist">
          <button className={mode === "sample" ? "on" : ""} onClick={() => { void endLive(); setMode("sample"); }}>No camera: sample orders</button>
          <button className={mode === "live" ? "on" : ""} onClick={() => setMode("live")}>Live camera</button>
        </div>
      </header>

      <main className="lane">
        <section className="panel driver" aria-label="Driver's side">
          <h2>Driver's side</h2>
          <div className="screens">
            <figure>
              <video ref={driverVideo} playsInline muted loop={mode === "sample"} />
              <figcaption>{mode === "sample" ? "The order, signed by Sign-Speak's avatar" : signing ? "Signing…" : "Camera"}</figcaption>
            </figure>
            <figure>
              <video ref={avatarVideo} playsInline />
              <figcaption>The window signs back</figcaption>
            </figure>
          </div>

          {mode === "sample" ? (
            <div className="samples">
              <p>Press an order. Iris 5 reads the signing live, the kitchen gets a ticket, and the window signs the order back.</p>
              {SAMPLES.map((s) => (
                <button key={s.id} disabled={phase === "reading" || phase === "replying"} onClick={() => void playSample(s)}>
                  {s.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="samples">
              <p>Sign your order to the camera. Dirisha starts listening when you start signing and stops when you stop. No button.</p>
              {callState === "off" || callState === "ended" ? (
                <button onClick={() => void goLive()}>Open the window</button>
              ) : (
                <button onClick={() => void endLive()}>Close the window ({callState})</button>
              )}
            </div>
          )}

          <div className="board" aria-live="polite">
            {phase === "reading" && <p className="muted">Reading the signing…</p>}
            {live && <p className="live">{live}</p>}
            {heard && (
              <>
                <p className="label">Iris 5 heard</p>
                <p className="heard">“{heard.text}”</p>
              </>
            )}
            {lastReply && (
              <>
                <p className="label">The window signed</p>
                <p className="reply">{lastReply}</p>
              </>
            )}
          </div>
        </section>

        <section className="panel crew" aria-label="Crew screen">
          <h2>Crew screen</h2>
          {!order && <p className="muted">Waiting for a car.</p>}
          {order && (
            <>
              <table className="ticket">
                <tbody>
                  {order.lines.map((l, i) => (
                    <tr key={i}>
                      <td>{l.quantity}×</td>
                      <td>
                        {l.size ? `${l.size} ` : ""}
                        {l.name}
                        {[...l.without.map((w) => `no ${w}`), ...l.extra.map((x) => `extra ${x}`)].map((m) => (
                          <span key={m} className="mod">{m}</span>
                        ))}
                      </td>
                      <td className="num">{formatCents(l.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={2}>Total</td>
                    <td className="num">{formatCents(order.total)}</td>
                  </tr>
                </tfoot>
              </table>
              {order.questions.length > 0 && (
                <div className="questions">
                  <p className="label">Dirisha won't guess. It asks:</p>
                  {order.questions.map((q, i) => (
                    <p key={i} className="q">{askFor(q)} <span className="muted">(heard “{q.heard}”)</span></p>
                  ))}
                </div>
              )}
              <div className="actions">
                <button className="primary" onClick={() => { void sign(readBack(order)); if (order.complete) setReadBackDone(true); }} disabled={phase === "replying"}>
                  {order.complete ? "Sign the order back" : "Sign the question"}
                </button>
                <button onClick={() => setSentToKitchen(order)} disabled={!order.complete || !readBackDone} title={readBackDone ? "" : "Sign the order back to the driver first"}>Send to kitchen</button>
              </div>
              {order.complete && !readBackDone && <p className="muted">Sign the order back first, so the driver can catch a wrong number or item.</p>}
              {sentToKitchen && <p className="ok">Ticket sent to the kitchen: {sentToKitchen.lines.length} items, {formatCents(sentToKitchen.total)}.</p>}

              <div className="fix">
                <p className="label">Wrong? Fix what Iris 5 heard</p>
                {(heard?.segments ?? []).map((s) => (
                  <div key={s.id} className="seg">
                    <span>“{s.text}”</span>
                    {fixing === s.id ? (
                      <span>
                        <input value={fixText} onChange={(e) => setFixText(e.target.value)} placeholder="What the driver meant" aria-label="Correction" />
                        <button onClick={() => void correct(s.id)}>Send</button>
                      </span>
                    ) : (
                      <button onClick={() => { setFixing(s.id); setFixText(s.text); }}>Fix</button>
                    )}
                  </div>
                ))}
                {fixSent && <p className="ok">{fixSent}</p>}
              </div>
            </>
          )}

          <div className="replies">
            <p className="label">Answer the driver</p>
            {QUICK_REPLIES.map((r) => (
              <button key={r} onClick={() => void sign(r)} disabled={phase === "replying"}>{r}</button>
            ))}
            <form onSubmit={(e) => { e.preventDefault(); if (replyText.trim()) void sign(replyText.trim()); setReplyText(""); }}>
              <input value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Type anything to sign it" aria-label="Reply" maxLength={600} />
              <button type="submit">Sign it</button>
            </form>
          </div>

          <details className="menu">
            <summary>Menu Dirisha knows</summary>
            <ul>
              {MENU.map((m) => (
                <li key={m.id}>
                  {m.name}: {isSized(m) ? `${formatCents(priceOf(m, "small")!)} to ${formatCents(priceOf(m, "large")!)}` : formatCents(priceOf(m, null)!)}
                </li>
              ))}
            </ul>
          </details>
        </section>
      </main>
      {error && <p className="error" role="alert">{error}</p>}
      <footer>Recognition and the signing avatar are Sign-Speak's IRIS 5 API. The ticket is decided by plain code: the model translates, the code never guesses an item.</footer>
    </div>
  );
}
