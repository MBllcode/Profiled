# Using Profiled

[← Back to README](../README.md)

## Download and updates

On a build that supports signed updates, select **Check for updates** in **About** or use the sidebar notification (above the landscape) when a new version is available. Release notes appear in the interface language. Download it, then choose **Install and restart**. End your active profile and finish editing first. See [In-app updates](updates.md).

Download `Profiled.exe` or `Profiled-win-x64.zip` from [GitHub Releases](https://github.com/MBllcode/Profiled/releases). Extract the ZIP if needed (it includes the EXE and license texts), keep the EXE in a permanent folder, and launch it. The package includes .NET; the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) is required separately.

To update Profiled, exit it from the tray and replace the EXE in its permanent folder. If upgrading a release named GameShell, exit the old app first and keep its existing data folder. Profiled detects the previous installation’s settings, including backups. Enabled desktop and Start menu shortcuts are recreated as **Profiled**. Replace any manually pinned shortcut that still points to the old EXE.

## First launch setup

1. In **Interface language**, choose English or Polish.
2. In **Display layout**, review what Profiled will restore when you select **End profile**. **Change layout** opens the editor to adjust positions, primary display, resolution and refresh settings.
3. In **Summary**, confirm the language and layout. Open **Shortcuts** to set an optional end-profile shortcut, or **General settings** to manage startup and Windows integration. **Save changes** and **Back** return to the summary. If you go back with unsaved changes, you can discard them or continue editing. Use **Save and open dashboard** to finish with or without optional settings.

![First-run summary with optional shortcuts and general settings](screenshots/onboarding-window.png)

Profiled creates the settings file before setup finishes. Launching again opens the wizard until you save the completed setup. After completion, **Add profile** is available on the dashboard and optional settings remain editable there.

## After ending a profile

Open **After ending a profile → Monitor layout** on the dashboard. Choose **Use current layout** to capture the current arrangement, or edit the layout, then choose **Save changes**.

Under **What to restore**, choose whether ending a profile shows taskbars and desktop icons, restores minimized windows, and closes apps started by the profile. Verified session apps receive a normal close request so they can show a save prompt. Apps already open, shared document editors, and apps whose process Profiled cannot verify may stay open. Assign a keyboard or controller shortcut under **End profile shortcut**.

## Create a profile

1. On the dashboard, choose **Add profile** and give it a name, such as `Living room`. Names keep the capitals and spaces you type.
2. In **Profile displays**, use the current layout or click detected display tiles to add them. Drag the preview tiles to arrange them. Select a tile to edit its primary status, position, resolution, and refresh policy. You can save a display-only profile now or continue to add optional actions.
3. In **Profile applications**, use **Add application or file** under the display where you want it to open. Leave the lists empty for a display-only profile.
4. In **What the profile changes**, enable the desktop changes you want. New profiles start with desktop actions disabled.
5. In **Profile shortcuts**, assign a keyboard or controller combination if desired. Choose **Save changes**.

Controller buttons are shown with the names and symbols of the controller you connected last, for example **Square + Share** on a PlayStation controller or **X + View** on an Xbox controller. Profiled remembers that controller after you disconnect it. Connecting a controller from another family switches the labels; an unrecognised controller shows generic names such as **West**.

**Refresh displays** reloads Windows inventory. **Use current layout** replaces the draft with the current Windows arrangement. **Reset canvas** restores the profile's saved draft layout (or an empty layout for a new profile); it is not a Windows display reset. Changes take effect when you run the profile, not merely when you edit its preview.

For example, `Football` can use the TV on its own, while `Desk` and `Editing` can share the same monitors with different apps and files.

### Assign apps and files to displays

Choose a suggested app, search by name, paste a full path, or open the Windows file picker. Search covers common file types on ready drives. Documents open in the app associated with their file type in Windows.

- **Show window** opens the application at its own window size and position. The application can use its own fullscreen mode and choose its display. **In background** minimizes the window without activating it.
- Drag an app name onto another display or use **Move to another display**. Each entry keeps its saved path and launch mode.
- App assignments from existing profiles follow the display when Profiled reconciles two saved identities for the same screen. If a display is unavailable, the app stays saved and can be reassigned in **Profile applications**.
- Profiles from older versions can still show their saved legacy launcher. Remove it there if you want to use only the per-display app list.

![Profile applications assigned to two displays in an example configuration: Notepad in the background and Microsoft Edge in a window](screenshots/application-window.png)

## Run and end a profile

Select a profile on the dashboard to see its settings. Each card in the list shows the profile's name, its display and app counts, and the icons of its apps; the selected card turns copper. Use **Search profiles** above the list when you have many profiles. The tabs under the profile name preview its **Displays**, **Applications**, **Desktop changes** and **Shortcuts**; double-click a tab or use the pencil on the preview to open that editor. The pencil next to the name renames the profile (end it first if it is running). The bottom of the page shows when the profile was last edited. Click **Run profile** to activate the workspace. You can also use its assigned shortcut or the tray menu. Profiled applies the display configuration and enabled desktop/launcher actions.

Choose **End profile** on the dashboard or in the tray, or use your assigned shortcut. Closing the main window normally leaves Profiled running in the tray, where saved keyboard and controller shortcuts still work. Choose **Close Profiled** in the tray to exit completely.

Profiles remain active until you choose another profile or end the current one. Profiles without an application do not start game monitoring or launcher recovery. With a supported application enabled, game-session monitoring can return focus to that application after a game exits.

## Startup and language

**General settings** on the dashboard contains:

- **Interface language:** English or Polish.
- **Start with Windows** and **Start minimized**.
- **Startup behaviour:** start without a profile, restore the last state, or run a selected profile.
- Start-menu and desktop shortcuts.

![General settings: interface language, startup target, and Windows shortcuts](screenshots/general-window.png)

Profiled runs as a normal Windows application with Explorer. The former Explorer replacement / Console Shell feature has been removed. Names such as `Console` or `PC` are ordinary user-created profile names, not built-in modes.

Select **Profiled** (the icon and name) in the title bar to open **About**. **Application license** and **Component licenses** open the included texts offline. Press **Close** or **Escape** to return.

![About Profiled with the installed version and license links](screenshots/about-window.png)

## Status notices and the tray

Messages such as *Saved*, *Profile ended*, progress while a profile starts, and errors appear in the middle of the title bar. Information notices disappear after a few seconds; errors stay until the next action.

The tray icon menu shows the running profile with a copper mark. Use it to run another profile, end the current one, open the window, or choose **Close Profiled** to exit.

## Display refresh rates

**Highest available** uses the modes Windows reports after activating the target display. The dashboard preview shows *Up to … Hz* once Profiled knows that rate. **Fixed** requires the selected mode to be available. A TV advertising only 60 Hz cannot be forced to 144 Hz by a saved profile; check its input mode, cable, and Windows display settings.

When Windows reports the same supported HDMI display under different identities, Profiled can combine the entries and keep its model name. For inactive screens, it can use a known preferred or remembered resolution. If no valid resolution is known, turn on the screen and choose **Refresh displays** before adding it.

## Troubleshooting

| Problem | Where to look |
| --- | --- |
| A screen is missing | Reconnect it, wait for Windows to detect it, then choose **Refresh displays**. |
| An app or file does not open | Check its path and assigned monitor in **Profile applications**. For documents, check that Windows has a default app for the file type. |
| A shortcut is rejected | Choose a combination that is available for a profile or the **End profile** action. |
| The window is off-screen after a display change | Open Profiled from the tray; saved placement is checked against active monitors. |
| Unexpected startup target | Review **Startup and Windows shortcuts → Startup behaviour**. `Profiled.exe --safe-mode` opens the UI and restores the saved monitor layout on a fresh process. |

Settings, runtime state and logs live in `%LOCALAPPDATA%\Profiled` on fresh installations. Earlier installations may still use `%LOCALAPPDATA%\GameShell`. Before sharing logs or settings, remove personal paths and the Remote Control authentication token.
