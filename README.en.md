<div align="center">

# TransparentCalendar

**Your calendar, at home on your desktop.**

A transparent Windows calendar for local plans, Outlook calendars, ICS subscriptions and Todoist tasks.

[简体中文](README.md) · [English](README.en.md)

<img src="docs/media/badges.svg" alt="Windows x64 · Local first · MIT" width="300" height="28">

**[Download](https://github.com/TuSiV/TransparentCalendar/releases/latest)** · [Quick start](#quick-start) · [Report an issue](https://github.com/TuSiV/TransparentCalendar/issues)

<img src="docs/media/hero.png" alt="TransparentCalendar rendered preview with a monthly calendar, daily events and tasks" width="100%">

<sub>Rendered application UI with sample data and a composed background; not a Windows desktop capture. The preview shows the Chinese interface.</sub>

</div>

## A lighter place for your plans

| Clear text. Transparent background. | A layout that fits your desktop. |
| :--- | :--- |
| Adjust background opacity from **0% to 100%** without fading text or controls. | Resize from any edge or corner; wide windows use a two-column layout. |
| Switch between **month and week views**, with daily events and tasks below. | Each view remembers its own window size and position. |
| Choose **dark, light or system theme**, font size and accent color. | Combine local plans, multiple Outlook calendars, ICS subscriptions and Todoist tasks. |

Start with local events and tasks without signing in. Connect external calendars or Todoist when you need them. The current application interface is in Chinese.

## Download

| Package | Best for | Link |
| :--- | :--- | :--- |
| **Installer** | Everyday use with an installation wizard | [Open the latest release and select the Setup installer](https://github.com/TuSiV/TransparentCalendar/releases/latest) |
| **Portable** | Running without installation | [TransparentCalendar.exe](https://github.com/TuSiV/TransparentCalendar/releases/latest/download/TransparentCalendar.exe) |
| **Checksums** | Verifying downloaded files | [SHA256SUMS.txt](https://github.com/TuSiV/TransparentCalendar/releases/latest/download/SHA256SUMS.txt) |

Packages are available for **Windows x64**. This documentation describes the source tree; the latest released package may not include unreleased source changes. Use the system tray to reopen a hidden calendar.

## Quick start

1. **Place it.** Drag the empty header area to move the window; drag an edge or corner to resize it.
2. **Add a plan.** Select a date, then click `+` in the event or task section to open a separate window. Click an existing record to view its details; local records and connected Todoist tasks can be edited there.
3. **Make it yours.** Open the gear button to adjust the theme, font size and background opacity in a separate settings window.

| Action | Where to find it |
| :--- | :--- |
| Change month/week view or return to today | Header buttons **周／月** and **今** |
| Complete tasks or reveal completed items | Task circles and the checkmark button |
| Reopen a local task or an ordinary Todoist task whose completion is recorded by the app | Reveal completed items, then click its circle |
| Configure always-on-top, sync or Windows startup | Settings or the tray menu |
| Restore interaction after enabling click-through | Turn it off in the tray, or press **Ctrl + Alt + C** |

With click-through enabled, **empty areas pass clicks to the desktop while dates, buttons, events, tasks, editing panels and resize grips remain interactive**. Change dates or add plans without disabling the mode. The recovery shortcut is configurable; the settings window remains interactive.

Creation, details and editing use separate, opaque, resizable windows. They stay interactive regardless of the calendar's transparency or click-through setting. Saving refreshes the calendar and closes the popup. Closing unsaved changes offers Save, Discard and Cancel. Use **Ctrl + S** to save or **Esc** to close. External calendars remain read-only. Todoist task titles, notes and due dates can be edited; manage recurrence rules in Todoist.

## Calendar and task connections

| Source | View | Available changes | Connection |
| :--- | :---: | :--- | :--- |
| **Local events and tasks** | ✓ | Create, inspect, edit and delete; complete and reopen tasks | No account required |
| **Outlook / Microsoft 365 calendars** | ✓ | Read-only details and links to the original calendar | Microsoft authorization with your own Client ID |
| **ICS / webcal subscriptions** | ✓ | Read-only | Subscription URL and connection test |
| **Todoist** | ✓ | Create, inspect, edit and complete; reopen ordinary tasks whose completion is recorded by the app | Personal API token and a selected project |

Display multiple Microsoft accounts, calendars within each account, and ICS subscriptions together. Each calendar has its own color, visibility and update controls.

Native Google authorization, iCloud CalDAV, external calendar editing and native frosted-glass effects are not included. Use transparent background mode to see the content beneath the window clearly.

<details>
<summary><strong>Add an ICS subscription</strong></summary>

1. Obtain an **ICS or webcal subscription URL** from your calendar provider.
2. Open **设置 → 日历账户 → ICS 订阅** (Settings → Calendar accounts → ICS subscription).
3. Enter a name, URL and color, then run **测试连接** (Test connection).
4. Add the subscription after a successful test. A valid calendar with no events in the next 90 days can still be added.

URLs are masked by default. Removing a subscription clears its cache and preserves local records.

</details>

<details>
<summary><strong>Connect Outlook / Microsoft 365</strong></summary>

The project does not currently include a built-in Azure application identity. Use your own public-client Client ID with device-code login enabled, subject to your tenant's authorization policies.

1. Enter the Client ID under **设置 → 日历账户 → Microsoft 接入配置**.
2. Click **连接 Microsoft** and enter the device code on Microsoft's authorization page.
3. Select calendars after signing in. Repeat to connect another account.
4. Use **选择日历** under an existing account to add more calendars.

Requested permissions are `User.Read`, `Calendars.Read` and `offline_access`. The app no longer requests Microsoft task permissions. Disconnect existing Microsoft accounts before changing the Client ID.

</details>

<details>
<summary><strong>Connect Todoist and sync a project</strong></summary>

1. In the Todoist web app, open **Settings → Integrations → Developer** and copy your personal API token ([official instructions](https://www.todoist.com/help/todoist/integrations/find-your-api-token-Jpzx9IIlB)).
2. Open **设置 → 日程与任务** (Settings → Events and tasks) in this app. Enter the token in the Todoist connection section and connect.
3. Select a project from the project list (including Inbox) and enable Todoist task display. If you want new tasks from the calendar to go to that project, choose Todoist as the default destination; otherwise, save them locally.

The integration uses [Todoist API v1](https://developer.todoist.com/api/v1/) and does not depend on a Microsoft account. It syncs active tasks in one selected project. Dated tasks appear against their due dates, while undated tasks are labeled in the task area instead of creating false date markers.

Create, edit (title, notes and due date), and complete ordinary tasks. Reopen ordinary tasks whose completion is recorded by this app. Full Todoist history and remote deletion are not supported. Editing unrelated fields preserves existing precise due times and recurrence rules; set or change recurrence rules in Todoist itself. Completing a recurring task schedules its next occurrence according to Todoist rather than permanently completing it.

A personal API token can access your Todoist account. Treat it like a password. Electron safeStorage encrypts the token using the operating system's credential protection, not plaintext settings. The app refuses to save the token without secure encryption (including Linux's basic_text backend). Do not share the token or application data directory. Disconnecting removes local connection information without deleting remote tasks.

</details>

<details>
<summary><strong>Settings preview</strong></summary>

Appearance, calendar accounts, events and tasks, window behavior, and application information have separate pages.

<img src="docs/media/settings.png" alt="Dark appearance settings with theme, background, opacity, accent color and font size controls" width="760">

<img src="docs/media/accounts.png" alt="Light calendar account settings with ICS, Microsoft configuration and sync controls" width="760">

These rendered previews use sample data from an earlier version and do not yet show the new Todoist connection section.

</details>

## Sync, offline use and data

| Setting or state | Behavior |
| :--- | :--- |
| **Hide a calendar** | Keep updating it without displaying its events |
| **Pause source updates** | Keep cached data and stop fetching that source |
| **Disable automatic sync** | Read cached ranges; manual refresh updates sources that are not paused |
| **One source fails** | Other sources continue; keep its previous cache for the same time range |
| **Sync interval** | Choose 5, 10, 15, 30 or 60 minutes |

Calendar caches are stored per source and time range. Offline ranges that have never been fetched successfully may be empty. ICS freshness also depends on the provider. If a Todoist fetch fails, the last successfully synced tasks for the selected project remain visible with a failure status. Use manual refresh to retry after reconnecting. Remote creates and changes require a live connection; the app does not pretend that an offline write succeeded.

Local records, settings, calendar and Todoist caches, the encrypted Todoist token and Microsoft sign-in caches are stored in the application's user data directory. **Subscription URLs may contain access keys**; remove them before sharing settings files. Source error messages do not echo subscription URLs or tokens.

Upgrades migrate older ICS and appearance settings while retaining local records. Legacy whole-window opacity is converted to background opacity. The former Microsoft To Do integration is removed: a legacy To Do task destination falls back to local storage. No Microsoft To Do tasks are automatically imported, exported or deleted. Connected Outlook calendars and ICS subscriptions are unaffected.

## Development

Built with Electron, HTML / CSS / JavaScript, Microsoft Graph, Todoist API v1 and ical.js.

```sh
npm ci
npm start
```

<details>
<summary><strong>Tests and Windows packaging</strong></summary>

```sh
npm test
npm run test:electron
npm run dist -- --publish never
```

`test:electron` checks real Electron windows, preload IPC, persistence and Windows startup settings. Windows CI also builds installer and portable packages. Browser UI checks using mocked APIs do not replace real Microsoft-account authorization, Todoist-account connection and read/write checks, or desktop-composition and DPI checks on Windows hardware.

See [release.yml](.github/workflows/release.yml) and [validate.yml](.github/workflows/validate.yml).

</details>

---

[MIT License](LICENSE) · [TuSiV](https://github.com/TuSiV) · [Release history](https://github.com/TuSiV/TransparentCalendar/releases)
