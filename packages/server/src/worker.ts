import { readFileSync, existsSync, writeFileSync, unlinkSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
export class MeadowWorker {
  constructor(
    private root: string,
    private decisions?: string,
  ) {}
  private decision(id: string) {
    if (!this.decisions || !/^[a-f0-9]{64}$/.test(id))
      throw Error("Unknown patch");
    return join(this.decisions, "review-" + id + ".json");
  }
  private path(name: string) {
    return join(this.root, "requests", name);
  }
  status() {
    try {
      const state = JSON.parse(
        readFileSync(join(this.root, "reports", "state.json"), "utf8"),
      );
      const c = state.candidate;
      if (c?.id) {
        const digest = createHash("sha256")
          .update(c.base + "\0" + c.patch)
          .digest("hex");
        if (c.base !== state.reports[0]?.commit || digest !== c.id)
          delete state.candidate;
        else {
          const file = this.decision(c.id);
          if (existsSync(file))
            c.status = JSON.parse(readFileSync(file, "utf8")).status;
        }
      }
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
    if (
      action &&
      typeof action === "object" &&
      "decision" in action &&
      "id" in action
    ) {
      const state = this.status(),
        c = state.candidate;
      if (
        !c?.id ||
        c.id !== action.id ||
        c.status !== "Awaiting approval" ||
        state.phase !== "ready" ||
        !["Approved", "Rejected"].includes(String(action.decision))
      )
        throw Error("Stale review");
      writeFileSync(
        this.decision(c.id),
        JSON.stringify({
          id: c.id,
          base: c.base,
          status: String(action.decision),
          at: new Date().toISOString(),
        }),
        { flag: "wx", mode: 0o600 },
      );
    } else if (action === "resume") {
      if (existsSync(this.path("paused"))) unlinkSync(this.path("paused"));
    } else if (action === "pause" || action === "review") {
      const path = this.path(action === "pause" ? "paused" : "review");
      if (!existsSync(path)) writeFileSync(path, "", { flag: "wx" });
    } else throw Error("Unsupported action");
    return this.status();
  }
}
export function workerFor(company: string, decisions?: string) {
  return company === "meadow" && process.env.OFFICE_WORK
    ? new MeadowWorker(process.env.OFFICE_WORK, decisions)
    : undefined;
}
