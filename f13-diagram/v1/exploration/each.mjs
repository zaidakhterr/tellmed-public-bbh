// Shoots each stackable layer alone on the outline in the Layers view.
import puppeteer from "puppeteer-core";

const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on("pageerror", (e) => console.log("page error:", e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const tap = async (text) => {
  const [b] = await page.$$(`xpath/.//button[normalize-space(.)="${text}"]`);
  if (!b) return console.log("no button", text);
  await b.tap();
};
await page.goto("http://localhost:5174/?atlas");
await wait(1500);
for (const l of ["Skeleton", "Organs", "Blood vessels"]) await tap(l);
const names = ["Skeleton", "Muscles", "Organs", "Blood vessels", "Nerves", "Digestive", "Respiratory", "Lymphatic", "Urinary", "Endocrine"];
for (const [i, l] of names.entries()) {
  await tap(l);
  await wait(900);
  const stage = await page.$(".rounded-2xl.bg-white");
  await stage.screenshot({ path: `shots/e${i}-${l.replace(/ /g, "-").toLowerCase()}.png` });
  await tap(l);
}
await browser.close();
