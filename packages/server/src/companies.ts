import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { data } from "./runtime";

export type Company = { id: string; name: string };
const initial = { id: "meadow", name: "Meadow" };
export class Companies {
  constructor(private root: string) {}
  private get file() {
    return resolve(this.root, "companies.json");
  }
  list(): Company[] {
    return existsSync(this.file)
      ? JSON.parse(readFileSync(this.file, "utf8"))
      : [initial];
  }
  get(id: unknown) {
    const company = this.list().find((c) => c.id === id);
    if (!company) throw Error("Unknown company");
    return {
      ...company,
      root:
        company.id === "meadow"
          ? this.root
          : resolve(this.root, "companies", company.id),
    };
  }
  create(input: unknown) {
    const name = typeof input === "string" ? input.trim() : "";
    const all = this.list();
    if (
      !name ||
      name.length > 36 ||
      /[\x00-\x1f]/.test(name) ||
      all.length >= 12 ||
      all.some((c) => c.name.toLowerCase() === name.toLowerCase())
    )
      throw Error("Choose a unique company name (up to 12 companies).");
    const company = { id: randomUUID(), name };
    mkdirSync(this.root, { recursive: true });
    writeFileSync(this.file + ".tmp", JSON.stringify([...all, company]), {
      mode: 0o600,
    });
    renameSync(this.file + ".tmp", this.file);
    return company;
  }
}
export const companies = new Companies(data);
export const meadowTeam = [
  ["alice", "Alice", "iOS Engineer"],
  ["bob", "Bob", "Product Manager"],
  ["maya", "Maya", "UI Designer"],
  ["nia", "Nia", "QA Engineer"],
  ["leo", "Leo", "Infrastructure Engineer"],
];
export function teamFor(id: string) {
  return id === "meadow"
    ? meadowTeam
    : [
        ["alice", "Alice", "Researcher"],
        ["bob", "Bob", "Coordinator"],
      ];
}
