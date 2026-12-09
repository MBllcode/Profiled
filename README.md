<div align="center">
  <h1><img src="src/Profiled.Ui/src/assets/branding/profiled-128.png" width="64" height="64" alt=""><br>Profiled</h1>
  <p><strong>One desktop. Multiple setups.</strong></p>
  <p>A Windows desktop utility for managing display layouts, applications and workspace profiles.</p>
  <p>Switch displays, open apps and files on assigned monitors, and prepare your desktop with profiles you control.</p>
  <p>
    <a href="https://github.com/MBllcode/Profiled/releases"><strong>Windows downloads</strong></a>
  </p>
  <p>
    <a href="https://github.com/MBllcode/Profiled/actions/workflows/ci.yml"><img src="https://github.com/MBllcode/Profiled/actions/workflows/ci.yml/badge.svg" alt="Build and test"></a>
    <img src="https://img.shields.io/badge/platform-Windows_x64-0078D4" alt="Windows x64">
    <img src="https://img.shields.io/badge/UI-English_%2F_Polski-5B8CFF" alt="English and Polish">
  </p>
  <p><a href="#download-and-run">Get started</a> · <a href="#first-launch-setup">First launch</a> · <a href="#see-it-in-action">Screenshots</a> · <a href="docs/user-guide.md">User guide</a></p>
</div>

[![Profiled dashboard with the profile list, the selected Studio profile and its display layout preview](docs/screenshots/dashboard-window.png)](docs/screenshots/dashboard-window.png)

Keep profiles for your desk, TV, projector, or gaming setup. Profiles can share the same displays and open different applications. Choose **Run profile** to start a profile and **End profile** to restore your saved monitor layout.

The dashboard lists your profiles as cards with their displays and real app icons, with search for longer lists. The selected profile shows a quick preview in tabs (**Displays**, **Applications**, **Desktop changes**, **Shortcuts**), opens each editor from its tab, can be renamed in place, and shows when it was last edited. Status messages appear in the middle of the title bar, and the tray menu offers the same profiles.

## Download and run

See what changed in [Profiled 0.4.3](docs/releases/v0.4.3.md). Profiled checks for signed updates on startup and from **About**, and installs them in place.

1. From [GitHub Releases](https://github.com/MBllcode/Profiled/releases), download `Profiled.exe` or extract `Profiled-win-x64.zip`.
2. Put the EXE in a permanent folder and open it. Keep this location when enabling **Start with Windows**.
3. Complete the first-launch setup below.

Requires **Windows x64** and the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). The download includes .NET; you do not need Node.js, a .NET SDK, or build scripts. Apps and files are optional in each profile.

## First launch setup

On a fresh launch, Profiled opens a three-step setup:

1. Choose **English** or **Polish**.
2. Review the display layout to restore when you end a profile. Choose **Change layout** if you want to adjust it.
3. On **Summary**, choose **Save and open dashboard**. **Shortcuts** and **General settings** are optional and return you to Summary.

Use **Add profile** on the dashboard to create a workspace. Under **After ending a profile**, you can edit your saved display layout, restoration actions and end-profile shortcuts at any time.

[![First-run summary with completed language and display settings, plus optional shortcuts and general settings](docs/screenshots/onboarding-window.png)](docs/screenshots/onboarding-window.png)

[Full walkthrough](docs/user-guide.md#first-launch-setup)

## See it in action

Click any screenshot to view it at full resolution.

### 1. Choose your displays

Add detected screens, drag them into position, and set the primary display, resolution, and refresh policy.

[![Displays page with the profile layout preview and per-monitor settings](docs/screenshots/displays-window.png)](docs/screenshots/displays-window.png)

### 2. Assign apps and files to monitors

In **Profile applications**, select **Add application or file** under a monitor. Choose a suggested app, search by name, paste a full path, or choose a file in the Windows picker. Search builds a local index of common file types across ready drives, including executables, Visual Studio solutions, spreadsheets, and PDFs. Documents open in their associated Windows app.

Use **Show window** to open the application at its own window size and position, or **In background** to minimize it without activating it. Move an entry with **Move to another display** or drag its name to a different monitor. Each card shows the item name and launch mode. Leave the monitor lists empty for a display-only profile.

[![Profile applications with Notepad in the background on the side display and Microsoft Edge in a window on the main display](docs/screenshots/application-window.png)](docs/screenshots/application-window.png)

### 3. Decide what happens to the desktop

Choose whether to hide desktop icons or the taskbar, move the cursor, or close and minimize windows. Enable **Close profile applications** in the default setup to request a normal window close for apps that Profiled can verify it started during the session.

[![Profile behaviour page with desktop, window and application actions](docs/screenshots/behaviour-window.png)](docs/screenshots/behaviour-window.png)

### 4. Switch with a shortcut

Assign a keyboard shortcut or controller combination to a specific profile and a separate shortcut to restore your default setup. Controller buttons are labelled for the controller you use (PlayStation, Xbox or Nintendo). Shortcuts work while Profiled is running in the tray. The tray menu also lets you switch directly.

[![Profile shortcuts page with keyboard and controller configuration](docs/screenshots/shortcuts-window.png)](docs/screenshots/shortcuts-window.png)

## Inside the project

| Project | Responsibility |
| --- | --- |
| `Profiled.Ui` | React + TypeScript dashboard, editors, first-launch setup, EN/PL translations |
| `Profiled.Desktop` | WPF + WebView2 host, title bar, tray, shortcuts, signed updates, optional LAN API |
| `Profiled.Core` | Profiles, transitions, validation, settings and runtime state |
| `Profiled.Windows` | Native displays, application processes, windows and cursor control |

See [Architecture](docs/architecture.md) for the profile activation pipeline and project boundaries. [Development](docs/development.md) covers building, tests, packaging and releases.

[User guide](docs/user-guide.md) · [Architecture](docs/architecture.md) · [Remote Control](docs/remote-control.md) · [Changelog](docs/CHANGELOG.md)

Profiled is under active development. Display modes depend on Windows and connected hardware. The screenshots show example profiles and display labels with user-defined names.

## License and security

Profiled is licensed under [MIT](LICENSE). [Third-party notices](docs/licenses/README.md)
are available from **About** (select **Profiled** in the title bar) and are included in the ZIP. For vulnerability reports and Remote Control
boundaries, see the [security policy](.github/SECURITY.md).
