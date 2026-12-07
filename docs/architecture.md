# Architecture

[← Back to README](../README.md)

Profiled separates desktop presentation, mode/session decisions, and Windows side effects. The UI describes the desired profile; native services apply it.

```mermaid
flowchart LR
    UI[React UI] --> Bridge[WPF / WebView2 bridge]
    Bridge --> Commands[Mode command service]
    Tray[Tray / keyboard / controller] --> Commands
    API[Optional LAN API] --> Commands
    Commands --> Sessions[Session manager]
    Sessions --> Modes[Mode orchestrator]
    Modes --> Displays[Display transition service]
    Modes --> Workflow[Windows desktop / application workflow]
    Displays --> Native[Windows DisplayConfig]
```

## Project boundaries

| Project | Main responsibilities | Depends on |
| --- | --- | --- |
| `Profiled.Core` | Models, state machines, validation, settings, transitions, service interfaces | Logging abstractions |
| `Profiled.Windows` | DisplayConfig interop, mode enumeration, process/session monitoring, window/cursor operations | Core |
| `Profiled.Desktop` | WPF lifecycle, dependency injection, WebView bridge, tray, hotkeys, SDL controller input, HTTP host | Core, Windows |
| `Profiled.Ui` | React profile/setup flows, form drafts, layout preview, localization | Typed WebView message contract |

`tests/Profiled.Core.Tests` contains xUnit tests across the core, Windows mapping/geometry, and desktop routing/security boundaries. UI tests use Node's built-in test runner for routing, display identity/topology, shortcuts, localization, and status mapping.

## A profile transition

1. UI, tray, shortcut, or API resolves a command through `IModeCommandService`.
2. The session manager serializes lifecycle work and resolves the profile's app assignments, legacy launcher, behaviour, and shortcuts.
3. Display discovery waits for stable inventory. The transition service applies the requested topology and verifies it.
4. The Windows workflow applies enabled desktop actions, waits for display stability before launching, and places application windows on the assigned displays. Documents use Windows file associations. The workflow records the process ID and start time for launches it can verify. Default setup can request a normal close for those processes after checking their identity again.
5. `ProfileApplicationPolicy` enables game monitoring only for supported applications with launch enabled. Display-only profiles stay `ProfileActive` without monitoring or recovery. Default setup runs the restoration path; transition failures can use the captured rollback layout.

Startup resolves one target from startup preferences and committed runtime state. Default setup reconciliation also restores desktop behaviour when the display topology already matches; matching monitors alone does not imply that the taskbar, cursor, or launcher state is correct.

## Display identity

Known physical displays are stored separately from transient Windows observations and profile-local settings. A route, adapter identifier, friendly name, or mode-list change does not by itself mean a new physical monitor.

Historical capability data is diagnostic. `AutoHighest` uses the active modes currently exposed by Windows after activation. `Fixed` remains strict. Normal transitions do not reset GPUs, monitor devices, HDMI inputs, or TV power.

## Persistence and state

- `%LOCALAPPDATA%\Profiled\settings.json` stores configuration. Callers receive independent snapshots; the cache is published only after a successful atomic save. A backup supports recovery. The shared data-directory resolver keeps upgraded installations using their existing settings, state and backups.
- `state.json` stores committed runtime targets and return/previous layouts. Writes are serialized and use temporary-file replacement plus backup fallback.
- Backend-owned transient operation state drives the status notice in the title bar. Transition IDs prevent an older completion from clearing newer work.
- Each profile configuration carries `lastEditedAt`. `ProfileEditStamps` sets it on save only for profiles whose validated content changed, so activating or round-tripping a profile keeps its timestamp. `state.json` also records the last profile run (`lastProfileRunId`, name and time); the status resolves the current name by ID, so a renamed profile still shows correctly.
- Profile names keep the case and inner spaces the user typed. Validation trims them, folds runs of whitespace and makes duplicates unique; lookups compare names case-insensitively.
- Session generations reject late game/process callbacks from an earlier session.

