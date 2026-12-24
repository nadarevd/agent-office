"""Read-only Meadow reviews. No checkout, repository scripts, shell or model-issued commands."""
import fcntl
import json
import os
from pathlib import Path
import re
import subprocess as sp
import tempfile
import time
import urllib.request
from meadow_fixes import investigate

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "reports"
QUEUE = ROOT / "requests"
STATE = OUT / "state.json"
MODEL = "gemma4:12b-it-q4_K_M"
GIT = ["/usr/bin/git", "--git-dir=" + str(ROOT / "source.git")]
os.environ.update(GIT_TERMINAL_PROMPT="0", PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin")
os.umask(0o077)


def run(cmd, timeout=30):
    return sp.check_output(cmd, timeout=timeout, stderr=sp.DEVNULL)


def publish(state):
    tmp = STATE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state))
    tmp.replace(STATE)


def healthy():
    return run(["/usr/sbin/sysctl", "-n", "kern.memorystatus_vm_pressure_level"]).strip() == b"1"


def sources(commit, folder):
    files = {}
    rows = run(GIT + ["ls-tree", "-rzl", commit, "Meadow/"]).split(b"\0")
    total = 0
    for row in rows:
        if not row:
            continue
        info, path = row.decode().split("\t", 1)
        mode, kind, oid, size = info.split()
        if mode not in ("100644", "100755") or not re.fullmatch(
                r"Meadow/(Meadow|MeadowTests|Shared|Tests|MeadowLiveActivity)/[\w .+()/\-]+\.swift", path):
            continue
        if ".." in path.split("/") or int(size) > 1000000 or len(files) >= 1500:
            raise ValueError("source limit")
        total += int(size)
        if total > 16000000:
            raise ValueError("source limit")
        files[path] = (oid, int(size))
    if not files:
        raise ValueError("empty snapshot")
    output = sp.run(GIT + ["cat-file", "--batch"], input="".join(oid+"\n" for oid, _ in files.values()).encode(),
                    stdout=sp.PIPE, check=True, timeout=45).stdout
    cursor = 0
    for name, (oid, size) in files.items():
        header = (oid + " blob " + str(size) + "\n").encode()
        if not output.startswith(header, cursor):
            raise ValueError("invalid snapshot")
        cursor += len(header)
        target = folder / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(output[cursor:cursor+size])
        cursor += size+1
    return list(files)


def review(folder, paths):
    tests = [p for p in paths if p.startswith(("Meadow/MeadowTests/", "Meadow/Tests/"))]
    findings = []
    rules = [
        ("maya", "Release reminder", r"(?i)\b(?:FIXME|TODO)\s*:"),
        ("alice", "Forced operation", r"\b(?:try!|as!)\s"),
        ("alice", "Review fatalError preconditions", r"\bfatalError\("),
        ("nia", "Check test skip conditions", r"\b(?:XCTSkip|XCTSkipIf|XCTSkipUnless)\("),
    ]
    for path in paths:
        lines = (folder / path).read_text().splitlines()
        for n, line in enumerate(lines, 1):
            for owner, title, pattern in rules:
                if re.search(pattern, line):
                    if title == "Release reminder" and "Apple Music artwork" in line:
                        title = "Check placeholder Apple Music artwork before release"
                    if "layer as! AVPlayerLayer" in line and n > 1 and "layerClass: AnyClass { AVPlayerLayer.self }" in lines[n-2]:
                        # The immediately preceding override establishes the expected layer type.
                        continue
                    if "fatalError" in line and "Meadow has no server configured" in line:
                        owner, title = "leo", "Check release API configuration"
                    if "XCTSkip" in line and "demo world" in line:
                        title = "Test protects live data. Use a demo environment."
                    findings.append(dict(owner=owner, title=title, location=f"{path}:{n}"))
    compiler = run(["/usr/bin/xcrun", "--find", "swiftc"]).decode().strip()
    version = run([compiler, "--version"]).decode().splitlines()[0]
    errors = []
    for start in range(0, len(paths), 70):
        if not healthy():
            raise RuntimeError("pressure")
        group = paths[start:start+70]
        result = sp.run(["/usr/bin/nice", "-n", "15", compiler, "-frontend", "-parse", "-enable-bare-slash-regex", *group],
                        cwd=folder, stdout=sp.DEVNULL, stderr=sp.PIPE, timeout=45)
        if result.returncode:
            before = len(errors)
            for path, line in re.findall(r"^(Meadow/.*?\.swift):(\d+):\d+: error:", result.stderr.decode(errors="replace"), re.M):
                if path in group:
                    errors.append(dict(owner="nia", title="Parser diagnostic", location=path+":"+line))
            if len(errors) == before:
                raise RuntimeError("compiler")
    return {"files":len(paths), "testFiles":len(tests), "compiler":version,
            "diagnostics":len(errors), "findings":(errors+findings)[:40], "total":len(errors+findings)}


