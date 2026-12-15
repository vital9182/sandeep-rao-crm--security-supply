# AGENTiX CRM — Handoff

## Current state

- The repository is `aiagentix2025-cmyk/KanbanCRM`.
- The app was launched locally and opened in the integrated browser at `http://localhost:5000`.
- The browser showed the AGENTiX Google sign-in page (`/auth`). The dashboard was not inspected because authentication is required.
- No application source files were changed for this task.

## Known blocker

The development server started, but its configured PostgreSQL/Supabase host could not be resolved (`ENOTFOUND`). Database-backed features may not work until valid database configuration/network access is available. Do not copy or disclose `.env` values.

## Resume instructions

1. Open the repository folder in VS Code.
2. Start the server from the repository root with `npm.cmd run dev` on Windows.
3. Open `http://localhost:5000` in the integrated browser.
4. Sign in with an authorized team account and check the dashboard/features the user wants reviewed.
5. If the server exits or dependencies are missing, check the project README and restore dependencies with `npm.cmd install`.

## Prompt for the next assistant

> Resume work on the AGENTiX CRM repository using this handoff. First inspect the current workspace and server state. The app previously opened to Google sign-in, and its configured database host failed DNS resolution. Do not expose `.env` contents. Ask me what I want reviewed or changed once the app is accessible; do not make unrelated code changes.
