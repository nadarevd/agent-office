import { readFileSync, existsSync, writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
export class MeadowWorker {
  constructor(private root: string) {}
  private path(name: string) {
    return join(this.root, "requests", name);
  }
  status() {
    try {
      const state = JSON.parse(
        readFileSync(join(this.root, "reports", "state.json"), "utf8"),
      );
      // Only verified priorities selected from the worker's closed set may enter chat.
      for (const report of state.reports)
        if (report.structured !== true) delete report.recommendation;
      return {
        ...state,
        paused: existsSync(this.path("paused")),
        queued: existsSync(this.path("review")),
      };
    } catch {
      return { phase: "unavailable", reports: [] };
    }
  }
  command(action: unknown) {
    if (action === "resume") {
      if (existsSync(this.path("paused"))) unlinkSync(this.path("paused"));
    } else if (action === "pause" || action === "review") {
      const path = this.path(action === "pause" ? "paused" : "review");
      if (!existsSync(path)) writeFileSync(path, "", { flag: "wx" });
    } else throw Error("Unsupported action");
    return this.status();
  }
}
export function workerFor(company: string) {
  return company === "meadow" && process.env.OFFICE_WORK
    ? new MeadowWorker(process.env.OFFICE_WORK)
    : undefined;
}