def triage(report):
    # The model sees bounded labels, never source text or credentials.
    if not healthy():
        return
    base = "http://127.0.0.1:11434/api/"
    with urllib.request.urlopen(base+"ps", timeout=3) as r:
        if json.load(r)["models"]:
            return
    if not report["findings"]:
        return
    choices = list(dict.fromkeys(f["title"] for f in report["findings"]))
    blockers = [c for c in choices if c == "Parser diagnostic" or "before release" in c or "release API" in c]
    choices = blockers or choices
    prompt = ("You are Bob, Meadow's product manager. Prioritize one review item. Prefer compiler errors first, "
              "then explicit pre-release reminders over potential risks. These checks do not prove crashes. "
              "Select the exact title in the priority field. " + json.dumps(choices))
    schema = dict(type="object", properties={"priority":dict(type="string",enum=choices)}, required=["priority"])
    data = dict(model=MODEL, stream=False, think=False, keep_alive="10s", format=schema,
                messages=[dict(role="user", content=prompt)],
                options=dict(num_ctx=8192, num_predict=130, temperature=0.1))
    with urllib.request.urlopen(base+"chat", json.dumps(data).encode(), timeout=70) as r:
        title = json.loads(json.load(r)["message"]["content"])["priority"]
        item = next(f for f in report["findings"] if f["title"] == title)
        steps = {
            "Check placeholder Apple Music artwork before release": "Compare the placeholder mark with the supplied Apple Music artwork and verify each catalog surface before release.",
            "Check release API configuration": "Confirm the release configuration supplies a valid backend before launch. The missing-configuration path intentionally stops startup.",
            "Parser diagnostic": "Reproduce this diagnostic using the project's Xcode toolchain before opening a bug.",
            "Check test skip conditions": "Check the skip predicate against the intended test environment before relying on this test.",
            "Forced operation": "Verify the invariant behind this forced operation and add a failure-path regression test if it can be violated.",
            "Review fatalError preconditions": "Trace the input that reaches fatalError and check whether a production configuration can reach it."
        }
        report["recommendation"] = item["owner"].capitalize() + " · " + steps.get(title,title) + " " + item["location"]
        report["structured"] = True


def main():
    lock = (ROOT / "lock").open("a")
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    state = json.loads(STATE.read_text()) if STATE.exists() else {"reports":[], "next":0}
    now = int(time.time())
    manual = QUEUE / "review"
    if (QUEUE / "paused").exists():
        state.update(phase="paused")
        publish(state)
        return
    if now < state.get("retryAfter", 0):
        return
    if not manual.exists() and now < state["next"] and state.get("phase") != "paused":
        return
    if not healthy():
        state.update(phase="waiting", retryAfter=now+300)
        publish(state)
        return
    requested = manual.exists()
    if requested:
        manual.unlink()
    state.update(phase="fetching", started=now, retryAfter=now+300)
    publish(state)
    try:
        run(GIT + ["fetch", "--quiet", "--depth=1", "--no-tags", "origin",
                   "+refs/heads/main:refs/remotes/origin/main"], 120)
        commit = run(GIT+["rev-parse", "refs/remotes/origin/main"]).decode().strip()
        state.update(checked=now, next=now+21600)
        if state.get("candidate", {}).get("base") != commit:
            state.pop("candidate", None)
        if requested or not state["reports"] or state["reports"][0]["commit"] != commit:
            state.update(phase="checking")
            publish(state)
            with tempfile.TemporaryDirectory(dir=ROOT) as temp:
                folder = Path(temp)
                report = review(folder, sources(commit, folder))
            report.update(commit=commit, at=now)
            state.update(phase="triage")
            publish(state)
            try:
                triage(report)
            except Exception:
                pass  # The deterministic report remains usable when inference is unavailable.
            state["reports"] = [report, *state["reports"][:9]]
        def progress(phase):
            if not healthy() or (QUEUE / "paused").exists():
                raise RuntimeError("worker paused")
            state.update(phase=phase)
            publish(state)
        try:
            state["candidate"] = investigate(ROOT, commit, progress)
        except Exception as exc:
            state["candidate"] = dict(base=commit,status="Blocked · "+type(exc).__name__)
        state.update(phase="ready",retryAfter=now+120)
        state.pop("error",None)
    except Exception as exc:
        state.update(phase="failed", error=type(exc).__name__, next=now+1800)
    publish(state)


if __name__ == "__main__":
    main()
