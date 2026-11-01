# Tallyo

A [Parlor](https://cychien.github.io/parlor) app. Everything the UI does goes through actions, so your coding agent
can do it too: from the sidebar, over MCP, or over HTTP.

## Develop

```sh
pnpm dev
```

Open http://localhost:5173 and press **Agent** to chat with the coding agent on this computer
(Claude Code or Codex). Ask it to add a todo.

| Command | What it does |
| --- | --- |
| `pnpm dev` | App, API and agent host with hot reload |
| `pnpm typecheck` | Regenerate the route tree, then `tsc` |
| `pnpm test` | Vitest |
| `pnpm db:generate` | A SQL migration from `schema/` |
| `pnpm build` | Production build in `.parlor/` |
| `pnpm parlor add auth` | Sign-in, so each user sees only their own data |
| `pnpm parlor dev --target mac` | The same app as a macOS window |

## Layout

- `actions/`: every piece of business logic, as `defineAction`. The UI, agents, HTTP and MCP all call these.
- `schema/`: the Drizzle tables; `migrations/` is generated from them.
- `src/routes/`: pages. `src/agent/`: the agent sidebar, yours to change.
- `parlor.config.ts`: app name, id, ports, and Vite options under `vite`.

Learn more at https://cychien.github.io/parlor/getting-started/.
