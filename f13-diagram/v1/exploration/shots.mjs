import puppeteer from "puppeteer-core";

const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on("pageerror", (e) => console.log("page error:", e.message));
page.on("console", (m) => {
  if (m.type() === "error" || m.type() === "warn") console.log("console:", m.text().slice(0, 200));
});
page.on("requestfailed", (r) => console.log("failed", r.url()));
page.on("response", (r) => { if (r.status() >= 400) console.log("status", r.status(), r.url()); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const tap = async (text) => {
  const [b] = await page.$$(`xpath/.//button[normalize-space(.)="${text}"]`);
  if (!b) return console.log("no button", text);
  await b.tap();
};
const shot = (name, fullPage = false) => page.screenshot({ path: `shots/${name}.png`, fullPage });
const steps = process.argv[2] ?? "all";

await page.goto("http://localhost:5174/?atlas");
await wait(1500);
await shot("a1-stack-default");
await shot("a1-stack-default-full", true);
await tap("Organs");
await tap("Blood vessels");
await tap("Nerves");
await wait(800);
await shot("a2-skeleton-nerves");
for (const l of ["Nerves", "Organs", "Digestive", "Respiratory", "Urinary", "Endocrine", "Lymphatic", "Blood vessels"]) await tap(l);
await wait(800);
await shot("a3-all-internal");
await tap("Muscles");
await wait(800);
await shot("a4-all-plus-muscles");
await tap("Kidneys");
await wait(2200);
await shot("a5-focus-kidneys");
console.log("overflow", await page.evaluate(() => document.documentElement.scrollWidth > innerWidth));
if (steps === "all") {
  await tap("One at a time");
  await wait(1500);
  await shot("b1-single-skeleton");
  await tap("Femur");
  await wait(2200);
  await shot("b2-single-femur");
  await tap("Blood vessels");
  await wait(1800);
  await shot("b3-single-circulatory");
  await tap("Skeleton, photo");
  await wait(1800);
  await shot("b4-photo-skeleton");
  await tap("Pelvis");
  await wait(2200);
  await shot("b5-photo-pelvis");
  await tap("Muscles, photo");
  await wait(1800);
  await shot("b6-photo-muscles");
  await tap("Muscles, back");
  await wait(1800);
  await shot("b7-muscles-back", true);
  console.log("overflow", await page.evaluate(() => document.documentElement.scrollWidth > innerWidth));
}
await browser.close();
