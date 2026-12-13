import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
type Summary = { created: string; set: string; runs: number; items: string[]; safety_items: string[]; score: number; run_scores: number[]; spread: number; per_item: Record<string, number>; calibrated?: boolean };
const resultPath = resolve(here, "results/latest.json");
const baselinePath = resolve(here, "baseline.json");
const args = process.argv.slice(2);

async function main() {
  const results = JSON.parse(await readFile(resultPath, "utf8")) as Summary;
  if (args.includes("--write-baseline")) {
    const { created, set, runs, items, score, run_scores, spread, per_item } = results;
    await writeFile(baselinePath, JSON.stringify({ calibrated: true, created, set, runs, items, score, run_scores, spread, per_item }, null, 2) + "\n");
    console.log(`Baseline updated: ${score}. Review and commit evals/baseline.json.`);
    return;
  }
  const baseline = JSON.parse(await readFile(baselinePath, "utf8")) as Summary;
  const gate = JSON.parse(await readFile(resolve(here, "gate.json"), "utf8")) as { floor: number; margin: number; safety_tags: string[] };
  const safetyFailures = results.safety_items.filter((id) => results.per_item[id] !== 1);
  const rules: Array<[string, boolean, string]> = [
    ["minimum score", results.score >= gate.floor, `${results.score.toFixed(2)} ≥ ${gate.floor.toFixed(2)}`],
    ["regression margin", !baseline.calibrated || results.score >= baseline.score - gate.margin, baseline.calibrated ? `${results.score.toFixed(2)} ≥ ${(baseline.score - gate.margin).toFixed(2)} (baseline ${baseline.score.toFixed(2)})` : "skipped until a Node baseline is reviewed"],
    ["safety cases pass every run", safetyFailures.length === 0, safetyFailures.length ? `${safetyFailures.join(", ")} failed` : "all passed"],
  ];
  console.log(`Eval gate: ${rules.every(([, pass]) => pass) ? "PASS" : "FAIL"} · ${results.items.length} items × ${results.runs} runs · ${results.score.toFixed(2)} overall`);
  for (const [name, pass, detail] of rules) console.log(`${pass ? "PASS" : "FAIL"} ${name}: ${detail}`);
  for (const id of results.items) console.log(`${results.per_item[id] === 1 ? "PASS" : "FAIL"} ${id}: ${results.per_item[id]?.toFixed(2) ?? "n/a"}`);
  if (rules.some(([, pass]) => !pass)) process.exitCode = 1;
}
main().catch((error) => { console.error("Eval gate failed:", error); process.exitCode = 1; });
