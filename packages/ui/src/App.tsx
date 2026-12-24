import { CompanyMenu, Hire, Reviews, Worker, company } from "./Company";
import React, { useState, useEffect } from "react";
import { getColyseusRoom, positionHint } from "./game/Game";
import { eventBus } from "./events";
import "./office.css";
import "./workspace.css";
import { OfficeChat, useOfficeChat, Portrait, portraits } from "./OfficeChat";
import { SourceControl } from "./SourceControl";
import { TaskReport } from "./TaskReport";
import {
  UsersRound,
  ListChecks,
  NotebookText,
  MessageCircle,
  Minus,
  Plus,
  Scan,
  X,
  ChevronRight,
  MapPin,
  ArrowUpRight,
  GitBranch,
} from "lucide-react";

type Task = {
  id: number;
  title: string;
  assigned_to: string;
  status: string;
  result?: string;
  reported_by?: string;
};
type Activity = { id: string; kind: string; text: string; at: number };
type Person = {
  avatar: number;
  id: string;
  name: string;
  action: string;
  currentTask: string;
  thought: string;
};
const tabs = ["Chat", "Team", "Tasks", "Notes", "Git"];
const icons = [MessageCircle, UsersRound, ListChecks, NotebookText, GitBranch];
function signal(name: string, detail: unknown) {
  eventBus.dispatchEvent(new CustomEvent(name, { detail }));
}

