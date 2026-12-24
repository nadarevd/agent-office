import React, { useEffect, useState } from "react";
import { faces, getColyseusRoom } from "./game/Game";
export const company =
  new URLSearchParams(location.search).get("company") || "meadow";
type Office = { id: string; name: string };
export function CompanyMenu() {
  const [all, setAll] = useState<Office[]>([]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch("/api/offices")
      .then((r) => r.json())
      .then(setAll)
      .catch(() => setError("Reconnect to load offices."));
  }, []);
  const go = (id: string) =>
    location.assign("/?company=" + encodeURIComponent(id));
  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await fetch("/api/offices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await r.json();
      if (!r.ok) {
        setError(data.error);
        return;
      }
      go(data.id);
    } catch {
      setError("Unable to create office.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <select
        className="company"
        aria-label="Company"
        value={company}
        onChange={(e) => {
          if (e.target.value === "new") {
            setAdding(true);
            setError("");
          } else go(e.target.value);
        }}
      >
        {all.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
        <option value="new">+ New company</option>
      </select>
      {adding && (
        <form className="new-company" onSubmit={create}>
          <strong>New company</strong>
          <p>
            Start a separate team with its own chat, tasks and notes. Meadow’s
            worker stays in Meadow.
          </p>
          <input
            aria-label="Company name"
            maxLength={36}
            placeholder="Company name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          {error && <p role="alert">{error}</p>}
          <div>
            <button type="button" onClick={() => setAdding(false)}>
              Cancel
            </button>
            <button disabled={busy || !name.trim()}>Create</button>
          </div>
        </form>
      )}
    </>
  );
}

export type MemberProfile = {
  id: string;
  name: string;
  role: string;
  avatar: number;
};
export function Hire({
  error,
  member,
}: {
  error: string;
  member?: MemberProfile;
}) {
  const [name, rename] = useState(member?.name ?? ""),
    [role, describe] = useState(member?.role ?? ""),
    [avatar, pick] = useState(member?.avatar ?? 7);
  return (
    <details className="hire">
      <summary>{member ? "Edit teammate" : "+ Add teammate"}</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          getColyseusRoom()?.send(member ? "edit-member" : "hire", {
            id: member?.id,
            name,
            role,
            avatar,
          });
        }}
      >
        <input
          aria-label="First name"
          placeholder="First name"
          required
          pattern="[a-zA-Z]{2,16}"
          maxLength={16}
          value={name}
          onChange={(e) => rename(e.target.value)}
        />
        <input
          aria-label="Role"
          placeholder="Role"
          required
          maxLength={48}
          value={role}
          onChange={(e) => describe(e.target.value)}
        />
        <fieldset className="cast">
          <legend>Character</legend>
          {faces.map((src, i) => (
            <button
              type="button"
              key={i}
              aria-label={"Character " + (i + 1)}
              aria-pressed={i === avatar}
              onClick={() => pick(i)}
            >
              <img src={src} alt="" />
            </button>
          ))}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <div>
          <button disabled={!role.trim() || !name.trim()}>
            {member ? "Save changes" : "Add teammate"}
          </button>
        </div>
      </form>
    </details>
  );
}
type Report = {
  at: number;
  commit: string;
  files: number;
  testFiles: number;
  diagnostics: number;
  compiler: string;
  recommendation?: string;
  total: number;
  findings: { title: string; owner: string; location: string }[];
};
export type Worker = {
  candidate?: {
    id?: string;
    status: string;
    base: string;
    failed: string[];
    count: number;
    patch: string;
  };
  phase: string;
  paused: boolean;
  queued: boolean;
  checked?: number;
  next: number;
  retryAfter: number;
  reports: Report[];
};
const when = (t: number) =>
  new Date(t * 1000).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
