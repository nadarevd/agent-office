"""Single-device bridge between Office and the Mac's CoreSimulator service."""
import base64
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
from office_xcode import draft, source, validate

ROOT = Path(sys.argv[1]).resolve(strict=True)
DEVICE = sys.argv[2]
if not re.fullmatch(r"[0-9A-Fa-f-]{36}", DEVICE):
    raise ValueError("Expected the Office simulator device UUID")
ENV = dict(os.environ, DEVELOPER_DIR="/Applications/Xcode.app/Contents/Developer")
WATCH = sys.argv[3] if len(sys.argv) > 3 else ""
REPO = Path(sys.argv[4]).resolve(strict=True) if len(sys.argv) > 4 else None
if WATCH and not re.fullmatch(r"[0-9A-Fa-f-]{36}", WATCH):
    raise ValueError("Expected the Office watch simulator device UUID")


def simctl(*args, timeout=12):
    return subprocess.check_output(
        ["/usr/bin/xcrun", "simctl", *args],
        env=ENV, stderr=subprocess.PIPE, timeout=timeout
    )


def operate(payload):
    action = payload["action"]
    if action in {"build", "test", "source", "draft"}:
        if REPO is None:
            raise ValueError("Meadow source checkout is not configured")
        if action == "source":
            return source(REPO, payload.get("path"))
        if action == "draft":
            return draft(REPO, ROOT.parent, payload.get("path"), payload.get("patch"))
        return validate(REPO, ROOT.parent, action, ENV, simctl)
    if action not in {"status", "boot", "screenshot"}:
        raise ValueError("Unsupported simulator operation")
    kind = payload.get("target", "phone")
    if kind not in {"phone", "watch"} or kind == "watch" and not WATCH:
        raise ValueError("Unknown simulator")
    identifier = WATCH if kind == "watch" else DEVICE
    platform = "watchOS-26-" if kind == "watch" else "iOS-26-"
    runtimes = json.loads(simctl("list", "devices", "available", "--json"))["devices"]
    runtime, device = next(
        (runtime, item) for runtime, devices in runtimes.items()
        if runtime.rsplit(".", 1)[-1].startswith(platform)
        for item in devices if item["udid"] == identifier
    )
    name = device["name"] + " · " + runtime.rsplit(".", 1)[-1].replace("-", " ")
    if action == "status":
        return {"text": f"{name} · {device['state']}"}
    if action == "boot":
        if device["state"] != "Booted":
            simctl("boot", identifier, timeout=25)
        simctl("bootstatus", identifier, timeout=55)
        return {"text": name + " · Booted"}
    if device["state"] != "Booted":
        raise ValueError("Start the Office simulator before requesting a screenshot")
    with tempfile.TemporaryDirectory() as folder:
        png = Path(folder, "screen.png")
        jpeg = Path(folder, "screen.jpeg")
        simctl("io", identifier, "screenshot", str(png))
        subprocess.run(
            ["/usr/bin/sips", "-Z", "960", "-s", "format", "jpeg", str(png), "--out", str(jpeg)],
            check=True, timeout=12, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
        )
        return {"text": name + " · Screenshot captured", "image": base64.b64encode(jpeg.read_bytes()).decode("ascii")}


def serve(request):
    try:
        if not re.fullmatch(r"[0-9a-f-]{36}\.request", request.name) or request.is_symlink():
            return
        if request.stat().st_size > 20000:
            request.unlink(missing_ok=True)
            return
        payload = json.loads(request.read_text())
        if not time.time() * 1000 < payload["deadline"] <= time.time() * 1000 + 1460000:
            request.unlink(missing_ok=True)
            return
        result = operate(payload)
    except subprocess.CalledProcessError as error:
        command = error.cmd[1:3] if isinstance(error.cmd, list) else []
        detail = (error.stderr or b"").decode(errors="replace").strip().splitlines()[-1:]
        print(f"Bridge subprocess failed: {command}, exit {error.returncode}, {detail}", flush=True)
        result = {"error": "The Office simulator could not complete the requested operation."}
    except (OSError, ValueError, KeyError, TypeError, StopIteration, subprocess.SubprocessError) as error:
        print(f"Bridge operation failed: {type(error).__name__}: {str(error)[:200]}", flush=True)
        result = {"error": "The Office simulator could not complete the requested operation."}
    if request.exists():
        with tempfile.NamedTemporaryFile(mode="w", dir=ROOT, delete=False) as response:
            json.dump(result, response)
        os.replace(response.name, request.with_suffix(".response"))
        request.unlink(missing_ok=True)


while True:
    for path in sorted(ROOT.glob("*.request")):
        try:
            serve(path)
        except OSError:
            pass
    time.sleep(0.5)
