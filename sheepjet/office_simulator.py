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

ROOT = Path(sys.argv[1]).resolve(strict=True)
DEVICE = sys.argv[2]
if not re.fullmatch(r"[0-9A-Fa-f-]{36}", DEVICE):
    raise ValueError("Expected the Office simulator device UUID")
ENV = dict(os.environ, DEVELOPER_DIR="/Applications/Xcode.app/Contents/Developer")


def simctl(*args, timeout=12):
    return subprocess.check_output(
        ["/usr/bin/xcrun", "simctl", *args],
        env=ENV, stderr=subprocess.DEVNULL, timeout=timeout
    )


def operate(action):
    if action not in {"status", "boot", "screenshot"}:
        raise ValueError("Unsupported simulator operation")
    runtimes = json.loads(simctl("list", "devices", "available", "--json"))["devices"]
    runtime, device = next(
        (runtime, item) for runtime, devices in runtimes.items()
        if runtime.rsplit(".", 1)[-1].startswith("iOS-26-")
        for item in devices if item["udid"] == DEVICE
    )
    name = device["name"] + " · " + runtime.rsplit(".", 1)[-1].replace("-", " ")
    if action == "status":
        return {"text": f"{name} · {device['state']}"}
    if action == "boot":
        if device["state"] != "Booted":
            simctl("boot", DEVICE, timeout=25)
        simctl("bootstatus", DEVICE, timeout=55)
        return {"text": name + " · Booted"}
    if device["state"] != "Booted":
        raise ValueError("Start the Office simulator before requesting a screenshot")
    with tempfile.TemporaryDirectory() as folder:
        png = Path(folder, "screen.png")
        jpeg = Path(folder, "screen.jpeg")
        simctl("io", DEVICE, "screenshot", str(png))
        subprocess.run(
            ["/usr/bin/sips", "-Z", "960", "-s", "format", "jpeg", str(png), "--out", str(jpeg)],
            check=True, timeout=12, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
        )
        return {"text": name + " · Screenshot captured", "image": base64.b64encode(jpeg.read_bytes()).decode("ascii")}


def serve(request):
    try:
        if not re.fullmatch(r"[0-9a-f-]{36}\.request", request.name) or request.is_symlink():
            return
        if request.stat().st_size > 256:
            return
        payload = json.loads(request.read_text())
        if not time.time() * 1000 < payload["deadline"] <= time.time() * 1000 + 105000:
            return
        result = operate(payload["action"])
    except (OSError, ValueError, KeyError, TypeError, StopIteration, subprocess.SubprocessError):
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