export function Reviews({
  worker: w,
  live,
  error,
}: {
  worker: Worker;
  live: boolean;
  error: string;
}) {
  const send = (action: string) => getColyseusRoom()?.send("worker", action);
  const fix = w.candidate;
  const busy = [
    "checking",
    "fetching",
    "triage",
    "investigating",
    "implementing",
    "testing",
  ].includes(w.phase);
  const phase = (
    {
      investigating: "Nia is reproducing failures",
      implementing: "Alice is preparing the patch",
      testing: "Nia is testing the patch",
      fetching: "Leo is fetching main",
      checking: "Nia is checking Swift",
      triage: "Bob is reviewing findings",
      ready: "Watching main",
      failed: "Review failed · automatic retry",
      waiting: "Waiting for memory",
      paused: "Paused",
      unavailable: "Unavailable",
    } as Record<string, string>
  )[w.phase];
  return (
    <article className="reviews">
      {fix && (
        <div className="candidate">
          <strong>Profile links · {fix.status}</strong>
          {fix.id && (
            <>
              <p>
                Meadow uses this code when someone saves a website on their
                profile and when the profile header shows the link.
              </p>
              <strong>Before and after · examples from the patch</strong>
              {fix.failed.includes("UppercaseWWW") && (
                <div role="group" className="example">
                  <b>Profile header</b>
                  <p>
                    Hide the leading www. regardless of capitalization. The link
                    still opens the same page.
                  </p>
                  <code>https://WWW.Example.com/a</code>
                  <div>
                    Before <s>WWW.Example.com</s>
                  </div>
                  <div>
                    After <b>Example.com</b>
                  </div>
                </div>
              )}
              {fix.failed.includes("NestedQueryURL") && (
                <div role="group" className="example">
                  <b>Saving a website</b>
                  <p>
                    If you paste a link without https://, Meadow normally adds
                    it. A second URL inside the link used to prevent that. This
                    patch checks only the start of what you pasted and leaves
                    the rest unchanged.
                  </p>
                  <code>example.com/?next=https://other.example</code>
                  <div>
                    Before <b>Rejected as invalid</b>
                  </div>
                  <div>
                    After <b>Saved with the destination intact</b>
                  </div>
                  <code>https://example.com/?next=https://other.example</code>
                </div>
              )}
              <small>
                Swift checks · {fix.count - fix.failed.length}/{fix.count}{" "}
                before → {fix.count}/{fix.count} after · {fix.base.slice(0, 7)}
              </small>
              <small>
                Isolated Foundation harness. Full iOS suite pending.
              </small>
              <details>
                <summary>Review patch</summary>
                <pre>{fix.patch}</pre>
                <a
                  download={"meadow-" + fix.base.slice(0, 7) + ".patch"}
                  href={
                    "data:text/plain;charset=utf-8," +
                    encodeURIComponent(fix.patch)
                  }
                >
                  Download patch
                </a>
              </details>
              {fix.status === "Awaiting approval" && (
                <>
                  <p>
                    Record your decision on this patch only. No merge or
                    deployment.
                  </p>
                  {["Approved", "Rejected"].map((decision, i) => (
                    <button
                      key={decision}
                      disabled={!live || w.phase !== "ready"}
                      onClick={() =>
                        getColyseusRoom()?.send("worker", {
                          decision,
                          id: fix.id,
                        })
                      }
                    >
                      {i ? "Reject" : "Approve"}
                    </button>
                  ))}
                </>
              )}
            </>
          )}
        </div>
      )}
      <strong>Meadow code review</strong>
      <p role="status">
        {w.paused
          ? "Checks paused"
          : w.queued
            ? "Review queued · allow up to 4 minutes"
            : phase}
      </p>
      {w.checked && (
        <small>
          Last checked {when(w.checked)}
          {!w.paused && w.next ? " · Next " + when(w.next) : ""}
        </small>
      )}
      <small>
        Checks main every six hours. New commits trigger a review and eligible
        worktree fixes.
      </small>
      <button
        disabled={
          !live || w.paused || busy || w.queued || w.phase === "unavailable"
        }
        onClick={() => send("review")}
      >
        Run review
      </button>{" "}
      <button
        className="link"
        disabled={!live}
        onClick={() => send(w.paused ? "resume" : "pause")}
      >
        {w.paused ? "Resume" : "Pause"}
      </button>
      {error && <p role="alert">{error}</p>}
      {w.reports.map((r, i) => (
        <details key={r.at} open={i === 0}>
          <summary>
            {r.commit.slice(0, 7)} · {when(r.at)}
          </summary>
          <p>
            {r.files} Swift files · {r.diagnostics} parser diagnostics ·{" "}
            {r.total} review flags
          </p>
          <small>
            {r.compiler.split(" (")[0]}. Includes {r.testFiles} test files. No
            build or test execution.
          </small>
          {r.recommendation && (
            <>
              <b>Bob’s suggestion · Gemma</b>
              <p>{r.recommendation}</p>
            </>
          )}
          {r.findings.map((f, j) => (
            <div className="finding" key={j}>
              <b>{f.owner[0].toUpperCase() + f.owner.slice(1)}</b> · {f.title}
              <small>{f.location}</small>
            </div>
          ))}
          {r.total > r.findings.length && (
            <small>Showing the first {r.findings.length} flags.</small>
          )}
        </details>
      ))}
    </article>
  );
}
