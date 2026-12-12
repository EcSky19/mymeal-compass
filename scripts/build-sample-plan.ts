/**
 * Regenerates src/data/sample-mediterranean-plan.json from the bundled PDF using the
 * same deterministic parser the app uses. Run: npm run build:sample
 */
import fs from "node:fs";
import path from "node:path";
import { extractText, getDocumentProxy } from "unpdf";
import { parseMealPlanText } from "../src/lib/import/heuristic";
import { validatePlan } from "../src/lib/nutrition/validate";

async function main() {
  const file = path.join(process.cwd(), "tests/fixtures/sample-mediterranean-plan.pdf");
  const pdf = await getDocumentProxy(new Uint8Array(fs.readFileSync(file)));
  const { text } = await extractText(pdf, { mergePages: true });
  const { plan, unparsed } = parseMealPlanText(text);
  if (unparsed.length) throw new Error(`Unparsed lines: ${unparsed.join(" / ")}`);
  const v = validatePlan(plan);
  const blocking = v.issues.filter((i) => i.severity !== "info");
  if (blocking.length) throw new Error(blocking.map((i) => i.message).join("\n"));
  plan.description = "Greek & Turkish inspired, 7 days, 28 meals. About 1,750 kcal and 115–130 g protein per day.";
  fs.writeFileSync(path.join(process.cwd(), "src/data/sample-mediterranean-plan.json"), JSON.stringify(plan, null, 1) + "\n");
  console.log(`Wrote ${plan.meals.length} meals, average ${v.average_kcal} kcal / ${v.average_protein_g} g protein`);
}
main();
