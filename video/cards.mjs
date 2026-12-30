// Renders the numbers card and the end card as 1280x720 PNGs from plain HTML.
import { chromium } from "playwright";
import { readFileSync, mkdirSync } from "node:fs";
mkdirSync("video/out", { recursive: true });
const n = JSON.parse(readFileSync("video/numbers.json", "utf8"));
const base = `font-family: Inter, DejaVu Sans, sans-serif; margin:0; width:1280px; height:720px; background:#f4f6fb; color:#0f172a; display:flex; align-items:center; justify-content:center;`;
const mark = `<svg width="64" height="64" viewBox="0 0 34 34"><rect x="1" y="1" width="32" height="32" rx="9" fill="#1E4FD8"/><rect x="8" y="9" width="18" height="16" rx="3" fill="none" stroke="#fff" stroke-width="2.2"/><path d="M8 15h18" stroke="#fff" stroke-width="2.2"/><path d="M13 21c1.2 1.4 2.5 2 4 2s2.8-.6 4-2" stroke="#9EC1FF" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`;
const stat = (big, small) => `<div style="background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:26px 28px;box-shadow:0 6px 24px rgba(15,23,42,.06)"><div style="font-size:52px;font-weight:700;letter-spacing:-.02em">${big}</div><div style="font-size:20px;color:#475569;margin-top:6px;line-height:1.35">${small}</div></div>`;
const numbers = `<html><body style="${base}"><div style="width:1120px"><div style="font-size:22px;color:#1e4fd8;font-weight:700;letter-spacing:.06em;text-transform:uppercase">Measured, not claimed</div><div style="font-size:40px;font-weight:700;margin:8px 0 26px;letter-spacing:-.01em">${n.title}</div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:18px">${n.stats.map((s) => stat(s[0], s[1])).join("")}</div><div style="margin-top:22px;font-size:18px;color:#64748b">${n.footnote}</div></div></body></html>`;
const end = `<html><body style="${base}"><div style="text-align:center">${mark}<div style="font-size:64px;font-weight:800;letter-spacing:-.02em;margin-top:10px">Dirisha</div><div style="font-size:24px;color:#475569;margin-top:6px">A drive-thru window you can sign to</div><div style="margin-top:34px;font-size:22px;line-height:1.8"><div>Try it: <b>dirisha-orcin.vercel.app</b></div><div>Code: <b>github.com/DrApkFile/dirisha</b></div></div><div style="margin-top:30px;display:inline-block;background:#eaf0ff;color:#23408f;padding:10px 18px;border-radius:999px;font-size:18px;font-weight:600">Built on Sign-Speak IRIS 5 · IRIS 5 Sign Language AI Hackathon</div></div></body></html>`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
for (const [name, html] of [["numbers", numbers], ["endcard", end]]) {
  await p.setContent(html);
  await p.screenshot({ path: `video/out/${name}.png` });
}
await b.close();
