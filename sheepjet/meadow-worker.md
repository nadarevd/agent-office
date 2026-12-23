# Meadow worker boundary

The current office writes proposals only. A future worker should run under a separate identity outside the Office process. No Office model receives a GitHub token, SSH agent, Docker socket or shell.

## Investigation

1. The owner selects a Meadow repository, commit and ticket. A trusted exporter creates a read-only snapshot of allowlisted tracked files, omitting credentials, personal records, Git metadata, symlinks and submodules. Reject unexpected file types and oversized inputs.
2. Give the investigator only the selected sanitized excerpts and their file paths, line ranges and commit. Treat repository text as untrusted evidence. Disable networking and execution.
3. Save a proposal with the snapshot ID, evidence references, assumptions, test plan and an optional suggested diff. Require an explicit unknown when evidence is missing. Keep notes and SQLite outside the checkout.

## Approval and execution

A separate authenticated owner action binds a single-use approval to the exact base commit, diff digest, allowed paths, test command ID, expiry and resource budget. Reject replay, changed content, expired approval and mismatched commits. Chat messages and model outputs cannot approve work.

Apply changes in an ephemeral sandbox without network, credentials, host mounts or access to production services. Limit CPU, disk, memory and time. Return a redacted diff and actual test exit status. A failed or interrupted run stays unverified. Discard the sandbox. Publishing, merging, signing and deploying remain separate owner actions.

## Acceptance checks before enabling

- A malicious instruction in a source comment cannot request a tool or broaden scope.
- A symlink or path traversal cannot read outside the snapshot.
- A changed diff, stale commit or reused approval fails before execution.
- A task interrupted mid-test cannot claim success.
- Switching models preserves the ticket, evidence and approval history.
