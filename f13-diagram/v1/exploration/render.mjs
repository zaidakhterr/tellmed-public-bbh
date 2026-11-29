// node render.mjs out-dir file1.svg ... : renders PNGs, prints body bbox
import puppeteer from "puppeteer-core";
import { readFile, mkdir } from "node:fs/promises";
import { basename } from "node:path";
const [out, ...files] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 900, height: 900 });
for (const f of files) {
  const svg = await readFile(f, "utf8");
  await page.setContent(`<html><body style="margin:0;background:#fff"><div id=h style="width:900px">${svg}</div></body></html>`);
  const info = await page.evaluate(() => {
    const s = document.querySelector("svg"); s.setAttribute("width", "900"); s.removeAttribute("height"); s.style.height = "auto";
    const b = document.querySelector('[data-part="body"]');
    const bb = b ? b.getBBox() : null;
    const desc = document.querySelector("desc")?.textContent ?? "";
    return { bb: bb && [bb.x, bb.y, bb.width, bb.height].map((n) => Math.round(n)), desc: desc.slice(0, 300), h: s.getBoundingClientRect().height };
  });
  await page.setViewport({ width: 900, height: Math.ceil(info.h) || 900 });
  await page.screenshot({ path: `${out}/${basename(f, ".svg")}.png` });
  console.log(basename(f), JSON.stringify(info));
}
await browser.close();
