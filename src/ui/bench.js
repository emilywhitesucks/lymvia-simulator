import { CURVES, ENDPOINTS } from "../data/fields.js";
import { byId } from "./dom.js";
import { state } from "./state.js";

export function fillBench() {
  for (const e in ENDPOINTS) {
    byId(e).value = state.params[e] ?? "";
  }
  for (const e of CURVES) {
    byId(e).value = state.params[e].map((e) => e.join(", ")).join("\n");
  }
  byId("testNote").value = state.params.testNote;
  byId("fixture").value = state.params.fixture;
  byId("axis").value = "strain";
  byId("gauge").disabled = true;
  byId("gauge").value = "";
}

export function benchMessage(e, t = false) {
  byId("benchMsg").textContent = e;
  byId("benchMsg").classList.toggle("warn", t);
}
