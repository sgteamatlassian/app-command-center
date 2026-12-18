# App Command Center (Confluence Cloud, Forge)

Tracks purchased Marketplace apps, licence expiry (Australia/Sydney rollover), 12-month forecasted spend,
update/scope/migration status, CSV imports and admin-curated visibility.

- App ID: `ari:cloud:ecosystem::app/09f86fd5-4dba-4f80-8335-ad1e88b2366b`
- Developer space: SG Atlassian Team Confluence Dev (`50a8cf61-c62e-47e9-b394-3ce9c5f2c069`)
- Installed: `sg-ils-sandbox2.atlassian.net` (development environment)
- Page: https://sg-ils-sandbox2.atlassian.net/wiki/apps/09f86fd5-4dba-4f80-8335-ad1e88b2366b/2c81913c-a969-42df-9d65-67c0f96d1a33/app-command-center

## Layout

| Path | Purpose |
| --- | --- |
| `manifest.yml` | Global page, snapshot macro, daily scheduled trigger, resolver |
| `src/shared/types.ts` | Data model and KVS keys |
| `src/shared/forecast.ts` | Pure forecast, KPI and Sydney rollover helpers (shared with the UI) |
| `src/backend/index.ts` | Resolvers + `dailyRenewalCheck` trigger |
| `src/backend/csvImport.ts` | CSV parser, validator, non-destructive upsert, safe export |
| `src/backend/auth.ts` | Server-side Confluence admin check (`asUser`) |
| `src/backend/storage.ts` | Typed Forge KVS repository |
| `src/backend/sampleData.ts` | 38-app demo dataset |
| `static/frontend/` | React + TypeScript + Recharts Custom UI (Vite → `build/`) |
| `tests/` | Vitest unit tests |

`node_modules` folders are symlinks to `node_modules.nosync` so iCloud Drive does not sync them.

## Setup

```bash
npm install
npm --prefix static/frontend install
npm run verify          # backend + frontend typecheck, unit tests
```

## Deploy

```bash
npm run deploy          # builds the frontend, then forge deploy (development)
forge install --upgrade --site sg-ils-sandbox2.atlassian.net --product confluence
```

The upgrade step is only needed when scopes or permissions change. For production use
`forge deploy -e production` and `forge install -e production ...`.

First-time setup on a new machine/app: `forge register`, `forge deploy`, `forge install`.

## Confluence and Jira command centers

The page has two command centers, picked with the **Confluence | Jira** switch at the top of the sidebar (the snapshot macro has the same switch). Each has its own inventory, imports and import history, visibility, forecast settings, table columns and sample data; the app reopens on the one used last. Confluence data uses the original storage keys (`app:`, `settings:forecast`, `import:history`); Jira uses `jira:app:`, `jira:settings:forecast` and `jira:import:history`. The access list and the daily renewal check cover both. Both live in the Confluence global page, because Forge storage is per product installation.

## Access control

- Confluence administrators (the `administer` application permission, or membership of an admin group) always have full access.
- Everyone else sees nothing until an admin grants access under **Import & Settings → Access**, to individual users or to Confluence groups (matched by group ID, so renames are safe).
- Granted users can view the dashboard, the snapshot macro and export the report. Import, visibility, settings and access changes stay admin-only.
- Checked server-side in every resolver (`src/backend/auth.ts`, rules in `src/backend/access.ts`). The page entry still appears in the Apps menu for everyone; people without access get a "no access" message.
- Stored in KVS under `settings:access`; **Reset all data** does not clear it.
- Each user sees Atlassian's "Allow access" consent once. The consent pop-up does not complete inside embedded browsers that block pop-ups; use a normal browser.

Scopes: `storage:app`, `read:confluence-user` (admin check), `read:confluence-groups` (group membership and group picker),
`read:content-details:confluence` (people search, `GET /wiki/rest/api/search/user`). Changing scopes creates a new major
version: deploy with `forge deploy --approve MAJOR_VERSION_RULE`, then `forge install --upgrade`.

## Table columns

Admins choose the inventory table's columns under **Import & Settings → Table Columns**: tick or untick columns and reorder them with the arrows. The choice applies to everyone. "App Name & Vendor" is always the first column. Extra columns available: Category, Platform, Billing Cycle, Billable Seats, Notes. **Reset all data** keeps the column layout.

## Assumptions

- Licences roll over at 00:00 Australia/Sydney on the listed date; countdown = days until that instant, rounded up.
- Monthly costs are annualised ×12. Marketplace annual-equivalent (10× monthly) is shown as a hint only.
- Paid apps without a renewal date are budgeted in the current month.
- CSV rows with an invalid date keep the stored date (warning). Without a tier-jump column, seat-based apps get an estimate of 40% of annual cost.
- Visibility, owner, cost center and notes set in the app are never overwritten by re-imports.
