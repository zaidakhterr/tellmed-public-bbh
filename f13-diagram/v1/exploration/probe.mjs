// usage: node --env-file=<path to your .env> probe.mjs requests.json
import { readFile, writeFile, appendFile } from "node:fs/promises";
const endpoint = "https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1/chat/completions";
const list = JSON.parse(await readFile(process.argv[2], "utf8"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
for (const item of list) {
  const req = typeof item === "string" ? { request: item } : item;
  const name = req.name ?? slug(req.request) + (req.photo ? "-photo" : "") + (req.labels ? "-labels" : "");
  for (let attempt = 0; attempt < 4; attempt++) {
    const t = performance.now();
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.ESPRESSO_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "espresso", messages: [{ role: "user", content: req.request }], ...(req.labels ? { labels: true } : {}), ...(req.photo ? { photo: true } : {}) }),
      signal: AbortSignal.timeout(300000),
    });
    const s = ((performance.now() - t) / 1000).toFixed(1);
    const text = await res.text();
    if (res.status === 429) { await wait(2000); continue; }
    if (!res.ok) { console.log(`${name}\t${res.status}\t${s}s\t${text.slice(0, 150)}`); await appendFile("log.tsv", `${name}\t${req.request}\t${res.status}\t${s}\n`); break; }
    const body = JSON.parse(text);
    const svg = body.choices[0].message.content;
    await writeFile(`raw/${name}.svg`, svg);
    if (body.generated_image) await writeFile(`raw/${name}.png`, Buffer.from(body.generated_image.image.b64_json, "base64"));
    const parts = [...new Set([...svg.matchAll(/data-part="([^"]+)"/g)].map((m) => m[1]))];
    const title = svg.match(/<title>([^<]*)/)?.[1] ?? "";
    const vb = svg.match(/viewBox="([^"]+)"/)?.[1] ?? "";
    console.log(`${name}\t${s}s\t${(svg.length / 1024).toFixed(0)}KB\tvb=${vb}\ttitle=${title}\tparts(${parts.length})=${parts.join(",")}${body.generated_image ? "\tPHOTO" : ""}`);
    await appendFile("log.tsv", `${name}\t${req.request}\t200\t${s}\t${parts.length}\t${title}\t${parts.join(",")}\n`);
    break;
  }
  await wait(700);
}
