# Meadow Xcode tasks in Office

In Tasks, open **New task** and choose any teammate.

- `Check iOS simulator status`
- `Boot the Apple Watch simulator`
- `Inspect a screenshot from the iOS simulator`
- `Build Meadow with Xcode`
- `Run Xcode test for Meadow`
- `List Meadow source files`
- `Read Meadow source Meadow/Meadow/Views/Onboarding/SignupIdentity.swift`
- `Propose a fix to Meadow source Meadow/Meadow/Views/Onboarding/SignupIdentity.swift`

Meadow source tasks use the private Git mirror configured on the Mac bridge.
Refresh its checked-out ref when the team should work from a new base. Build
and test results include the exact source commit. Source drafts are checked
and applied to an isolated draft directory next to the bridge queue, with the
patch and its base recorded for review.

The existing Meadow scheme builds for iOS. The separate SignupUIChecks
scheme runs on a fresh simulator with the tracked fixture image installed.
The Office iPhone and Apple Watch can be booted or inspected independently.
The current Meadow project has no watchOS test scheme. Builds and XCTest
runs use committed source. Reviewing, integrating and testing an uncommitted
draft are separate steps.
