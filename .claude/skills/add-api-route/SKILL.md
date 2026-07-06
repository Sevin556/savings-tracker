---
name: add-api-route
description: Add or modify a Next.js API route handler in this repo (src/app/api/**). Use when creating an endpoint, wiring a mutation/query, or adding auth to a route. Encodes the multi-tenant userId + auth + zod conventions so you don't have to re-derive them.
---

# Add an API route (multi-tenant pattern)

All API routes in this app are **per-user**. Follow this pattern; copy an existing
route as a template (`src/app/api/trades/route.ts`, `.../splits/route.ts`).

## Steps

1. Create `src/app/api/<path>/route.ts` and set the runtime:
   ```ts
   export const runtime = "nodejs";
   ```
2. **Resolve the user first, 401 if absent:**
   ```ts
   import { getUserId } from "@/lib/session";
   const userId = await getUserId();
   if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
   ```
   (Do NOT use `requireUser()` here — that's for server *pages*, and it redirects.)
3. **Validate input with zod** (see existing routes for the `schema.safeParse` shape);
   return 400 on failure.
4. **Call `repo.ts` / lib functions passing `userId` first.** Every per-user
   function takes `userId` as its first argument (`ensureSecurity(userId, …)`,
   `insertTrade(userId, …)`, `getPortfolioSummary(userId)`, etc.). Never query
   without scoping to the user.
5. Return `NextResponse.json(...)`.

## Special cases

- **Cron / machine access:** if the endpoint runs unattended, accept a bearer
  secret instead of a session — see `src/app/api/prices/refresh/route.ts`
  (`Authorization: Bearer $CRON_SECRET` → `refreshAllUsers()`).
- **Export-style read with a per-user token:** use `getExportUserId(req)` instead
  of `getUserId()` (see `src/app/api/export/route.ts`). Managing tokens
  (`export-token/route.ts`) still requires a session (`getUserId`).
- **Dynamic params** are async: `{ params }: { params: Promise<{ id: string }> }`,
  then `const { id } = await params;`.

## Verify

```bash
npx tsc --noEmit && npm run test
```
Then, if you want to exercise it locally, hit it on `http://localhost:3100`
(`npm run dev`). In local dev with Keycloak unset, `getUserId()` returns
`local-dev`, so no login is needed.
