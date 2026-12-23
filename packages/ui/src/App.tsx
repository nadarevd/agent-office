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
const tabs = ["Team", "Tasks", "Chat"];
function signal(name: string, detail: unknown) {
  eventBus.dispatchEvent(new CustomEvent(name, { detail }));
}

export function App() {
  const [tab, open] = useState("");
  const [people, setPeople] = useState<Person[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [messages, setMessages] = useState<{ sender: string; text: string }[]>(
    [],
  );
  const [status, setStatus] = useState("Connecting");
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
      r.onMessage("tasks-sync", setTasks);
      r.onMessage("refused", (d) => {
        warn(d.reason);
        write(d.title);
      });
      r.onMessage("task-update", () => r.send("sync"));
      r.onMessage("runtime", (d) => setModel(d.model));
      r.send("sync");
    };
    const offline = () => setStatus("Reconnect");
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
        <strong>Sheepjet</strong>
        <button
          disabled={status !== "Reconnect"}
          onClick={() => location.reload()}
        >
          {live ? model || "No model" : status}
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
                <small>{a.action}</small>
                <p>{a.currentTask || a.thought}</p>
                <button
                  onClick={() => {
                    setTarget(a.id);
                    open("Tasks");
                  }}
                >
                  Assign task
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
                {!draft && (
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
                  placeholder="What should they investigate?"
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
                  <button disabled={!live || !model || !draft.trim()}>
                    Assign
                  </button>
                </div>
              </form>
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
                  placeholder="Message the team"
                  value={chat}
                  maxLength={1500}
                  onChange={(e) => say(e.target.value)}
                />
                <div>
                  <button
                    disabled={!live || !model}
                    type="button"
                    onClick={() => getColyseusRoom()?.send("step")}
                  >
                    Run one round
                  </button>
                  <button disabled={!live || !chat.trim()}>Send</button>
                </div>
              </form>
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
