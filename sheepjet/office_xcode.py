"""Read and validate Meadow's committed sources for the Office bridge."""
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import tempfile

PHONE_TYPE = "com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro"
IOS_RUNTIME = "com.apple.CoreSimulator.SimRuntime.iOS-26-3"


def git(repo, *args):
    return subprocess.check_output(
        ["/usr/bin/git", "--no-optional-locks", "-C", str(repo), *args],
        timeout=30, stderr=subprocess.DEVNULL
    )


def check_source_path(path):
    if (
        not isinstance(path, str) or len(path) > 300 or not path.startswith("Meadow/")
        or ".." in PurePosixPath(path).parts or not path.endswith(".swift")
        or not re.fullmatch(r"[\w /.+()\-]+", path)
    ):
        raise ValueError("Expected a tracked Meadow Swift path")


def source(repo, path):
    commit = git(repo, "rev-parse", "--verify", "HEAD").decode().strip()
    if path is None:
        files = git(repo, "ls-tree", "-r", "--name-only", commit, "--", "Meadow").decode().splitlines()
        return {"text": f"Meadow · {commit[:12]}\n" + "\n".join(f for f in files if f.endswith(".swift"))[:7000]}
    check_source_path(path)
    data = git(repo, "show", commit + ":" + path)
    return {"text": f"{path} at {commit[:12]}\n" + data[:12000].decode("utf-8", errors="replace")}


def draft(repo, scratch, path, patch):
    check_source_path(path)
    if not isinstance(patch, str) or not patch.startswith("diff --git ") or len(patch.encode()) > 16000:
        raise ValueError("Expected a bounded unified diff")
    commit = git(repo, "rev-parse", "--verify", "HEAD").decode().strip()
    original = git(repo, "show", commit + ":" + path)
    drafts = scratch / "drafts"
    drafts.mkdir(exist_ok=True, mode=0o700)
    workspace = Path(tempfile.mkdtemp(prefix="draft-", dir=drafts))
    try:
        target = workspace / path
        target.parent.mkdir(parents=True)
        target.write_bytes(original)
        command = ["/usr/bin/git", "-c", "core.hooksPath=/dev/null", "apply"]
        data = patch.rstrip("\n").encode() + b"\n"
        scope = subprocess.check_output(
            [*command, "--numstat", "-z"], input=data, cwd=workspace, timeout=10, stderr=subprocess.DEVNULL
        )
        parts = scope.rstrip(b"\0").split(b"\t", 2)
        if len(parts) != 3 or parts[2] != path.encode() or not all(n.isdigit() for n in parts[:2]):
            raise ValueError("Draft must modify exactly the requested Swift file")
        if re.search(r"^(?:new file mode|deleted file mode|new mode|old mode|rename |copy )", patch, re.M):
            raise ValueError("Draft must keep the existing file and mode")
        subprocess.run([*command, "--check"], input=data, cwd=workspace, check=True, timeout=10, stderr=subprocess.DEVNULL)
        subprocess.run(command, input=data, cwd=workspace, check=True, timeout=10, stderr=subprocess.DEVNULL)
        if not target.is_file() or target.is_symlink():
            raise ValueError("Draft did not produce a regular Swift file")
        (workspace / "change.patch").write_bytes(data)
        (workspace / "base").write_text(commit + "\n")
        return {"text": f"Draft {workspace.name} · {commit[:12]} · {path}"}
    except Exception:
        shutil.rmtree(workspace)
        raise


def snapshot(repo, commit, folder):
    with subprocess.Popen(
        ["/usr/bin/git", "--no-optional-locks", "-C", str(repo), "archive", commit, "Meadow"],
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL
    ) as archive:
        with archive.stdout:
            subprocess.run(["/usr/bin/tar", "-xf", "-", "-C", str(folder)], stdin=archive.stdout, check=True, timeout=90)
        if archive.wait(timeout=15) != 0:
            raise ValueError("Could not export tracked Meadow sources")


def xcode_run(env, folder, log, arguments):
    with log.open("wb") as output:
        return subprocess.run(
            ["/usr/bin/xcrun", "xcodebuild", *arguments],
            cwd=folder, env=env, stdout=output, stderr=subprocess.STDOUT, timeout=570
        ).returncode


def diagnostics(log):
    markers = ("error:", "failed", "executed ", "test case ", "warning:")
    with log.open(errors="replace") as content:
        relevant = [line.strip()[:600] for line in content if any(term in line.lower() for term in markers)]
    return "\n".join(relevant[-12:])


def validate(repo, scratch, action, env, simctl):
    commit = git(repo, "rev-parse", "--verify", "HEAD").decode().strip()
    with tempfile.TemporaryDirectory(prefix="xcode-", dir=scratch) as temporary:
        folder = Path(temporary)
        snapshot(repo, commit, folder)
        log = folder / "build.log"
        products = folder / "Build" / "Products" / "Debug-iphonesimulator"
        status = xcode_run(env, folder, log, [
            "-project", "Meadow/Meadow.xcodeproj", "-scheme", "Meadow", "-configuration", "Debug",
            "-destination", "generic/platform=iOS Simulator", "-derivedDataPath", str(folder),
            "CODE_SIGNING_ALLOWED=NO", "build"
        ])
        if status != 0 or action == "build":
            return {"ok": status == 0, "text": f"Meadow {commit[:12]} · iOS build exit {status}\n" + diagnostics(log)}

        device = simctl("create", "Sheepjet Office · temporary XCTest", PHONE_TYPE, IOS_RUNTIME).decode().strip()
        try:
            simctl("boot", device, timeout=35)
            simctl("bootstatus", device, timeout=100)
            simctl("install", device, str(products / "Meadow.app"), timeout=45)
            simctl("addmedia", device, str(folder / "Meadow/Meadow/Assets.xcassets/OnboardingHero.imageset/hero.jpg"), timeout=90)
            result = folder / "Signup.xcresult"
            test_log = folder / "test.log"
            status = xcode_run(env, folder, test_log, [
                "-project", "Meadow/Tests/SignupUIChecks.xcodeproj", "-scheme", "SignupUIChecks",
                "-destination", "platform=iOS Simulator,id=" + device,
                "-derivedDataPath", str(folder / "UITests"), "-resultBundlePath", str(result),
                "-parallel-testing-enabled", "NO", "CODE_SIGNING_ALLOWED=NO", "test"
            ])
            summary = ""
            if result.is_dir():
                try:
                    report = subprocess.check_output(
                        ["/usr/bin/xcrun", "xcresulttool", "get", "test-results", "summary", "--path", str(result)],
                        env=env, stderr=subprocess.DEVNULL, timeout=15
                    )
                    counts = json.loads(report)
                    summary = f"{counts.get('passedTests', 0)} passed · {counts.get('failedTests', 0)} failed · {counts.get('skippedTests', 0)} skipped\n"
                    if status == 0 and not counts.get("passedTests", 0):
                        status = 1
                except (subprocess.SubprocessError, ValueError):
                    if status == 0:
                        status = 1
            elif status == 0:
                status = 1
            return {"ok": status == 0, "text": f"Meadow {commit[:12]} · SignupUIChecks exit {status}\n" + summary + diagnostics(test_log)}
        finally:
            for operation in ("shutdown", "delete"):
                try:
                    simctl(operation, device, timeout=35)
                except subprocess.SubprocessError:
                    pass
