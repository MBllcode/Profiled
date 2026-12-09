# Changelog

## [0.4.3](releases/v0.4.3.md)

- Rebuild the profile cards as layered physical modules: a lit petrol material with darker flanks and base, edge light along the rim and a short contact shadow. Selection turns the whole card copper with a single edge.
- Add a fixed-angle diagonal relief to wide cards, shown whole or not at all, and keep it clear of the app icons, which now sit in a recessed dock.
- Frame the profile list in a recessed panel with a copper mark and corner accents. The section edit key in the profile panel now shows its label.

## [0.4.2](releases/v0.4.2.md)

- Show release notes in the interface language. Release bodies carry the Polish translation after a `<!-- lang:pl -->` marker; the app formats headings and lists and falls back to English.
- Move the available-update key above the sidebar landscape and put the version on a second line, so the label is never cut.

## [0.4.1](releases/v0.4.1.md)

- Redesign the profile cards in the dashboard list as constructed modules with an angular title plate, a recessed metadata strip and an app icon module. Selection turns the whole card copper.
- Show controller shortcuts with the button names and icons of the last connected controller family (PlayStation, Xbox, Nintendo). Remember that family across disconnects and restarts; unrecognised controllers use generic names.
- Show **Profiled is up to date** only after a manual check in **About**, and hide it after a few seconds.

## [0.4.0](releases/v0.4.0.md)

- Redesign the dashboard: profile search, app icons in the list, a tabbed quick preview (Displays, Applications, Desktop changes, Shortcuts) that opens each editor, in-place renaming, and the last edit time of each profile.
- Introduce the Retro Digital design: navy and petrol surfaces, a copper accent, chamfered physical controls, fine grain, and the Chakra Petch, IBM Plex Sans and IBM Plex Mono fonts.
- Replace the application icon with one multi-size icon for the EXE, window, taskbar, tray and shortcuts, and refresh existing shortcut icons once. Add Retro category icons across the app.
- Move status messages to the centre of a new full-width title bar. The brand opens About.
- Restyle the tray menu and first-run setup to match.
- Keep capitals and spaces in profile names.
- Lay out editor categories in columns without gaps, scale content on large windows, and show a refresh rate in the preview only when it is known.
- Pin the update public key in the project so every build verifies signed releases.

## [0.3.1](releases/v0.3.1.md)

- Check for signed stable updates on startup, every six hours, or from **About**.
- Show release notes and download progress from the dashboard when an update is available.
- Install verified updates at the existing EXE path and restore the previous version if the new one fails to start.
- Publish signed metadata alongside the portable Windows EXE and ZIP.

## [0.3.0](releases/v0.3.0.md)

- Rename the product, GitHub repository, solution and projects to Profiled. Keep older saved data and Windows startup integration working during upgrades.
- Reduce first-run setup to language, display layout and summary. Shortcuts and general settings are optional from the summary.
- Refresh the dashboard, profile selection, sidebar and display preview. Add compact keyboard-accessible configuration tooltips and subtler hover feedback.
- Add suggested apps and native file icons to app selection. Refine display arrangement, window placement and desktop restoration.
- Use the same keyboard shortcut states for running and ending profiles across English and Polish.
- Add About to the title bar with the installed version, GitHub repository, MIT license and bundled component notices.
- Publish portable Windows x64 assets as Profiled.exe and Profiled-win-x64.zip.

## [0.2.2] - 2026-11-23

- **Show window** opens applications with their own window size and placement, including apps that start in fullscreen. **In background** minimizes the window without activating it.
- Improve tracking of session-started applications so Default setup can close them when **Close profile applications** is enabled. Improve shutdown handling for Playnite's desktop and fullscreen modes.
- Keep the startup indicator in sync while restoring Default setup, and surface warnings when a profile activates with an incomplete action.

## [0.2.1] - 2026-11-21

- Keep controller shortcuts active in the Windows tray and scoped to the profile where they were saved.
- Reconcile duplicate Samsung HDMI display entries in the inventory and saved layouts. Keep the model name, usable resolution and per-display app assignments.
- Save display positions as whole pixels and use a preferred or remembered resolution when the current one is unavailable.
- Request normal window closing only for verified session-started apps when restoring Default setup.
- Update the user guide and profile-applications screenshot.

## [0.2.0] - 2026-11-18

- Assign multiple apps and files to individual monitors and choose whether each window opens maximized or minimizes without activation.
- Search common file types across ready drives, paste a path, or select a file directly. Open documents using their Windows file associations.
- Keep full paths and launch controls visible, with drag and drop and a keyboard-accessible monitor menu.
- Apply the assigned monitor when programs restore a previous window position. Expand borderless windows to the monitor bounds.
- Close tracked profile application windows when restoring the default setup if its close-applications option is enabled.

- Group routine Dependabot updates, keep the SDL wrapper/native runtime together, and limit normal update PRs to 3 npm, 3 NuGet and 1 Actions.
- Keep other major upgrades individual and security updates in separate groups.
- Document the solo-maintainer branch-protection and dependency review policy.

## [0.1.3] - 2026-10-27

