# Documentation

[← Profiled overview](../README.md)

**One desktop. Multiple setups.**

| Start here | What you will find |
| --- | --- |
| [Downloads](https://github.com/MBllcode/Profiled/releases/latest) | Ready-to-run Windows EXE and ZIP |
| [User guide](user-guide.md) | Save a work layout, create profiles, assign apps and files to monitors, and configure shortcuts |
| [Architecture](architecture.md) | Project boundaries, transition pipeline, persistence and native integrations |
| [In-app updates](updates.md) | Update signing, installation, rollback and release configuration |
| [Development](development.md) | Prerequisites, build/test/package commands and manual verification |
| [Remote Control](remote-control.md) | Optional local HTTP API, authentication and endpoints |
| [Home Assistant](home-assistant.md) | REST commands, scripts and LAN verification |
| [Licenses](licenses/README.md) | Project license and bundled third-party notices |
| [Security](../.github/SECURITY.md) | Private vulnerability reporting and security boundaries |
| [Changelog](CHANGELOG.md) | Summary of product and engineering changes |

## Repository map

```text
Profiled.sln        Open the .NET solution
README.md           Product overview and visual walkthrough
src/                Core, Windows services, desktop host and React UI
tests/              .NET tests (frontend tests live beside the UI source)
scripts/            Build, packaging and notice generation
docs/               User/developer guides and screenshots
.github/workflows/  Windows build and test automation
```

Generated bundles, packages, dependency directories and local diagnostics stay outside version control. Screenshots in `screenshots/` are lossless PNG captures of the native Profiled window with example profiles and displays.
