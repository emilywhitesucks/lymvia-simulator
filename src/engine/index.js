/** Chooses the engine for a set of inputs. Version 1 files keep their original solver. */
import { simulate as simulateClassic } from "./classic.js";
import { simulateChain } from "./lymphatic.js";

export function simulate(p, options = {}) {
  if (p.engine === "classic") return simulateClassic(p, options.dt ?? 0.05);
  return simulateChain(p, options);
}
