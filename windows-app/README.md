# TYMVERA for Windows

Native Windows desktop application for **TYMVERA** built with Electron, bundling the production web app offline-first with persistent System Tray operation and native Windows 10/11 Toast notifications.

## Features

- **Offline-first bundled UI**: Packages `dist/` directly inside the app and serves it locally (`http://localhost:41835`), preserving `IndexedDB`, `localStorage`, and Firebase Google Sign-In.
- **Real Windows Toast notifications**: Registers `app.web.tymvera.desktop` in Windows `AppUserModelId` and dispatches native Windows Action Center notifications via Electron's `Notification` API (with WinRT `ToastNotificationManager` fallback).
- **System Tray persistence**: Closing the window minimizes TYMVERA to the Windows system tray so scheduled block reminders continue firing in the background.
- **Start with Windows**: Optional `--hidden` startup launch toggle in **Account → Windows reminders** (and in the tray menu).
- **Wake & catch-up handling**: Checks schedules every 10 seconds, schedules an exact timer for the next upcoming block, listens to `powerMonitor` `resume` events, and summarizes missed reminders (up to 12 hours) on wake/reopen.

## Development & Packaging

From the repository root:

```sh
# Build the web app and launch TYMVERA for Windows locally
npm run windows:dev

# Package unpacked Windows build + NSIS installer + portable .exe
npm run windows:dist
```

Outputs are written to `windows-app/dist/`:
- `TYMVERA-Windows-<version>-x64.exe` — Windows NSIS installer (Desktop & Start Menu shortcuts)
- `TYMVERA-Windows-Portable-<version>-x64.exe` — Single-file portable Windows executable
- `win-unpacked/TYMVERA.exe` — Unpacked desktop app directory
