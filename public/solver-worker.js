import loadHighs from "/solver/highs.mjs";
import { improveAssignments } from "/schedule-optimizer.mjs";

self.onmessage = async ({ data }) => {
  try {
    const highs = await loadHighs({ locateFile: () => new URL("/solver/highs.wasm", self.location.href).href });
    const options = { output_flag: false, time_limit: 60 };
    const result = highs.solve(data.model.lp, options);
    if (result.Status === "Optimal") {
      const assignments = {};
      for (const variable of data.model.variables) {
        if (result.Columns[variable.name]?.Primal > 0.5) assignments[variable.slotId] = variable.employeeId;
      }
      self.postMessage({ status: "success", assignments: improveAssignments(data.model, assignments, highs) });
    } else if (result.Status === "Infeasible") {
      const diagnostic = highs.solve(data.relaxed.lp, options);
      if (diagnostic.Status !== "Optimal") {
        self.postMessage({ status: "error", message: { key: "diagnosticFailed", params: { status: diagnostic.Status } } });
        return;
      }
      const shortfalls = data.relaxed.shortfalls.flatMap(({ name, label }) => {
        const amount = Math.round(diagnostic.Columns[name]?.Primal || 0);
        return amount ? [{ label, amount }] : [];
      });
      self.postMessage({ status: "infeasible", shortfalls });
    } else {
      self.postMessage({ status: "error", message: { key: "solverStopped", params: { status: result.Status } } });
    }
  } catch (error) {
    self.postMessage({ status: "error", message: { key: "solverError", params: { error: error instanceof Error ? error.message : String(error) } } });
  }
};
