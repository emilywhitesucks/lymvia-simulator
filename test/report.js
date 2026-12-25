/** Prints model against measurement. Run with `npm run validate`. */
import { SOURCES } from "../src/data/evidence.js";
import { validate } from "../src/engine/validation.js";
const rows = await validate();
for (const r of rows)
  console.log(
    r.verdict.padEnd(7), r.kind.padEnd(7), r.name.padEnd(52), r.value.toFixed(2).padStart(8), r.unit.padEnd(7),
    `measured ${r.bandText ?? r.band.text} · ${SOURCES[r.source].who}`,
  );
const checks = rows.filter((r) => r.kind === "check");
console.log(`\n${checks.filter((r) => r.verdict === "inside").length} of ${checks.length} independent checks inside the measured range.`);
