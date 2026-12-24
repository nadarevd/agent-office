import { CompanyMenu, Hire, Reviews, Worker, company } from "./Company";
import React, { useState, useEffect } from "react";
import { getColyseusRoom } from "./game/Game";
import { eventBus } from "./events";
import "./office.css";

type Task = {
  id: number;
  title: string;
  assigned_to: string;
  status: string;
  result?: string;
};
type Person = {
  id: string;
  name: string;
  action: string;
  currentTask: string;
  thought: string;
};
const tabs = ["Team", "Tasks", "Chat", "Notes"];
function signal(name: string, detail: unknown) {
  eventBus.dispatchEvent(new CustomEvent(name, { detail }));
}

export function App() {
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
  const [tab, open] = useState("");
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
  const [draft, write] = useState("");
  const [chat, say] = useState("");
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
      setStatus("Live");
      refresh();
      r.onMessage("roster", (d) => {
        setRoles(d);
        setStaffError("");
      });
      r.onMessage("staff-error", setStaffError);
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
  return (
    <>
      <header>
        <img src="/office.png" alt="" width="28" height="28" />
        <CompanyMenu />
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
            {["+", "◎", "−"][i]}
          </button>
        ))}
      </aside>
      <nav>
        {tabs.map((t) => (
          <button
            key={t}
            aria-pressed={t === tab}
            onClick={() => open(t === tab ? "" : t)}
          >
            {t}
          </button>
        ))}
      </nav>
      {tab && (
        <section aria-label={tab}>
          <div className="heading">
            <strong>{tab}</strong>
            <button aria-label="Close" onClick={() => open("")}>
              ×
            </button>
          </div>
          {tab === "Notes" && (
            <>
              <small>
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
              {notes.map((n) => (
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
          {tab === "Team" && people.length < 7 && (
            <Hire key={people.length} error={staffError} />
          )}
          {tab === "Team" &&
            people.map((a) => (
              <article key={a.id}>
                <button
                  className="link"
                  onClick={() => {
                    signal("locate", a.id);
                    open("");
                  }}
                >
                  {a.name} ↗
                </button>
                <small>
                  {roles[a.id]} · {a.action}
                </small>
                <p>{a.currentTask || a.thought}</p>
                <button
                  onClick={() => {
                    setTarget(a.id);
                    open("Tasks");
                  }}
                >
                  Request proposal
                </button>
              </article>
            ))}
          {tab === "Tasks" && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (draft.trim() && getColyseusRoom()) {
                    getColyseusRoom()!.send("assign-task", {
                      title: draft.trim(),
                      agentId: target,
                    });
                    write("");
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
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (chat.trim()) {
                    getColyseusRoom()?.send("chat", { text: chat });
                    say("");
                  }
                }}
              >
                <input
                  aria-label="Message"
                  placeholder="Message the team or @Alice"
                  value={chat}
                  maxLength={1500}
                  onChange={(e) => say(e.target.value)}
                />
                <div>
                  <button
                    disabled={!live || !roundModel}
                    type="button"
                    onClick={() => getColyseusRoom()?.send("step")}
                  >
                    Run a round
                  </button>
                  <button disabled={!live || !chat.trim()}>Send</button>
                </div>
              </form>
              <button
                type="button"
                className="link"
                disabled={!live}
                onClick={() => {
                  getColyseusRoom()?.send("chat", {
                    text: "Meet me in the meeting room",
                  });
                  open("");
                  signal("gather", "alice");
                }}
              >
                Gather in meeting room ↗
              </button>
              {preview?.text ? (
                <article>
                  <strong>{preview.sender}</strong>
                  <p>{preview.text}</p>
                </article>
              ) : (
                people
                  .filter((p) => p.action === "thinking")
                  .map((p) => (
                    <small role="status" key={p.id}>
                      {p.name} is writing…
                    </small>
                  ))
              )}
              {messages
                .slice()
                .reverse()
                .map((m, i) => (
                  <article key={i}>
                    <strong>{m.sender}</strong>
                    <p>{m.text}</p>
                  </article>
                ))}
            </>
          )}
        </section>
      )}
    </>
  );
}
