# nest-Amin

A pnpm workspace containing the Vue web client and NestJS API service.

## Structure

```text
.
├── apps
│   ├── server  # NestJS API
│   └── web     # Vue 3 + Vite client
├── packages     # Shared workspace packages
├── package.json
└── pnpm-workspace.yaml
```

## Commands

Install all workspace dependencies from the repository root:

```sh
pnpm install
```

Before starting the API, copy `apps/server/.env.example` to `apps/server/.env`, configure MySQL, and fill in both `JWT_SECRET` and `SESSION_SECRET`. Generate each secret separately using:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Missing or empty secrets stop startup immediately. Development without Redis uses a five-minute TTL memory store capped at 10,000 sessions.

Run both applications in parallel:

```sh
pnpm dev
```

Run an individual application:

```sh
pnpm dev:web
pnpm dev:server
```

Build, test, lint, type-check, and format the workspace:

```sh
pnpm build
pnpm test
pnpm lint
pnpm type-check
pnpm format
```

Run a command in one workspace package:

```sh
pnpm --filter @nest-admin/web build
pnpm --filter @nest-admin/server test
```

## Admin navigation

- `/login` stays outside the admin layout. Signed-in users can open `/home` and reach `/profile` or sign out from the account menu.
- `/system/users` is visible only to administrators and looks up one account at a time via `GET /user/:username`. It does not list, create, or edit users. The username `code` cannot be looked up because `/user/code` is the existing captcha endpoint.
- Add pages as children of the admin layout in [the router](apps/web/src/router/index.ts). Set `meta.title` for the page title and breadcrumb, add `meta.menu` for a sidebar entry, and set `meta.roles` on a page or group to restrict access. API authorization remains on the server.
- In production, serve `index.html` for non-API frontend routes that are not files so direct visits and refreshes work. Keep `/api/*` routed to NestJS, not to the SPA fallback.

## API and production setup

The API currently exposes public registration (`POST /user`), captcha (`GET /user/code`), login (`POST /auth/login`), and authenticated profile (`GET /auth/profile`). `GET /user/:username` allows the account owner or a currently active administrator. List, update and delete user routes are removed until their behavior and permissions are implemented.

Set `NODE_ENV=production`, use two secrets of at least 32 characters each, and configure `REDIS_URL` pointing to Redis 6.2 or newer. Replicas must share the same Redis endpoint and signing secrets. Production requires HTTPS behind one trusted reverse proxy; the proxy must strip incoming forwarding headers and set its own. Route `/api/*` to the API while stripping `/api`.

Build the server before running `pnpm --filter @nest-admin/server start:prod`; its entry is `apps/server/dist/main.js`. Run `pnpm --filter @nest-admin/server test:build` after building to verify the entry, CommonJS dependency compatibility and startup validation without MySQL. Provision the MySQL schema before production startup, where automatic schema synchronization is disabled.
