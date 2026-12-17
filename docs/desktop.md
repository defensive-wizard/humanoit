# Windows desktop app

Humanoit can run in its own Windows desktop window. It uses [Neutralinojs](https://neutralino.js.org/) with the Microsoft Edge WebView2 runtime that comes with Windows 10 and 11, so it does not bundle Chromium or use Electron. The window shows the same editor as [localhost:5848/editor](http://localhost:5848/editor), without a browser address bar. It starts Companion for you and stops it when you close the window.

## Launch

Use **Node.js 22.12 or newer**. From the repository root, run

```powershell
npm ci
npm run desktop
```

You can also double-click [`desktop/Humanoit Desktop.cmd`](../desktop/Humanoit%20Desktop.cmd) after running `npm ci` once. For a Desktop or Start menu shortcut, point it at that file and set **Run** to **Minimized** so its terminal stays out of the way. Only one Humanoit window runs at a time. Launching again brings the open window to the front.

The first launch takes about a minute. It downloads the pinned Neutralinojs runtime (about 8 MB) from the publisher's GitHub releases, checks its size and SHA-256, and builds the editor. Later launches reuse the build until the editor sources change. To prepare everything without opening a window, run `npm run desktop:setup`.

In the window, choose **Connect** and then **Allow connection** the first time, just as in a browser. Companion is already running. With **Remember this connection** turned on, later launches reconnect automatically. Character packages and optional tools install through **Settings → Integrations → Packages** as described in [package setup](packages.md).

| Command | Purpose |
| --- | --- |
| `npm run desktop` | Download the runtime if needed, rebuild if the sources changed and open the window |
| `npm run desktop -- --rebuild` | Rebuild the editor first |
| `npm run desktop -- --wait` | Keep the terminal attached and print Neutralinojs output until the window closes |
| `npm run desktop -- --integrated-gpu` | Render on the power-saving GPU, for example to save battery |
| `npm run desktop:setup` | Download, build and stage without opening the window |

## How it works

1. [The launcher](../desktop/launch.mjs) downloads the runtime, builds `output/web` with the same settings as `npm run dev` and stages a small Neutralinojs app in `%LOCALAPPDATA%\Humanoit\Desktop\app`. Nothing is written to the checkout except the usual `output/web` build.
2. Neutralinojs opens a native window with a [start-up screen](../desktop/resources/index.html) and launches [the host extension](../desktop/host.mjs) with the same Node.js executable.
3. The host serves the editor on `127.0.0.1:5848`, or on 5850 or 5872 if 5848 is taken. It starts Companion on `127.0.0.1:5868` as a child process. If Companion is already running, the host uses it and leaves it running afterwards.
4. The window then opens the editor from that loopback address. Because this is one of the editor origins Companion already trusts, asset loading, the package service worker, Companion requests, its CORS checks, the approval pop-up and the MCP WebSocket ports work as they do in a browser.
5. When you close the window, Neutralinojs exits and its connection to the host closes. The host stops the editor server and ends Companion along with any helper processes it started. Companion also exits on its own if the host stops unexpectedly.

On laptops with two GPUs, WebView2 would otherwise render on the power-saving one. The launcher asks it for the discrete GPU, which keeps the 3D viewport smooth. Windows graphics settings cannot do this because every WebView2 app shares the same `msedgewebview2.exe` GPU process.

The Neutralinojs native API is limited to what the start-up screen needs. The editor page does not receive Neutralinojs globals or a native API token.

## Files and logs

| Location | Contents |
| --- | --- |
| `%LOCALAPPDATA%\Humanoit\Desktop\neutralino-v6.11.0` | Verified Neutralinojs binary, installed as `humanoit-desktop.exe`, and client library |
| `%LOCALAPPDATA%\Humanoit\Desktop\app` | Staged config and start-up screen, recreated on every launch |
| `%LOCALAPPDATA%\Humanoit\Desktop\logs` | `host.log` and `companion.log` from the last launch |
| `%APPDATA%\humanoit-desktop.exe` | WebView2 profile, including the remembered Companion connection |
| `%APPDATA%\dev.humanoit.desktop` | Saved window size and position |

To remove the desktop app, close it and delete `%LOCALAPPDATA%\Humanoit\Desktop`, `%APPDATA%\humanoit-desktop.exe` and `%APPDATA%\dev.humanoit.desktop`. Projects, packages and `~/Humanoit/PrivateAssets` are separate.

## Troubleshooting

- **The window says Humanoit did not start.** Check that `node --version` reports 22.12 or newer, then read `host.log`.
- **Ports 5848, 5850 and 5872 are in use.** Close the other programs using them. If one of these ports already serves the same editor build, for example from `npm run dev`, the desktop app reuses it.
- **Companion stopped.** Read `companion.log`. Port 5868 must be free or used by Humanoit Companion.
- **WebView2 is missing.** Install the [Evergreen WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) from Microsoft.
- **Debugging the page.** Set `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333` before `npm run desktop -- --wait` and attach Edge DevTools or Playwright to `http://127.0.0.1:9333`. Do not leave this enabled.

Run `node --test tests/desktop/*.test.mjs` after changing the desktop files.
