// A light check on the live camera, the kind sign products give before they read: is there enough light,
// and is the picture still enough? It runs in the browser on a tiny copy of the frame and costs nothing.
// It never blocks the order; it only tells the driver what would help IRIS 5 read her signing.
export interface FrameCheck { readonly brightness: number; readonly hint: string | null }

export function checkFrame(video: HTMLVideoElement, canvas: HTMLCanvasElement): FrameCheck | null {
  const w = 64, h = 48;
  if (!video.videoWidth) return null;
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data;
  let sum = 0;
  for (let i = 0; i < px.length; i += 4) sum += 0.299 * px[i]! + 0.587 * px[i + 1]! + 0.114 * px[i + 2]!;
  const brightness = sum / (w * h);
  return { brightness, hint: lightHint(brightness) };
}

export function lightHint(brightness: number): string | null {
  if (brightness < 45) return "It's dark here. Turning on the car's cabin light helps the window read your signing.";
  if (brightness > 235) return "The picture is washed out. Angling away from direct light helps the window read your signing.";
  return null;
}
