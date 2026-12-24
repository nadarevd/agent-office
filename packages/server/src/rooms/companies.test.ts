import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  existsSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Companies, teamFor } from "../companies";
import { MeadowWorker, workerFor } from "../worker";
import { MemoryStore } from "../memory/MemoryStore";

it("keeps the original Meadow DB, isolates company notes, hires and chat, and rejects unknown IDs", async () => {
  const root = mkdtempSync(join(tmpdir(), "companies-"));
  const companies = new Companies(root);
  const a = new MemoryStore(),
    b = new MemoryStore();
  try {
    const second = companies.create("Career");
    expect(() => companies.create("career")).toThrow();
    expect(() => companies.get("../meadow")).toThrow();
    expect(new Companies(root).get(second.id).name).toBe("Career");
    expect(teamFor("meadow")).toHaveLength(5);
    expect(companies.get("meadow").root).toBe(root);
    await a.initialize(join(root, "office-memory.db"));
    await b.initialize(join(companies.get(second.id).root, "office-memory.db"));
    await a.pin("Decision", "Meadow only");
    await a.saveChat({ sender: "User", text: "private" });
    await b.hire("eve", "Eve", "Editor");
    expect(await a.staff()).toHaveLength(0);
    expect((await b.staff())[0].role).toBe("Editor");
    expect(await b.notes()).toHaveLength(0);
    expect(await b.recentChat()).toHaveLength(0);
  } finally {
    await a.close();
    await b.close();
    rmSync(root, { recursive: true, force: true });
  }
});

it("limits jobs to fixed controls and filters unvalidated model recommendations", () => {
  const root = mkdtempSync(join(tmpdir(), "office-worker-"));
  const prev = process.env.OFFICE_WORK;
  try {
    process.env.OFFICE_WORK = root;
    expect(workerFor("other")).toBeUndefined();
    expect(workerFor("meadow")).toBeDefined();
    mkdirSync(join(root, "reports"));
    mkdirSync(join(root, "requests"));
    writeFileSync(
      join(root, "reports", "state.json"),
      JSON.stringify({
        reports: [
          { recommendation: "old unverified reply" },
          { structured: true, recommendation: "selected finding" },
        ],
      }),
    );
    const worker = new MeadowWorker(root);
    expect(worker.status().reports[0].recommendation).toBeUndefined();
    expect(worker.status().reports[1].recommendation).toBe("selected finding");
    expect(() => worker.command("../bad")).toThrow();
    expect(existsSync(join(root, "bad"))).toBe(false);
    expect(worker.command("review").queued).toBe(true);
    expect(worker.command("review").queued).toBe(true);
    expect(worker.command("pause").paused).toBe(true);
    expect(worker.command("resume").paused).toBe(false);
  } finally {
    if (prev === undefined) delete process.env.OFFICE_WORK;
    else process.env.OFFICE_WORK = prev;
    rmSync(root, { recursive: true, force: true });
  }
});

it("binds a single review decision to an unchanged base and patch", () => {
  const root = mkdtempSync(join(tmpdir(), "office-fix-"));
  try {
    mkdirSync(join(root, "reports"));
    const base = "a".repeat(40),
      patch = "diff";
    const id = require("node:crypto")
      .createHash("sha256")
      .update(base + "\0" + patch)
      .digest("hex");
    const worker = new MeadowWorker(root, root);
    const save = (text: string) =>
      writeFileSync(
        join(root, "reports", "state.json"),
        JSON.stringify({
          phase: "ready",
          candidate: { id, base, patch: text, status: "Awaiting approval" },
          reports: [{ commit: base }],
        }),
      );
    save("altered");
    expect(() => worker.command({ decision: "Approved", id })).toThrow();
    save(patch);
    expect(() => worker.command({ decision: "Approved", id: "bad" })).toThrow();
    expect(worker.command({ decision: "Approved", id }).candidate.status).toBe(
      "Approved",
    );
    expect(() => worker.command({ decision: "Rejected", id })).toThrow();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
