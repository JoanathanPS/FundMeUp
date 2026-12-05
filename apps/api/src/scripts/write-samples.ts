import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { SAMPLE_DOCS } from "./demo-data";

/** Writes the demo proof PDFs into the web app so visitors can submit them in one click. */
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../web/public/samples");
mkdirSync(dir, { recursive: true });
const index = Object.entries(SAMPLE_DOCS).map(([file, d]) => {
  writeFileSync(path.join(dir, file), d.pdf());
  return { file, label: d.label, hint: d.hint };
});
writeFileSync(path.join(dir, "index.json"), JSON.stringify(index, null, 2));
console.log(`wrote ${index.length} samples to ${dir}`);