- Move the desktop app, tests and CI to .NET 10 LTS with transitive NuGet auditing.
- License GameShell under MIT and include upstream notices for bundled libraries, fonts and runtimes.
- Add an offline license viewer in General and license texts to the release ZIP.
- Check notice coverage, scan full Git history for secrets, and audit dependencies before publishing.
- Add a security policy and weekly Dependabot checks.
- Remove historical generated packages and the personal code tour from published Git history; replace personal commit emails with the GitHub noreply identity.

## [0.1.2] - 2026-10-27

### First-run setup

- Discard the provisional profile when Back returns to its Displays step, including its application, desktop actions and shortcuts.
- Restore **Create a profile later** and clear the draft so repeated Back/Next navigation cannot accumulate unintended profiles.
- After skipping profile creation, Back from General returns directly to the optional profile step.
- Preserve the default setup when cancelling or skipping a provisional profile.

### Interface

- Give native dropdown options opaque dark backgrounds independent of the closed control's hover state.
- Use consistent Segoe UI 9 pt text throughout the tray menu, including Open GameShell.
- Dispose rebuilt tray menu items and the owned font when they are no longer needed.

## [0.1.1] - 2026-10-27

- Bring selected applications to the foreground automatically; remove the redundant behaviour checkbox.
- Keep the profile list aligned on the left when its scrollbar appears, with consistent space around the track.
- Refresh dashboard and behaviour screenshots and their descriptions.
- Keep the personal code tour local and remove it from repository navigation.
- Simplify release downloads to the portable EXE and ZIP, without a separate checksum file.

## [0.1.0] - 2026-10-27

### Distribution and documentation

- Publish portable Windows x64 EXE and ZIP downloads through GitHub Releases, with SHA-256 checksums.
- Build and test tagged releases automatically on Windows before publishing assets.
- Refresh all six screenshots and add the optional Application page to the main README.
- Make downloads the primary entry point; keep build and packaging instructions in the developer guide.

### Code organization and maintenance

- Group backend code and namespaces by domain, and tests by responsibility.
- Co-locate React feature components and helpers; keep shared UI and WebView contracts separate.
- Store each editable profile as one record, deriving maps only for views and compatibility serialization.
- Remove unused models, bridge delegations, imports, parameters and state-free hook wrappers; enable unused-code checks in TypeScript.
- Prune unused/overridden CSS and split the remaining cascade into named modules without changing verified layouts.
- Load only EN/PL WOFF2 font subsets; classify frontend build tools as development dependencies.
- Use framework-provided Desktop DI/logging references, extract host service registration, and separate monitor catalogue policies.
- Preserve application and shortcut edits across pending layout commits; keep profile identity when renaming.
- Add updated architecture navigation and source paths.

### Transition timing and feedback

- Remove profile completion sleeps, including delays retained in older settings.
- Focus application windows as soon as they are ready, with bounded retries instead of a fixed startup sleep.
- Skip desktop-icon fallback waiting after successful restoration and verify actual native window visibility.
- Show temporary, target-specific completion confirmations without keeping controls busy; wrap sidebar status text.
- Distinguish application startup from applying a profile without an application.

### General-purpose profiles

- Use Profiles and Default setup throughout the English/Polish interface and tray.
- Make applications optional; new profiles start with no application and desktop actions disabled.
- Allow multiple profiles with identical display layouts and independent application choices.
- Configure the default setup first; allow first-run setup to finish without creating a profile.
- Keep display-only profiles active without game monitoring or launcher recovery.
- Route legacy Console activation through the profile pipeline; remove the separate Console startup target.
- Rename the session manager/models and settings resolver around profiles, share the UI application type, and remove redundant state checks.
- Preserve existing settings and command aliases; add regression coverage for migration, optional applications, and shared display layouts.


### Desktop lifecycle and data

- Remove Console Shell / Explorer replacement and its compatibility, audio-button, and shell-health services. Keep normal tray startup and legacy mode-command aliases.
- Preserve explicitly selected profile behaviour flags, including display-only profiles.
- Return independent settings snapshots and publish the settings cache only after successful saves.
- Serialize runtime-state writes, use atomic file replacement and backups, and migrate older committed startup targets.
- Restore Work Mode desktop actions even when the monitor layout already matches.

### Host and interface

- Restrict WebView commands and navigation to the local application origin.
- Declare per-monitor DPI awareness before native windows initialize.
- Add shared UI primitives, clearer profile/global settings, and updated English/Polish copy.
- Fit page content above a dedicated footer; adapt the display canvas and compensate drag coordinates for UI scaling.
- Keep layout actions beside the bounded profile-name field and align the reset button with the input.

### Repository and delivery

- Keep the README icon inline with the title and document the automatic first-launch wizard, local settings creation, and completion behaviour.

- Replace compressed desktop screenshots with 2880 × 1800 lossless captures from the running WebView renderer.
- Group build/package tooling under `scripts/` and the changelog under `docs/`, with a documentation index and updated CI commands.

- Stage frontend assets before publishing and replace the packaged EXE only after a successful publish.
- Build dependencies from the npm lockfile and support packaging without launching the app.
- Stop tracking generated frontend bundles and TypeScript cache files; retain source assets and local build outputs separately.
- Add Windows build/test CI, a single frontend test command, and a screenshot-led README with focused user/developer guides.
- Refresh Vite, nanoid, and source-map-js within the existing dependency ranges to resolve the npm audit findings.
