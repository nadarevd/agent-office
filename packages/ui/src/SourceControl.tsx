import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, BookOpen, ChevronDown, ChevronRight, FileCode2, Folder, GitBranch, RefreshCw } from "lucide-react";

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
type ChangeKind = "staged" | "working" | "branch" | "untracked";
type Selection = { file: string; section: ChangeKind } | { folder: string; section: ChangeKind } | { commit: string };
type Patch = { patch: string; truncated: boolean };

function ChangedPaths({ paths, kind, open }: { paths: Change[]; kind: ChangeKind; open: (selection: Selection) => void }) {
  const folders = new Map<string, Change[]>();
  for (const entry of paths) {
    const folder = entry.path.slice(0, Math.max(0, entry.path.lastIndexOf("/")));
    folders.set(folder, [...(folders.get(folder) ?? []), entry]);
  }
  return [...folders].map(([folder, files]) => (
    <div className="git-file-group" key={folder}>
      {folder && <button type="button" className="git-folder-row" onClick={() => open({ folder, section: kind })} title={folder}>
        <Folder /><span>{folder}</span><small>{files.length}</small>
      </button>}
      {files.map(change => {
        const status = kind === "untracked" ? "U" : kind === "working" ? change.worktree : change.index;
        return <button type="button" className="git-file-row" key={change.path}
          onClick={() => open({ file: change.path, section: kind })} title={change.from ? `${change.from} → ${change.path}` : change.path}>
          <FileCode2 /><span>{change.path.split("/").at(-1)}</span><span className="git-file-status" data-status={status}>{status}</span>
        </button>;
      })}
    </div>
  ));
}

