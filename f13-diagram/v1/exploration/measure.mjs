import puppeteer from "puppeteer-core";
import { readFile } from "node:fs/promises";
const ref = { x: -13.8, y: 66 };
const files = { skeleton: "the-human-skeleton-labelled", musclesF: "the-muscles-of-the-human-body-front-view", musclesB: "the-major-muscles-of-the-human-body-from-the-back", organs: "organs-of-the-human-body", nerves: "the-nervous-system", circ: "the-circulatory-system", digest: "the-digestive-system", resp: "the-respiratory-system", lymph: "the-lymphatic-system", urinary: "the-urinary-system", endo: "the-male-endocrine-system" };
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
const page = await browser.newPage();
const rows = {};
for (const [name, f] of Object.entries(files)) {
  const s = await readFile(`raw/${f}.svg`, "utf8");
  const i = s.indexOf('data-part="body"');
  const pts = [...s.slice(i, i + 3000).matchAll(/(-?\d+\.?\d*)[ ,](-?\d+\.?\d*)/g)].slice(0, 6).map((m) => [+m[1], +m[2]]);
  await page.setContent(s);
  const boxes = await page.evaluate(() => {
    const out = {};
    for (const g of document.querySelectorAll("[data-part]")) {
      const id = g.getAttribute("data-part"); const b = g.getBBox();
      const o = out[id] ?? [Infinity, Infinity, -Infinity, -Infinity];
      out[id] = [Math.min(o[0], b.x), Math.min(o[1], b.y), Math.max(o[2], b.x + b.width), Math.max(o[3], b.y + b.height)];
    }
    return out;
  });
  const k = pts[0][1] / ref.y, dx = pts[0][0] - ref.x * k;
  rows[name] = { k, dx, pts: pts.slice(0, 3).map(([x, y]) => [((x - dx) / k).toFixed(2), (y / k).toFixed(2)].join(",")).join(" ") };
  for (const [id, b] of Object.entries(boxes)) rows[name][id] = [(b[0] - dx) / k, b[1] / k, (b[2] - dx) / k, b[3] / k].map((n) => Math.round(n));
}
const show = ["body", "brain", "skull", "heart", "lungs", "lung", "ribs", "liver", "stomach", "kidneys", "kidney", "bladder", "pelvis", "spinal-cord", "vertebral-column", "aorta", "pancreas", "small-intestine", "large-intestine", "trachea", "thymus", "spleen", "diaphragm"];
for (const [name, r] of Object.entries(rows)) {
  console.log(`## ${name} k=${r.k.toFixed(3)} dx=${r.dx.toFixed(2)} first pts(canon)=${r.pts}`);
  console.log("   " + show.filter((id) => r[id]).map((id) => `${id}[${r[id].join(",")}]`).join(" "));
}
await browser.close();
