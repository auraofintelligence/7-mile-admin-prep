# 7 Mile Workbench (Cloudflare)

Private working space for the 7 Mile founding committee. Same habits as Sandy Sports' My Clubhouse (menu, committee room of desks, list on the left and record on the right), shaped for two bodies: the founding group, the community body (ORIC) and the commercial company (Pty Ltd).

The public plan stays on GitHub Pages at the repo root. This folder is a separate Worker with its own D1 database.

## What it does

- **Committee room:** 11 desks. Each desk shows its holder, its tasks (from `plan.json`) and its records.
- **Two bodies:** formation steps for each body, with status and evidence.
- **Decisions, meetings, grants:** records filed against a desk and a body.
- **Cultural consent:** nothing leaves the committee unless the cultural authority (the claim holder, a director) approves it. He can take anything back at any time. Editing approved words sends a record back to committee-only. The island feed stays off until he switches it on.
- **People and invitations (Webmaster):** reserve an account, prepare a one-time 24-hour link, give it to the person by hand, disable access.
- **Export:** one file in the `seven-mile-workbench/v1` format. Every rebuild must import it; it is also what moves to the entity's own Cloudflare account at handover.
- **Audit history:** append-only, enforced by the database.

Never stored here: membership or director consents, IDs, bank details, share or member registers, passwords in readable form.

## Roles

Webmaster · Chair · Deputy Chair · Secretary · Treasurer · Cultural authority (one account only, never the Webmaster) · Committee member · Observer (read only). Export: Webmaster, Chair, Secretary.

## Set up on Cloudflare

1. D1 database `seven-mile-workbench`, with `migrations/0001_workbench.sql` applied. Put its id in `wrangler.jsonc`.
2. Workers & Pages → Create → Import a repository → this repo, root directory `workbench`.
3. Secrets on the Worker: `AUTH_PEPPER` and `BOOTSTRAP_KEY`, each 32+ random characters.
4. Open the site, create the Webmaster with the setup key, then delete `BOOTSTRAP_KEY`.

## Work on it

```
npm run check                     # sync plan, syntax, 11 end-to-end API tests
AUTH_PEPPER=... BOOTSTRAP_KEY=... node scripts/dev-server.mjs 8787   # local preview with SQLite
```

`npm run sync-plan` refreshes `worker/plan-data.mjs` from the public `plan.json` after the plan changes.

Public feed for other island sites: `GET /api/feed/public` (approved records only; title, kind, body, summary, date). Island feed: `GET /api/feed/island` (empty until switched on).