function DiffContents({ patch }: { patch: Patch }) {
  let before = 0, after = 0;
  return (
    <>
      <div className="git-diff-lines" aria-label="Git diff">
        {patch.patch ? patch.patch.replace(/\n$/, "").split("\n").map((line, index) => {
          if (line.startsWith("diff --git ")) {
            before = after = 0;
            return <div className="git-diff-file" key={index}>{line.split(" b/").at(-1)}</div>;
          }
          const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
          if (hunk) {
            before = Number(hunk[1]); after = Number(hunk[2]);
            return <div className="git-diff-hunk" key={index}>{line}</div>;
          }
          if (/^(?:index |\+\+\+ |--- )/.test(line)) return null;
          const marker = line[0];
          if (!before && !after || !["+", "-", " "].includes(marker))
            return <div className="git-diff-meta" key={index}>{line}</div>;
          return <div className="git-diff-line" data-kind={marker} key={index}>
            <span aria-hidden="true">{marker === "+" ? "" : before++}</span>
            <span aria-hidden="true">{marker === "-" ? "" : after++}</span>
            <code>{line}</code>
          </div>;
        }) : <p>No textual diff.</p>}
      </div>
      {patch.truncated && <p className="git-notice">Preview shortened. Open individual files for more detail.</p>}
    </>
  );
}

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
  const [closed, setClosed] = useState<string[]>([]);
  const [branchMenu, setBranchMenu] = useState(false);
  const [branchSearch, setBranchSearch] = useState("");
  const back = useRef<HTMLButtonElement>(null);
  const lastRow = useRef<HTMLElement>();
  function toggleGroup(group: string) {
    setClosed(current => current.includes(group) ? current.filter(name => name !== group) : [...current, group]);
  }
  function openDiff(item: Selection) {
    lastRow.current = document.activeElement as HTMLElement;
    setSelection(item);
  }
  function closeDiff() {
    setSelection(undefined);
    requestAnimationFrame(() => lastRow.current?.focus());
  }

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
    back.current?.focus();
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
    { title: "Untracked", section: "untracked" as const, items: snapshot.changes.filter(c => c.index === "?") },
  ];

  return (
    <div className="source-control">
      {selection && (
        <div className="git-detail">
          <div className="git-breadcrumb">
            <button type="button" ref={back} onClick={closeDiff} aria-label="Back to source control"><ArrowLeft /></button>
            <button type="button" onClick={closeDiff} className="git-crumb-repo">{repo}</button>
            <ChevronRight aria-hidden="true" />
            <strong title={"folder" in selection ? selection.folder : "file" in selection ? selection.file : selection.commit}>
              {"folder" in selection ? selection.folder : "file" in selection ? selection.file : selection.commit.slice(0, 12)}
            </strong>
          </div>
          <div className="git-detail-body">
            {patchError && <p role="alert">{patchError}</p>}
            {!patch && !patchError && <p role="status">Reading diff…</p>}
            {patch && <DiffContents patch={patch} />}
          </div>
        </div>
      )}
      <div className="git-overview" hidden={!!selection}>
      <div className="git-repositories">
        <div className="git-section-header">
          <button type="button" className="git-expand" aria-expanded={!closed.includes("Repositories")} onClick={() => toggleGroup("Repositories")}>
            {closed.includes("Repositories") ? <ChevronRight /> : <ChevronDown />} Repositories
          </button>
          <button type="button" className="git-icon-button" onClick={() => setRefresh(n => n + 1)} aria-label="Refresh Git"><RefreshCw /></button>
        </div>
        {!closed.includes("Repositories") && repos?.map(name => (
          <div className="git-repo-row" data-selected={name === repo} key={name}>
            <button type="button" className="git-repo-name" aria-pressed={name === repo} onClick={() => {
              if (repo === name) return;
              setRepo(name); setRef(""); setSnapshot(undefined); setSelection(undefined); setError(""); setBranchMenu(false);
            }}><BookOpen /><span>{name}</span></button>
            {name === repo && snapshot && (
              <div className="git-branch-anchor" onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) setBranchMenu(false);
              }} onKeyDown={event => {
                if (event.key === "Escape") {
                  event.currentTarget.querySelector("button")?.focus();
                  setBranchMenu(false);
                }
              }}>
                <button type="button" className="git-branch-button" aria-label="Focus branch" aria-haspopup="dialog" aria-expanded={branchMenu}
                  onClick={() => { setBranchMenu(!branchMenu); setBranchSearch(""); }}>
                  <GitBranch /><span>{snapshot.branches.find(branch => branch.ref === ref)?.name || snapshot.branch.split("...")[0] || "HEAD"}</span><ChevronDown />
                </button>
                {branchMenu && (
                  <div className="git-branch-menu" role="dialog" aria-label="Choose branch">
                    <input autoFocus aria-label="Filter branches" placeholder="Filter branches…" value={branchSearch} onChange={e => setBranchSearch(e.target.value)} />
                    <div className="git-branch-options">
                      {[{ ref: "", name: snapshot.branch.split("...")[0] || "HEAD", checked: true },
                        ...snapshot.branches.filter(branch => branch.ref !== snapshot.currentRef).map(branch => ({ ...branch, checked: false }))]
                        .filter(branch => branch.name.toLowerCase().includes(branchSearch.toLowerCase()))
                        .map(branch => (
                          <button type="button" aria-pressed={branch.ref === ref} key={branch.ref} onClick={event => {
                            event.currentTarget.closest(".git-branch-anchor")?.querySelector("button")?.focus();
                            setRef(branch.ref); setSelection(undefined); setError(""); setBranchMenu(false);
                          }}><GitBranch /><span>{branch.name}</span>{branch.checked && <small>Checked out</small>}</button>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {!repos && !error && <p role="status">Looking for repositories…</p>}
      {repos?.length === 0 && <p>No repositories configured for this company.</p>}
      {repo && (!snapshot || shownRef !== ref) && !error && <p role="status">Reading {repo}…</p>}
      {snapshot && shownRef === ref && (
        <>
          <div className="git-work">
          <div className="git-card">
            <div className="git-section-header"><h3>Changes</h3><small className="git-count">{snapshot.changeCount}</small></div>
            {snapshot.branchFocus && <p className="git-comparison">
              {snapshot.canCompare ? "Changes since this branch diverged from " + snapshot.branch.split("...")[0] + "."
                : "No common base found with the checked-out branch."}
            </p>}
            {snapshot.changeCount === 0 && (!snapshot.branchFocus || snapshot.canCompare) && (
              <p>{snapshot.branchFocus ? "No unique changes on this branch." : "Working tree is clean."}</p>
            )}
            {groups.filter(group => group.items.length).map(group => (
              <div className="git-change-group" key={group.title}>
                <button type="button" className="git-expand git-change-heading" aria-expanded={!closed.includes(group.title)} onClick={() => toggleGroup(group.title)}>
                  {closed.includes(group.title) ? <ChevronRight /> : <ChevronDown />} <span>{group.title}</span><small className="git-count">{group.items.length}</small>
                </button>
                {!closed.includes(group.title) && <ChangedPaths paths={group.items} kind={group.section} open={openDiff} />}
              </div>
            ))}
            {snapshot.changeCount > snapshot.changes.length && <p>Showing the first {snapshot.changes.length} changed paths.</p>}
          </div>
          </div>
          <div className="git-history" role="region" aria-label="Commit graph">
            <div className="git-section-header"><button type="button" className="git-expand" aria-expanded={!closed.includes("Graph")} onClick={() => toggleGroup("Graph")}>
              {closed.includes("Graph") ? <ChevronRight /> : <ChevronDown />} Graph
            </button></div>
            {!closed.includes("Graph") && <>
            {!snapshot.graph.length && <p>No commits to show.</p>}
            <div className="git-graph">
              {snapshot.graph.map((commit, index) => (
                <div className="git-graph-row" key={commit.id ?? index}>
                  <span className="git-rail" aria-hidden="true">{[...commit.rail].map((symbol, column) =>
                    <i key={column} data-edge={symbol === "\\" ? "fall" : symbol} style={{ color: ["#86b8ec", "#d0a1ef", "#e4bc78", "#87cbb0"][Math.floor(column / 2) % 4] }} />)}</span>
                  {commit.id && (
                    <button type="button" onClick={() => openDiff({ commit: commit.id! })} title={commit.subject}>
                      <strong>{commit.subject}</strong>
                      <small title={commit.short + " · " + commit.date}>{commit.author}</small>
                      {commit.refs && <span className="git-refs">{commit.refs.replace(/^HEAD -> /, "")}</span>}
                    </button>
                  )}
                </div>
              ))}
            </div>
            </>}
          </div>
        </>
      )}
      </div>
    </div>
  );
}
