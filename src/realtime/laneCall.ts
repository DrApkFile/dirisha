// One live Sign-Speak call for the car at the window: the camera goes up, the avatar comes back,
// and signing starts and stops recognition by itself (Sign Activity Detection with autotrigger).
import { readEvent, type ServerEvent } from "./events";

const CALLS = "https://api.sign-speak.com/v1/realtime/calls";

export interface LaneCallHandlers {
  onEvent: (e: ServerEvent) => void;
  onAvatar: (stream: MediaStream) => void;
  onState: (s: "connecting" | "waiting" | "live" | "ended") => void;
}

export interface LaneCall {
  /** Sends text for the avatar to sign to the driver. */
  sign: (text: string) => void;
  /** Starts or stops recognition by hand, for when hands-free detection is not wanted. */
  startSigning: () => void;
  stopSigning: () => void;
  hangUp: () => Promise<void>;
  readonly camera: MediaStream;
}

interface Minted {
  clientSecret: string;
  iceServers: RTCIceServer[];
}

async function mint(avatar: string): Promise<Minted> {
  const res = await fetch("/api/client-secret", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ avatar }) });
  const json = (await res.json()) as Minted & { error?: { code: string; message: string } };
  if (!res.ok || !json.clientSecret) throw new Error(json.error ? `${json.error.code}: ${json.error.message}` : `client secret failed (${res.status})`);
  return json;
}

export async function openLaneCall(avatar: string, h: LaneCallHandlers): Promise<LaneCall> {
  h.onState("connecting");
  const { clientSecret, iceServers } = await mint(avatar);
  const camera = await navigator.mediaDevices.getUserMedia({ audio: true, video: { width: { ideal: 640 }, height: { ideal: 480 } } });

  const pc = new RTCPeerConnection({ iceServers });
  const channel = pc.createDataChannel("sign-speak-events");
  channel.onmessage = (m) => {
    const e = readEvent(m.data);
    if (!e) return;
    if (e.type === "session.waiting") h.onState("waiting");
    if (e.type === "session.admitted") h.onState("live");
    if (e.type === "session.ended") h.onState("ended");
    h.onEvent(e);
  };
  pc.ontrack = (t) => {
    if (t.track.kind === "video") h.onAvatar(t.streams[0] ?? new MediaStream([t.track]));
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "failed" || pc.connectionState === "closed") h.onState("ended");
  };
  // Audio before video: the server reads the first media section as audio and the second as video.
  camera.getAudioTracks().forEach((t) => pc.addTrack(t, camera));
  if (camera.getAudioTracks().length === 0) pc.addTransceiver("audio");
  camera.getVideoTracks().forEach((t) => pc.addTrack(t, camera));

  // Wait for ICE gathering so no trickle step is needed (allowed by the API).
  await pc.setLocalDescription(await pc.createOffer());
  await new Promise<void>((resolve) => {
    if (pc.iceGatheringState === "complete") return resolve();
    const done = () => pc.iceGatheringState === "complete" && resolve();
    pc.addEventListener("icegatheringstatechange", done);
    setTimeout(resolve, 4000);
  });
  const res = await fetch(CALLS, {
    method: "POST",
    headers: { Authorization: `Bearer ${clientSecret}`, "Content-Type": "application/sdp" },
    body: pc.localDescription?.sdp ?? "",
  });
  if (res.status !== 201) {
    camera.getTracks().forEach((t) => t.stop());
    pc.close();
    throw new Error(`Sign-Speak would not open the call (${res.status}): ${(await res.text()).slice(0, 200)}`);
  }
  const location = res.headers.get("Location");
  const callUrl = location ? new URL(location, CALLS).toString() : null;
  await pc.setRemoteDescription({ type: "answer", sdp: await res.text() });

  const send = (event: Record<string, unknown>) => {
    if (channel.readyState === "open") channel.send(JSON.stringify({ event_id: crypto.randomUUID(), ...event }));
  };
  // A live call is paid by the minute, so the window closes itself after three minutes.
  const MAX_CALL_MS = 3 * 60_000;
  let ended = false;
  const hangUp = async () => {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    if (callUrl) await fetch(callUrl, { method: "DELETE", headers: { Authorization: `Bearer ${clientSecret}` } }).catch(() => undefined);
    camera.getTracks().forEach((t) => t.stop());
    pc.close();
    h.onState("ended");
  };
  const timer = setTimeout(() => void hangUp(), MAX_CALL_MS);
  return {
    camera,
    sign: (text) => send({ type: "slg.render", text: text.slice(0, 10000) }),
    startSigning: () => send({ type: "slr.start" }),
    stopSigning: () => send({ type: "slr.stop" }),
    hangUp,
  };
}
