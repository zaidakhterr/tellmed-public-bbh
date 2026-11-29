import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
for (const f of process.argv.slice(2)) {
  const s = await readFile(f, "utf8");
  const i = s.indexOf('data-part="body"');
  if (i < 0) { console.log(f, "no body"); continue; }
  const start = s.lastIndexOf("<g", i);
  // naive: grab until matching </g> by depth
  let depth = 0, j = start, end = -1;
  const re = /<\/?g\b[^>]*>/g; re.lastIndex = start; let m;
  while ((m = re.exec(s))) { if (m[0].startsWith("</")) { depth--; if (depth === 0) { end = re.lastIndex; break; } } else if (!m[0].endsWith("/>")) depth++; }
  const g = s.slice(start, end);
  const ds = [...g.matchAll(/ d="([^"]+)"/g)].map((x) => x[1]);
  console.log(f.replace("raw/", "").padEnd(55), "len", g.length, "paths", ds.length, createHash("md5").update(ds.join("|")).digest("hex").slice(0, 8), g.slice(0, 160).replace(/\n/g, " "));
}