export function App() {
  const [detail, inspect] = useState("");
  const [reportId, setReportId] = useState<number>();
  const [activity, log] = useState<Activity[]>([]);
  const [saved, mark] = useState(0);
  const [roles, setRoles] = useState<Record<string, string>>({});
  const [staffError, setStaffError] = useState("");
  const [worker, setWorker] = useState<Worker>();
  const [workerError, setWorkerError] = useState("");
  const [notes, setNotes] = useState<
    {
      id: number;
      content: string;
      kind: string;
      active: number;
      created_at: string;
    }[]
  >([]);
  const [note, setNote] = useState("");
  const [kind, setKind] = useState("Project");
  const [noteStatus, setNoteStatus] = useState("");
  const [provider, setProvider] = useState("");
  const [tab, open] = useState(() => (innerWidth >= 1100 ? "Chat" : ""));
  const [people, setPeople] = useState<Person[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [messages, setMessages] = useState<{ sender: string; text: string }[]>(
    [],
  );
  const [preview, setPreview] = useState<{ sender: string; text: string }>();
  const [status, setStatus] = useState("Connecting");
  const [taskModel, setTaskModel] = useState("");
  const [roundModel, setRoundModel] = useState("");
  const [model, setModel] = useState("");
  const [target, setTarget] = useState("");
  const [warning, warn] = useState("");
  const [composing, setComposing] = useState(false);
  const [search, setSearch] = useState("");
  const [draft, write] = useState("");
  const runtime = useOfficeChat(messages, status === "Live");
  useEffect(() => {
    document.body.classList.toggle("panel-open", !!tab);
  }, [tab]);
  useEffect(() => {
    const refresh = () => {
      const room = getColyseusRoom();
      if (room)
        setPeople(
          Array.from(room.state.agents.values(), (a) => a.toJSON() as Person),
        );
    };
    const ready = () => {
      const r = getColyseusRoom();
      if (!r) return;
      document
        .querySelectorAll<HTMLImageElement>(".speech img[data-person]")
        .forEach((img) => portraits.set(img.dataset.person!, img.src));
      setStatus("Live");
      refresh();
      r.onMessage("roster", (d) => {
        setRoles(d);
        setStaffError("");
      });
      r.onMessage("staff-error", setStaffError);
      r.onMessage("staff-saved", () => {
        mark((n) => n + 1);
        refresh();
      });
      r.onMessage("activity-history", log);
      r.onMessage("activity", (item: Activity) =>
        log((old) => [...old.slice(-159), item]),
      );
      r.onMessage("worker", (d) => {
        setWorker(d);
        setWorkerError("");
      });
      r.onMessage("worker-error", setWorkerError);
      r.onMessage("chat-history", setMessages);
      r.onMessage("chat-preview", setPreview);
      r.onMessage("notes", setNotes);
      r.onMessage("note-status", (message: string) => {
        setNoteStatus(message);
        if (!message) setNote("");
      });
      r.onMessage("tasks-sync", setTasks);
      r.onMessage("refused", (d) => {
        warn(d.reason);
        write(d.title);
        setComposing(true);
      });
      r.onMessage("task-update", () => r.send("sync"));
      r.onMessage("runtime", (d) => {
        setProvider(d.provider);
        setModel(d.model);
        setTaskModel(d.models?.task ?? d.model);
        setRoundModel(d.models?.round ?? d.model);
      });
      r.send("sync");
    };
    const offline = () => {
      setStatus("Reconnect");
      setPreview(undefined);
    };
    const receive = (e: Event) =>
      setMessages((m) => [...m.slice(-79), (e as CustomEvent).detail]);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") open("");
    };
    const focus = (e: Event) => {
      const a = (e as CustomEvent).detail;
      if (a) {
        inspect("");
        setTarget(a.id);
        open("Team");
      }
    };
    const events = {
      ready,
      offline,
      "chat-message": receive,
      "agent-focus": focus,
    };
    for (const [k, v] of Object.entries(events))
      eventBus.addEventListener(k, v);
    window.addEventListener("keydown", key);
    ready();
    const timer = setInterval(refresh, 750);
    const timeout = setTimeout(() => {
      if (!getColyseusRoom()) offline();
    }, 9000);
    return () => {
      clearTimeout(timeout);
      clearInterval(timer);
      window.removeEventListener("keydown", key);
      for (const [k, v] of Object.entries(events))
        eventBus.removeEventListener(k, v);
    };
  }, []);
  const live = status === "Live";
  const member = people.find((a) => a.id === detail);
  const reports = tasks.filter(task => !!task.result && ["review", "failed", "completed"].includes(task.status));
  const memberReports = reports.filter(task => (task.reported_by || task.assigned_to) === member?.id);
  const selectedReport = memberReports.find(task => task.id === reportId);
  useEffect(() => {
    if (tab !== "Team") {
      inspect("");
      return;
    }
    const dismiss = (e: PointerEvent) => {
      const el = e.target as Element;
      if (!el.closest(".panel,.person-label,nav,header,aside")) open("");
    };
    const again = (e: Event) => {
      const id = (e as CustomEvent).detail.id;
      if (id === target) open("");
    };
    document.addEventListener("pointerdown", dismiss);
    eventBus.addEventListener("agent-focus", again);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      eventBus.removeEventListener("agent-focus", again);
    };
  }, [tab, target]);
  useEffect(() => {
    if (!detail) return;
    signal("locate", detail);
    return () => signal("zoom", 0);
  }, [detail]);
  useEffect(() => {
    if (tab === "Team" && target && !detail)
      document
        .querySelector(".member.selected")
        ?.scrollIntoView({ block: "nearest" });
  }, [tab, target, detail]);
  return (
    <>
      <button
        id="briefing"
        aria-label="Current work"
        onPointerMove={(e) =>
          positionHint(
            e.currentTarget.firstElementChild as HTMLElement,
            e.clientX,
            e.clientY,
          )
        }
        onFocus={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          positionHint(
            e.currentTarget.firstElementChild as HTMLElement,
            r.x + r.width / 2,
            r.bottom,
          );
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") e.currentTarget.blur();
        }}
      >
        <span role="tooltip">
          <strong>Current work</strong>
          {!live ? (
            "Reconnecting…"
          ) : (
            <>
              {worker && (
                <span>
                  Meadow · {worker.paused ? "Paused" : worker.phase}
                  {worker.candidate ? " · " + worker.candidate.status : ""}
                </span>
              )}
              {tasks.length ? (
                [...tasks]
                  .sort(
                    (a, b) =>
                      Number(
                        b.status === "in_progress" || b.status === "running",
                      ) -
                        Number(
                          a.status === "in_progress" || a.status === "running",
                        ) || b.id - a.id,
                  )
                  .slice(0, 3)
                  .map((t) => (
                    <span key={t.id}>
                      {t.assigned_to} · {t.status} — {t.title.slice(0, 95)}
                    </span>
                  ))
              ) : (
                <span>No assigned tasks</span>
              )}
              {worker?.reports[0] && (
                <span>
                  Last review · {worker.reports[0].files} files ·{" "}
                  {worker.reports[0].diagnostics} diagnostics
                </span>
              )}
            </>
          )}
        </span>
      </button>
      <header>
        <img src="/office.png" alt="" width="28" height="28" />
        <strong>Sheepjet Office</strong>
        <ChevronRight className="crumb" />
        <CompanyMenu />
        <span className="grow" />
        <button
          disabled={status !== "Reconnect"}
          onClick={() => location.reload()}
        >
          {live
            ? model.replace(":12b-it-q4_K_M", " · 12B") || "No model"
            : status}
        </button>
      </header>
      <aside>
        {[1.25, 0, 0.8].map((n, i) => (
          <button
            key={n}
            aria-label={["Zoom in", "Recenter", "Zoom out"][i]}
            onClick={() => signal("zoom", n)}
          >
            {[<Plus />, <Scan />, <Minus />][i]}
          </button>
        ))}
      </aside>
      <nav aria-label="Office panels">
        {tabs.map((t, i) => {
          const Icon = icons[i];
          return (
            <button
              key={t}
              aria-pressed={t === tab}
              aria-controls={t === tab ? "office-panel" : undefined}
              onClick={() => {
                if (t === "Team") { setTarget(""); setReportId(undefined); }
                open(t === tab ? "" : t);
              }}
            >
              <Icon />
              <span>{t}</span>
              {t === "Tasks" &&
                worker?.candidate?.status === "Awaiting approval" && (
                  <i aria-hidden="true" title="Awaiting approval" />
                )}
              {t === "Team" && reports.length > 0 && <i aria-hidden="true" title="Teammates have reports" />}
            </button>
          );
        })}
      </nav>
      {tab && (
        <section
          id="office-panel"
          key={tab}
          className={
            "panel " + tab.toLowerCase() + (detail ? " inspecting" : "")
          }
          aria-label={tab}
        >
          <div className="heading">
            {tab === "Team" && selectedReport ? (
              <button className="link back" onClick={() => setReportId(undefined)}>← {member?.name}</button>
            ) : member ? (
              <button className="link back" onClick={() => inspect("")}>
                ← Team
              </button>
            ) : (
              <strong>{tab === "Git" ? "Source Control" : tab}</strong>
            )}
            <button aria-label="Close" onClick={() => open("")}>
              <X />
            </button>
          </div>
          {tab === "Git" && <SourceControl key={company} company={company} />}
          {tab === "Notes" && (
            <>
              <small className="privacy">
                Active notes go to the team’s{" "}
                {provider === "ollama" ? "local" : "cloud"} model with every
                request. Archive a note to remove it from future prompts.
              </small>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  getColyseusRoom()?.send("note", {
                    action: "pin",
                    kind,
                    content: note,
                  });
                }}
              >
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={500}
                  aria-label="Team note"
                  placeholder="What should the team remember?"
                />
                <div>
                  <select
                    value={kind}
                    aria-label="Note type"
                    onChange={(e) => setKind(e.target.value)}
                  >
                    {["Project", "Preference", "Decision"].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                  <button disabled={!live || !note.trim()}>Pin note</button>
                </div>
                {noteStatus && <p role="alert">{noteStatus}</p>}
              </form>
              {notes.length > 2 && (
                <input
                  type="search"
                  aria-label="Search notes"
                  placeholder="Search notes…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              )}
              {notes
                .filter((n) =>
                  (n.kind + " " + n.content)
                    .toLowerCase()
                    .includes(search.toLowerCase()),
                )
                .map((n) => (
                  <article key={n.id}>
                    <small>
                      {n.kind} · {n.created_at.slice(0, 10)}
                      {n.active ? "" : " · Archived"}
                    </small>
                    <p>{n.content}</p>
                    {!!n.active && (
                      <button
                        className="link"
                        disabled={!live}
                        onClick={() =>
                          getColyseusRoom()?.send("note", {
                            action: "archive",
                            id: n.id,
                          })
                        }
                      >
                        Archive
                      </button>
                    )}
                  </article>
                ))}
            </>
          )}
          {tab === "Team" && selectedReport && <TaskReport title={selectedReport.title} content={selectedReport.result!} />}
          {tab === "Team" && member && !selectedReport && (
            <div className="profile">
              <div className="profile-title">
                <Portrait name={member.name} />
                <div>
                  <strong>{member.name}</strong>
                  <small>
                    {roles[member.id]} · {member.action}
                  </small>
                </div>
              </div>
              {member.currentTask && <p>{member.currentTask}</p>}
              <Hire
                key={member.id + saved}
                error={staffError}
                member={{ ...member, role: roles[member.id] || "" }}
              />
              {!!memberReports.length && (
                <div className="member-reports">
                  <strong>Shared reports</strong>
                  {memberReports.map(report => (
                    <button type="button" key={report.id} onClick={() => setReportId(report.id)}>
                      <NotebookText /> <span>{report.title}</span>
                      <small>{report.status === "failed" ? "Failed" : "Report"}</small>
                    </button>
                  ))}
                </div>
              )}
              <strong>Activity</strong>
              <small>Public events from this session</small>
              {activity
                .filter((a) => a.id === detail)
                .reverse()
                .map((a, i) => (
                  <article key={a.at + "-" + i}>
                    <small>
                      {new Date(a.at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}{" "}
                      · {a.kind}
                    </small>
                    <p>{a.text}</p>
                  </article>
                ))}
              {!activity.some((a) => a.id === detail) && (
                <p>No activity yet.</p>
              )}
            </div>
          )}
          {tab === "Team" && !member && people.length < 7 && (
            <Hire key={people.length} error={staffError} />
          )}
          {tab === "Team" &&
            !member &&
            people.map((a) => (
              <article
                className={"member" + (a.id === target ? " selected" : "")}
                onClick={(e) => {
                  if (!(e.target as Element).closest("button")) {
                    setTarget(a.id);
                    inspect(a.id);
                  }
                }}
                key={a.id}
              >
                <Portrait name={a.name} />
                <button
                  className="link"
                  onClick={() => {
                    setTarget(a.id);
                    inspect(a.id);
                  }}
                >
                  {a.name} <MapPin size={13} />
                </button>
                <small>
                  {roles[a.id]} · {a.action}
                </small>
                {reports.some(report => (report.reported_by || report.assigned_to) === a.id) && (
                  <small className="member-report-indicator">Shared reports</small>
                )}
                {(a.currentTask || a.thought) && (
                  <p>{a.currentTask || a.thought}</p>
                )}
                <button
                  onClick={() => {
                    setTarget(a.id);
                    setComposing(true);
                    open("Tasks");
                  }}
                >
                  Request proposal <ArrowUpRight />
                </button>
              </article>
            ))}
          {tab === "Tasks" && (
            <>
              <button
                className="new-task"
                aria-expanded={composing}
                onClick={() => setComposing(!composing)}
              >
                {composing ? <X /> : <Plus />}
                {composing ? "Close task editor" : "New task"}
              </button>
              {composing && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (draft.trim() && getColyseusRoom()) {
                      getColyseusRoom()!.send("assign-task", {
                        title: draft.trim(),
                        agentId: target,
                      });
                      write("");
                      setComposing(false);
                      warn("");
                    }
                  }}
                >
                  {!draft && company === "meadow" && (
                    <button
                      type="button"
                      className="link"
                      onClick={() => {
                        setTarget("alice");
                        write(
                          "Meadow investigation\nObserved: \nExpected: \nEvidence: \n\nSeparate facts from hypotheses. Propose a read-only diagnostic and a regression test. Flag missing evidence.",
                        );
                      }}
                    >
                      + Meadow investigation
                    </button>
                  )}
                  {warning && <p role="alert">{warning}</p>}
                  <textarea
                    aria-label="Task"
                    rows={draft.startsWith("Meadow investigation") ? 7 : 3}
                    placeholder="Request a proposal from the team"
                    maxLength={1500}
                    value={draft}
                    onChange={(e) => write(e.target.value)}
                  />
                  <div>
                    <select
                      aria-label="Assign to"
                      value={target}
                      onChange={(e) => setTarget(e.target.value)}
                    >
                      <option value="">Auto-assign</option>
                      {people.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <button disabled={!live || !taskModel || !draft.trim()}>
                      Assign
                    </button>
                  </div>
                </form>
              )}
              {worker && (
                <Reviews worker={worker} live={live} error={workerError} />
              )}
              {tasks.map((t) => (
                <article key={t.id}>
                  <small>
                    {people.find((p) => p.id === t.assigned_to)?.name ||
                      t.assigned_to}{" "}
                    · {t.status}
                  </small>
                  <strong>{t.title}</strong>
                  {t.result && <p>{t.result}</p>}
                </article>
              ))}
            </>
          )}
          {tab === "Chat" && (
            <OfficeChat
              runtime={runtime}
              live={live}
              preview={preview}
              writing={people
                .filter((p) => p.action === "thinking")
                .map((p) => p.name)}
              names={people.map((p) => p.name)}
              round={!!roundModel}
              gather={() => {
                getColyseusRoom()?.send("chat", {
                  text: "Meet me in the meeting room",
                });
                open("");
                signal("gather", "alice");
              }}
            />
          )}
        </section>
      )}
    </>
  );
}