## Host and UI

The manifest declares PerMonitorV2 before any WPF, tray, or WebView HWND is created. Saved window placement is checked against active monitor work areas after topology changes.

The React dashboard keeps the profile list (with search), the selected profile and its quick preview together. The preview is a tab list (Displays, Applications, Desktop changes, Shortcuts): a tab shows a read-only summary, its edit key or a double-click opens the matching editor, and the name key opens a rename dialog. `dashboardModel.ts` derives the list summaries, preview rows and the “Last edited” label. Profile cards are layered modules (`.pd-profile-row` and the `.pd-card-*` layers in `profiled-dashboard.css`), each a size container so its decoration shortens on narrow columns. Controller buttons are stored by position (South, East, West, North, Back…); `controllerDisplayMapper.ts` names them per family and `controllerFamilyMemory.ts` keeps the family of the last connected controller in WebView storage, so labels and `ControllerButtonGlyph` symbols survive disconnects and restarts. First run routes through Language, Display layout and Summary. Summary opens the same shortcut and general-settings editors used from the dashboard and preserves the setup draft while they are open.

Editor pages place their footer in a dedicated grid row and scroll or reflow within the available workspace; footers carry actions only. Status notices (progress, saved, errors) are resolved in `app/titleNotice.ts` and sent with the `setTitleNotice` bridge command to the native title bar, which shows them on a small plate in its centre and hides info notices after a few seconds; a hidden live region keeps them available to screen readers. The brand in the native title bar is the About key and raises the About dialog through the WebView bridge. Version and repository come from assembly metadata, and the offline license pages are generated from the checked-in license texts.

The WebView bridge accepts privileged messages only from `https://app.profiled.local` on the default HTTPS port, blocks navigation to other origins, and suppresses popup windows. `about:blank` is allowed only for the missing-assets page and is not a trusted command origin.

## Native and remote boundaries

Desktop also owns the [self-update flow](updates.md). The WebView requests checks, downloads and installation through typed commands. The host verifies release metadata and reserves the idle profile session before handing off to a temporary copy of the same executable. The helper performs replacement and waits for the Windows host and WebView to confirm startup before discarding the backup.

The update trust anchor (the release public key) is pinned in `Profiled.Desktop.csproj` as `ProfiledUpdatePublicKey`, so local and CI builds verify the same signed releases.

The tray menu is a WinForms `ContextMenuStrip` drawn by `SlateTrayRenderer`: a chamfered petrol plate (Windows 11 rounding disabled through DWM), the title-bar head from `TrayBrandItem`, one left edge for all text and the copper selection surface, scaled with the menu's DPI.

Launcher process creation uses a shared Windows adapter. Optional Remote Control is disabled by default, accepts predefined commands, checks a bearer token, and defaults to private/local source addresses. It shares the normal mode-command pipeline rather than changing displays directly. See [Remote Control](remote-control.md).

Builds and automated tests exercise logic and contracts. Real display-driver behaviour, DPI changes at sign-in, hotplug, game detection, and launcher focus still require Windows hardware testing.

## Finding your way through the code

The two active states are **Default setup** and **a selected profile**. Console/PC are not profile types. A profile owns its display layout, application assignments, desktop actions, and shortcuts; identical display layouts are allowed.

| To understand or change… | Start here |
| --- | --- |
| Application choices and whether games are monitored | `src/Profiled.Core/Profiles/ProfileApplicationPolicy.cs` |
| Which profile settings a command uses | `src/Profiled.Core/Profiles/ProfileSettingsResolver.cs` |
| Activation, reactivation, and late game callbacks | `src/Profiled.Core/Profiles/ProfileSessionManager.cs` |
| Display/workflow order, rollback, and runtime commits | `src/Profiled.Core/Runtime/ModeOrchestrator.cs` |
| Profile creation and layout persistence | `src/Profiled.Desktop/Bridge/WebViewDisplayCommandHandler.cs` |
| Form state → settings payload | `src/Profiled.Ui/src/features/settings/buildSettingsPayload.ts` |
| First-run/profile/edit navigation | `src/Profiled.Ui/src/features/setup/setupFlow.ts` and its hooks |

