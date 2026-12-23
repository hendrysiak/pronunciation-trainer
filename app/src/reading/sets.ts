import { caughtWords, loadCatalogue, loadExerciseSets, type Attempt } from "@pronunciation-trainer/core";
import catalogueJson from "../../../content/error-catalogue.v1.json";
import setsJson from "../../../content/exercise-sets.v1.json";

const catalogue = loadCatalogue(catalogueJson);
const sets = loadExerciseSets(setsJson, catalogue);

/** The words of these recordings with a weak sound or a low score, each once, the weakest first. */
export function weakWords(attempts: readonly Attempt[]): string[] {
  const caught = attempts.flatMap((a) => caughtWords(catalogue, sets, a)).sort((a, b) => a.score - b.score);
  return [...new Set(caught.map((c) => c.word.toLowerCase()))];
}
