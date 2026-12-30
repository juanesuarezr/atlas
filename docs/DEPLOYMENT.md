# Deployment

Public address: https://findatlas.world, on Cloudflare Workers. Cloudflare serves the files. Only `/api/` runs code. There is no database, and trips stay in each browser.

**Published on 29 December 2026**, version `2c3a535d-fc41-4cca-92ce-648287429d57`, with the owner's approval.

## Before publishing

1. `npm run typecheck && npm run lint && npm test && npm run e2e`, all green.
2. `npm audit --omit=dev`, and no key in the files.
3. `npm run build && npx wrangler deploy --dry-run`: the size must stay under Cloudflare's limit. On 29 December 2026 it was 1,017 KB compressed.
4. Try the same program Cloudflare will run (next section).
5. Write down the version that is live now: `npx wrangler deployments list`.

## Staging on your computer

The API answers only to its own address, so a preview address would be refused. This runs the real Worker and files on your computer:

```sh
npm run build
npx wrangler dev --port 8911 --ip 127.0.0.1 --local-upstream 127.0.0.1:8911 --upstream-protocol http --var ATLAS_PUBLIC_URL:http://127.0.0.1:8911
```

Without `--local-upstream` it presents itself as findatlas.world and the API refuses every request. Open http://127.0.0.1:8911, build a trip, look at the weather and a timetable, and open a shared link.

For a staging site on the internet, add an environment with another name, its own address in `ATLAS_PUBLIC_URL` and `routes`, and run `npx wrangler deploy --env staging`. It is not configured, because it needs a subdomain from the owner.

## Publish

```sh
npm run deploy
```

For the first minute or two some visitors can get a mix of the old and the new version. Wait before judging a failure: on 29 December 2026 the page did not start and one address answered 404 right after publishing, and both worked shortly after.

Then check, on the real site: the page opens, `/api/status` answers, a trip builds, `/sitemap.xml` and one page of `/rutas/` open, and the response headers still carry the security policy.

## Go back

```sh
npx wrangler rollback <version id>
```

It covers code and files together. Not rehearsed yet. Previous versions: `402f1b94-3455-4f8a-8a40-89b80bfd5952`, earlier on 29 December 2026, and `9527b5e6-52a4-466f-ab68-75c44f875d22`, of 28 December 2026.

**What a version older than 29 December does with newer trips:** it does not know cities outside the 126, so it sets those trips aside as damaged. A copy stays in that browser, but ATLAS does not bring it back by itself. Other trips open normally. So go back early, or fix forward once visitors have planned such trips.

## Settings

| Where | Name | Value |
| --- | --- | --- |
| `wrangler.jsonc` | `ATLAS_PUBLIC_URL` | The exact address. Without it the API answers nothing |
| `wrangler.jsonc` | `ATLAS_CONTACT` | A page or address for the open services |
| Secret, none today | Provider keys | `npx wrangler secret put NAME`. Never in a file |

`ATLAS_REAL_PRICES` stays unset until Kiwi.com and trivago give permission in writing.

## Pending in the Cloudflare account

- `www.findatlas.world` was not set up.

## Cost

Today: the domain. The free plan of Workers covers [100,000 requests a day](https://developers.cloudflare.com/workers/platform/limits/) with 10 ms of processor each, and files are free. The paid plan starts at $5 a month. A shared AI would be the first real cost: see [AI](AI_ARCHITECTURE.md).
