# Companies and Meadow reviews

Office remains a single-owner application behind Cloudflare Access. Anyone admitted to the application can select any company. The boundaries here separate work and data for one owner. They do not authenticate different users.

Meadow keeps the existing SQLite database and knowledge.md in OFFICE_DATA. Each company created with the selector gets a server-generated UUID, its own Colyseus room, and its own SQLite file and optional knowledge.md under OFFICE_DATA/companies/<id>. The registry lives in OFFICE_DATA/companies.json. Back up the registry and each database together. Hires persist. The current limits are 12 companies and 7 people per team. The local inference adapter serializes requests across rooms.

## Running checks

Meadow's Tasks panel shows the most recent report and up to nine older runs. Use Run review or send “Run Meadow review” in chat. Pause stops future jobs after the current check completes. Resume permits queued work. Repeated clicks coalesce into one request. Requests can take several minutes during a cooldown. Manual runs inspect the same commit again. Automatic checks fetch main every six hours and only scan when its tip changes.

The user LaunchAgent net.sheepjet.office-meadow runs the fixed Python entry point ~/sheepjet-work/meadow_worker.py while the Mac account is logged in. A two-minute timer and a watch on the request directory wake it. A lock prevents concurrent runs. The script checks memory pressure and uses low priority, time limits, file count and size limits. Git fetch uses the Mac account's existing Git credentials and a separate shallow bare repository under ~/sheepjet-work/source.git. No branch changes, remote writes, package installs, app builds, signing or project script execution occur.

Only regular Swift blobs in selected Meadow directories are exported to a temporary directory. The Swift frontend parses them without type checking. Bare-slash regex support is enabled. Text rules highlight release reminders, force casts, error paths and skip predicates. Matches require human review. A skipped-test check can represent an intentional production safety guard. The deterministic report is useful without inference. If Ollama is idle, Gemma can prioritize one of the observed categories. The verification step comes from a fixed template. No repository source is sent to a cloud model.

The Office container receives /work/reports read-only and /work/requests writable via OFFICE_WORK=/work. The only recognized filenames are review and paused. The worker never runs request content. Do not mount Git metadata, source, Docker sockets, credentials or the worker executable into the container. Other companies receive no worker handler. This is a deliberately narrow first capability. Free-form task assignments continue to generate proposals.

## Operations

Inspect the LaunchAgent with launchctl print gui/$(id -u)/net.sheepjet.office-meadow. Check ~/sheepjet-work/reports/state.json for the current phase, last successful check, next scheduled check, commit, findings and timestamps. The launchd error log is ~/sheepjet-work/errors.log. If the agent is stopped or the account is logged out, the last report stays visible. Check timestamps before treating it as current.

The worker runs under the Mac owner's identity, so only trusted operator-maintained worker code belongs here. New capabilities that execute arbitrary repository code, browse under a signed-in profile or write changes need separate sandboxed workers, explicitly scoped permissions and audit records. Keep frontier escalation disabled unless data scope, a budget and credential storage have been configured.

## Profile link regression worker

The worker also invokes meadow_fixes.py. Only the reviewed ProfileLinks.swift content digest can enter the standalone Swift harness. A changed source requires another review. Failed supported assertions trigger fixed transformations in a sparse detached Git worktree under ~/sheepjet-work/candidates/<commit>/worktree. The executable runs with networking, file writes and process forks denied. The companion XCTest file is parsed only. Full iOS builds and XCTest execution remain outstanding. Successful results are cached by commit and checked against the worktree diff on subsequent scans.

Tasks shows the exact diff and offers a patch download. Decisions persist in the Office volume under review-<digest>.json. Each decision binds one base commit and patch. Approval does not apply, merge, push, sign or deploy code. Cloudflare Access remains the owner boundary.
