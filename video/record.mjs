// Records the live site, scene by scene, from a GitHub runner, and writes frames plus scene marks.
// Frames come from Chrome's screencast; build.py turns them into the video.
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
const URL = process.env.SITE || "https://dirisha-orcin.vercel.app/";
const W = 1280, H = 720;
mkdirSync("video/out/frames", { recursive: true });
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const frames = [];
const cdp = await ctx.newCDPSession(page);
cdp.on("Page.screencastFrame", async (f) => {
  const name = `video/out/frames/f${String(frames.length).padStart(6, "0")}.jpg`;
  writeFileSync(name, Buffer.from(f.data, "base64"));
  frames.push({ name: name.replace("video/out/", ""), t: f.metadata.timestamp });
  try { await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }); } catch {}
});
await page.goto(URL, { waitUntil: "networkidle" });
await page.waitForTimeout(1500);
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
const t0 = Date.now() / 1000;
const marks = [];
const mark = (name) => { marks.push({ name, t: Date.now() / 1000 - t0 }); console.log("mark", name, marks.at(-1).t.toFixed(1)); };
const pause = (ms) => page.waitForTimeout(ms);
const scroll = async (sel, block = "start") => { await page.evaluate(([s, b]) => document.querySelector(s)?.scrollIntoView({ behavior: "smooth", block: b }), [sel, block]); await pause(900); };

mark("hook");                // the empty window: who this is for
await pause(6000);
mark("problem");
await pause(6000);
mark("sample1");             // a clean order
await page.locator("button.sample").nth(0).click();
await page.waitForSelector(".said", { timeout: 60000 });
await pause(3500);
mark("ticket");              // three readings, one note, then the read-back
await page.getByRole("button", { name: "Sign the order back" }).click();
await page.waitForSelector("text=Did the driver sign yes?", { timeout: 90000 });
await pause(4000);
mark("swap");                // the driver says it's wrong: the other reading is one tap
await page.getByRole("button", { name: "Driver wants a change" }).click();
await page.waitForSelector(".fixpanel .readings button", { timeout: 30000 });
await scroll(".fixpanel", "center");
await pause(2500);
await page.locator(".fixpanel .readings button").first().click();
await pause(3000);
await scroll(".app", "start");
mark("confirm");
await page.getByRole("button", { name: "Sign the order back" }).click();
await page.waitForSelector("text=Did the driver sign yes?", { timeout: 90000 });
await pause(4000);
await page.getByRole("button", { name: "Driver signed yes" }).click();
await pause(1200);
await page.getByRole("button", { name: "Send to kitchen" }).click();
await pause(3500);
mark("sample2");             // no size given: Dirisha asks
await page.locator("button.sample").nth(1).click();
await page.waitForSelector(".ask", { timeout: 60000 });
await scroll(".ask", "center");
await pause(3500);
mark("tap");
await page.getByRole("button", { name: "Medium" }).click();
await pause(3000);
await scroll(".app", "start");
mark("sample3");             // off the menu: Dirisha asks, never guesses
await page.locator("button.sample").nth(2).click();
await page.waitForSelector(".ask", { timeout: 60000 });
await scroll(".ask", "center");
await pause(5000);
await scroll(".app", "start");
mark("spell");               // a spelled word: loose letters matched to the menu
await page.locator("button.sample").nth(3).click();
await page.waitForSelector("text=Spelled", { timeout: 60000 });
await pause(3500);
await scroll(".ask", "center");
await page.getByRole("button", { name: "Large", exact: true }).click();
await pause(3500);
mark("reply");               // the crew answers in sign
await scroll(".quick", "center");
await page.getByRole("button", { name: "Please drive to the first window." }).click();
await page.waitForTimeout(1000);
await scroll(".app", "start");
await page.waitForSelector("text=Please drive to the first window.", { timeout: 90000 });
await pause(9000);
mark("numbers");
await pause(1000);
mark("end");
await cdp.send("Page.stopScreencast");
writeFileSync("video/out/marks.json", JSON.stringify({ t0, marks, frames }, null, 1));
await browser.close();
console.log("frames", frames.length);
