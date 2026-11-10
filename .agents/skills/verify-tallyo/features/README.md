# Tallyo feature map

One file per user-facing feature: what it is, how a user reaches it, how to drive it, and what
trips a driver up. Written against the dashboard at the repository's current commit. When a page
stops matching its file, fix the file in the same change, per the **maintain-verification-skill**
skill.

The dashboard is zh-TW. Every accessible name below is the string the UI renders, from
`src/i18n/zh-TW.ts`; match on it, not on a translation.

| Feature | Route | File |
| --- | --- | --- |
| Overview | `/sites/<siteId>` | [overview.md](overview.md) |
| Rankings | `/sites/<siteId>/rankings` | [rankings.md](rankings.md) |
| Saved reports | `/sites/<siteId>/reports` | [saved-reports.md](saved-reports.md) |
| Goals | `/sites/<siteId>/goals` | [goals.md](goals.md) |
| Site settings | `/sites/<siteId>/settings` | [site-settings.md](site-settings.md) |

Not mapped yet, and worth adding before anyone proves behavior there: sign-in and sign-up
(`/sign-in`), the org page and invitations (`/org`, `/invite/$token`), billing (`/billing`), the
install snippet page (`/link`), funnels (`/sites/<siteId>/funnels`), the agent sidebar, and the MCP
surface. Ingest (`workers/collect`, `workers/pipeline`) is a separate deployable and is not part of
the instance this skill launches.
