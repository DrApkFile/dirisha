"""Head-shake check for "no": tracks the signer's head turn (yaw) with MediaPipe's face landmarker and
measures how much the head swings side to side. Usage: python3 -I scripts/headshake.py MODEL CLIP..."""
import sys, json, math
import numpy as np, cv2, mediapipe as mp
from mediapipe.tasks import python as mpt
from mediapipe.tasks.python import vision

def yaw_series(model, path):
    opts = vision.FaceLandmarkerOptions(base_options=mpt.BaseOptions(model_asset_path=model), running_mode=vision.RunningMode.VIDEO,
                                        output_facial_transformation_matrixes=True, num_faces=1)
    out = []
    with vision.FaceLandmarker.create_from_options(opts) as lm:
        cap = cv2.VideoCapture(path); fps = cap.get(cv2.CAP_PROP_FPS) or 30; i = 0
        while True:
            ok, frame = cap.read()
            if not ok: break
            img = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
            r = lm.detect_for_video(img, int(i * 1000 / fps)); i += 1
            if r.facial_transformation_matrixes:
                m = np.array(r.facial_transformation_matrixes[0])
                out.append(math.degrees(math.atan2(-m[2, 0], math.hypot(m[0, 0], m[1, 0]))))
            else: out.append(None)
        cap.release()
    return out, fps

def shake_score(yaws):
    y = np.array([v for v in yaws if v is not None])
    if len(y) < 10: return {"frames": len(y), "range": 0, "swings": 0}
    y = np.convolve(y, np.ones(3) / 3, mode="valid")
    d = np.diff(y); turns = 0; last = 0; ext = y[0]; amp = []
    for k in range(1, len(y)):
        s = np.sign(d[k - 1]) if k - 1 < len(d) else 0
        if s and last and s != last:
            amp.append(abs(y[k - 1] - ext)); ext = y[k - 1]
        if s: last = s
    big = [a for a in amp if a >= 4]
    return {"frames": int(len(y)), "range": round(float(y.max() - y.min()), 1), "swings": len(big)}

model = sys.argv[1]
for p in sys.argv[2:]:
    ys, fps = yaw_series(model, p)
    print(json.dumps({"clip": p, **shake_score(ys)}))
