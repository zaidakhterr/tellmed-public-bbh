// node overlay.mjs out.png base.svg layer.svg[:opacity] ...  -> stacks layers in canonical frame
import puppeteer from "puppeteer-core";
import { readFile } from "node:fs/promises";
const [out, ...specs] = process.argv.slice(2);
const ref = { x: -13.8, y: 66 };
const layers = [];
for (const spec of specs) {
  const [f, op = "1"] = spec.split(":");
  const s = await readFile(f, "utf8");
  const i = s.indexOf('data-part="body"');
  const m = s.slice(i).match(/(?:d="M|points=")(-?[\d.]+)[ ,](-?[\d.]+)/);
  const x = +m[1], y = +m[2]; const k = y / ref.y; const dx = x - ref.x * k;
  console.log(f, "k", k.toFixed(3), "dx", dx.toFixed(2));
  // canonical box -130 -10 260 500 -> layer coords
  const vb = [-130 * k + dx, -10 * k, 260 * k, 500 * k].join(" ");
  layers.push({ svg: s.replace(/viewBox="[^"]+"/, `viewBox="${vb}"`).replace(/ width="[\d.]+"/, "").replace(/ height="[\d.]+"/, ""), op });
}
const css = `.L{position:absolute;inset:0} .L svg{width:520px;height:1000px} [data-labels],[data-role=title],[data-role=background],[data-part=key]{display:none} .L:not(:first-child) [data-part=body] *{stroke:red!important;stroke-width:3px!important;fill:none!important}`;
const html = `<html><head><style>${css}</style></head><body style="margin:0;background:#fff"><div style="position:relative;width:520px;height:1000px">${layers.map((l) => `<div class=L style="opacity:${l.op}">${l.svg}</div>`).join("")}</div></body></html>`;
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 520, height: 1000 });
await page.setContent(html);
await page.screenshot({ path: out });
await browser.close();