Follow a command from the bridge through the session manager and orchestrator before looking into native Windows adapters. Tests next to these responsibilities cover the policy independently of hardware.

### Compatibility boundary

Settings retain their persisted keys, including `gamingProfiles`, `gameShell`, `gaming`, and `workMode`. The v1 LAN API and older command-line aliases keep their existing contracts. The historical `Console` runtime enum value is reserved for deserialization; it is normalized to the profile state and never emitted by activation. Old Console startup requests resolve an existing selected profile or fall back to the default setup. There is one activation pipeline.

`launcher.type = "None"` is explicit. It clears launch arguments/path and disables launch/foreground flags. Existing profiles with `startLauncher = false` hydrate as no application, preserving their behaviour. Changing the application updates the launch flag; the UI no longer exposes a second competing start checkbox.

## Source organization

Core groups contracts and implementations under `Profiles`, `Displays`, `Runtime`, `Settings`, `Applications`, and `Shortcuts`. Windows adapters are grouped under `Displays`, `Desktop`, and `Applications`. Desktop owns `Hosting`, `Bridge`, `Tray`, `Shortcuts`, `Windowing`, `Displays`, and `RemoteControl`.

The React entry point is `src/Profiled.Ui/src/main.tsx`, which mounts `app/App.tsx`. Feature components live beside their actions and data helpers. Shared primitives live in `shared/ui`; WebView transport and DTOs live together in `bridge`.

`features/profiles/profileModel.ts` defines one editable profile record. Behaviour/application/shortcut maps are derived views, not independently stored state. `profilesFromSettings` handles historical configuration shapes, while `buildSettingsPayload` projects records back to the compatible JSON contract. Backend persisted settings remain versioned DTOs; native observed display snapshots remain distinct from requested profile topologies.

The monitor catalogue facade delegates identity matching, capability policy, projection, and reconciliation to small modules under `Displays/Catalog`. Its public operations remain the entry point for discovery and validation.

Styles enter through `styles.css`, which imports named modules in a fixed cascade order. The shared theme defines the Retro Digital palette (navy and petrol surfaces with a rust accent), precise chamfered corners (a global `corner-shape: superellipse(.2)`, falling back to `bevel`), shared materials for raised parts, copper keys, panels and recessed wells (a rim gradient behind a transparent border, an inner edge, a matte face and a short drop; editor parts take theirs in `materials.css`), the physical button construction, and motion. The packaged IBM Plex Sans (interface), Chakra Petch (brand and headings) and IBM Plex Mono (technical values) fonts include Latin Extended for Polish. Edit the relevant component/theme/geometry module instead of appending another global override. TypeScript rejects unused locals and parameters during the standard build.

Iconography has two layers. The application icon (two displays with the P monogram) is one multi-size `src/Profiled.Desktop/Assets/profiled.ico`: it is the EXE's `ApplicationIcon` (so shortcuts, which point at the EXE, show it), the WPF window icon, and the embedded `Profiled.AppIcon` resource that `AppIcons` resamples for the taskbar and tray; the title bar shows the same artwork from `profiled-64.png`. In the web UI, `shared/ui/AppIcon.tsx` is the single map from a category (displays, applications, desktop changes, restore, shortcuts, settings) or the application icon to the raster variants in `src/assets/icons/<category>` and `src/assets/branding`, chosen by `srcSet` for the pixel density. Those Retro icons mark categories in the sidebar, the preview tabs and heading, the editor steps and page headers, and first-run; they are shown as supplied, without tint or extra frame. Actions (add, edit, delete, run, search, navigation, window keys) keep the simple line icons of `UiIcon`, and the profile list shows only the real icons of each profile's applications.
