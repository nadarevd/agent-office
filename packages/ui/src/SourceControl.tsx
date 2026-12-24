import React, { useEffect, useRef, useState } from "react";
import { GitBranch, RefreshCw } from "lucide-react";

type Change = { path: string; from?: string; index: string; worktree: string };
type Commit = { rail: string; id?: string; short?: string; author?: string; date?: string; refs?: string; subject?: string };
type Snapshot = {
  branch: string;
  currentRef: string;
  branchFocus: boolean;
  canCompare: boolean;
  changes: Change[];
  changeCount: number;
  branches: { ref: string; name: string; date: string }[];
  graph: Commit[];
};
type Selection = { file: string; section: "staged" | "working" | "branch" } | { commit: string };
type Patch = { patch: string; truncated: boolean };

async function read<T>(query: object, signal: AbortSignal): Promise<T> {
  const response = await fetch("/api/source-control", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(query),
    signal,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw Error(body.error ?? (response.status === 404 ? "This Git item is no longer available." : "Could not load source control."));
  }
  return response.json();
}

export function SourceControl({ company }: { company: string }) {
  const [repos, setRepos] = useState<string[]>();
  const [repo, setRepo] = useState("");
  const [ref, setRef] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [shownRef, setShownRef] = useState("");
  const [error, setError] = useState("");
  const [selection, setSelection] = useState<Selection>();
  const [patch, setPatch] = useState<Patch>();
  const [patchError, setPatchError] = useState("");
  const diffCard = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const request = new AbortController();
    read<{ repositories: string[] }>({ company }, request.signal).then(({ repositories }) => {
      setRepos(repositories);
      setRepo(current => repositories.includes(current) ? current : repositories[0] ?? "");
    }).catch(e => { if (!request.signal.aborted) setError(e.message); });
    return () => request.abort();
  }, [company, refresh]);

  useEffect(() => {
    if (!repo) return;
    const request = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const update = async () => {
      try {
        const result = await read<Snapshot>({ company, repo, ref }, request.signal);
        if (request.signal.aborted) return;
        setSnapshot(result);
        setShownRef(ref);
        setError("");
      } catch (e) {
        if (!request.signal.aborted) setError((e as Error).message);
      } finally {
        if (!request.signal.aborted) timer = setTimeout(update, 15000);
      }
    };
    void update();
    return () => { request.abort(); clearTimeout(timer); };
  }, [company, repo, ref, refresh]);

  useEffect(() => {
    if (!repo || !selection) return;
    diffCard.current?.scrollIntoView({ block: "nearest" });
    const request = new AbortController();
    setPatch(undefined);
    setPatchError("");
    read<Patch>({ company, repo, ref, ...selection }, request.signal)
      .then(setPatch).catch(e => { if (!request.signal.aborted) setPatchError(e.message); });
    return () => request.abort();
  }, [company, repo, ref, selection, refresh]);

  const groups = !snapshot ? [] : snapshot.branchFocus
    ? [{ title: "Committed on branch", section: "branch" as const, items: snapshot.changes }]
    : [
    { title: "Staged", section: "staged" as const, items: snapshot.changes.filter(c => c.index !== " " && c.index !== "?") },
    { title: "Working tree", section: "working" as const, items: snapshot.changes.filter(c => c.worktree !== " " && c.index !== "?") },
    { title: "Untracked", section: undefined, items: snapshot.changes.filter(c => c.index === "?") },
  ];

  return (
    <div className="source-control">
      <div className="git-toolbar">
        {repos && repos.length > 0 && (
          <select aria-label="Repository" value={repo} onChange={e => {
            setRepo(e.target.value); setRef(""); setSnapshot(undefined); setSelection(undefined); setError("");
          }}>
            {repos.map(name => <option key={name}>{name}</option>)}
          </select>
        )}
        {snapshot && (
          <div className="git-branch-picker">
            <GitBranch aria-hidden="true" />
            <select aria-label="Focus branch" value={ref} onChange={e => {
              setRef(e.target.value); setSelection(undefined); setError("");
            }}>
              <option value="">{snapshot.branch.split("...")[0] || "Checked-out branch"}</option>
              {snapshot.branches.filter(branch => branch.ref !== snapshot.currentRef).map(branch => (
                <option key={branch.ref} value={branch.ref}>{branch.name}</option>
              ))}
            </select>
          </div>
        )}
        <button type="button" onClick={() => setRefresh(n => n + 1)} aria-label="Refresh Git">
          <RefreshCw />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!repos && !error && <p role="status">Looking for repositories…</p>}
      {repos?.length === 0 && <p>No repositories configured for this company.</p>}
      {repo && (!snapshot || shownRef !== ref) && !error && <p role="status">Reading {repo}…</p>}
      {snapshot && shownRef === ref && (
        <>
          <div className="git-work">
          <div className="git-card">
            <h3>Changes <small>{snapshot.changeCount}</small></h3>
            {snapshot.branchFocus && <p className="git-comparison">
              {snapshot.canCompare ? "Changes since this branch diverged from " + snapshot.branch.split("...")[0] + "."
                : "No common base found with the checked-out branch."}
            </p>}
            {snapshot.changeCount === 0 && (!snapshot.branchFocus || snapshot.canCompare) && (
              <p>{snapshot.branchFocus ? "No unique changes on this branch." : "Working tree is clean."}</p>
            )}
            {groups.filter(group => group.items.length).map(group => (
              <details key={group.title} open>
                <summary>{group.title} <small>{group.items.length}</small></summary>
                {group.items.map(change => (
                  <div className="git-change" key={change.path}>
                    <span aria-hidden="true">{group.section === "staged" ? change.index : change.worktree}</span>
                    {group.section ? (
                      <button type="button" onClick={() => setSelection({ file: change.path, section: group.section! })}>
                        {change.from ? `${change.from} → ` : ""}{change.path}
                      </button>
                    ) : <span>{change.path}</span>}
                  </div>
                ))}
              </details>
            ))}
            {snapshot.changeCount > snapshot.changes.length && <p>Showing the first {snapshot.changes.length} changed paths.</p>}
          </div>
          {selection && (
            <div className="git-card git-patch" ref={diffCard}>
              <h3>{"file" in selection ? selection.file : selection.commit.slice(0, 12)}</h3>
              <button type="button" onClick={() => setSelection(undefined)}>Close diff</button>
              {patchError && <p role="alert">{patchError}</p>}
              {!patch && !patchError && <p role="status">Reading diff…</p>}
              {patch && (
                <>
                  <pre aria-label="Git diff">{patch.patch ? patch.patch.split("\n").map((line, index) => (
                    <span key={index} className={line.startsWith("+") ? "added" : line.startsWith("-") ? "removed" : undefined}>
                      {line}{"\n"}
                    </span>
                  )) : "No textual diff."}</pre>
                  {patch.truncated && <p>Diff shortened to 36,000 characters.</p>}
                </>
              )}
            </div>
          )}
          </div>
          <div className="git-card git-history">
            <h3>Commit graph</h3>
            {!snapshot.graph.length && <p>No commits to show.</p>}
            <div className="git-graph">
              {snapshot.graph.map((commit, index) => (
                <div className="git-graph-row" key={commit.id ?? index}>
                  <span className="git-rail" aria-hidden="true">{commit.rail.replace("*", "●")}</span>
                  {commit.id && (
                    <button type="button" onClick={() => setSelection({ commit: commit.id! })}>
                      <strong>{commit.subject}</strong>
                      <small>{commit.short} · {commit.author} · {commit.date}</small>
                      {commit.refs && <span className="git-refs">{commit.refs}</span>}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
