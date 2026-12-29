# Contributing

```sh
npm install
npx playwright install chromium firefox webkit   # once, for the browser tests
npm run dev
npm run typecheck && npm run lint && npm test && npm run e2e
```

`npm run e2e` builds the app and starts it on ports 3100 and 8100. `node scripts/measure.ts` measures the app started with `npm start`.

Rules that keep ATLAS honest:

1. **Trips change only through `COMMANDS`** in `src/domain/commands.ts`, or a validated patch. A new command becomes an agent tool automatically, so give it a strict schema and respect locks.
2. **`src/domain` stays pure**: no network, no DOM, no clock unless it is passed in.
3. **Money is integer minor units** with its currency. Unknown is unknown, never zero.
4. **Every offer and estimate carries a `source`** with `live`, `cached`, `estimated` or `demo`.
5. **Unknown hours, fees or rules are shown as unknown.** Do not infer them.
6. Interface text is written in English inside `t()`. `npm test` lists what `src/web/es.ts` is missing.
7. New logic comes with a test. A deliberate shortcut gets a comment: `shortcut: <limit>, <when to upgrade>`.

To add a city, edit `data/seed.ts` and run `npm run data`. To add a provider, see [docs/PROVIDER_MATRIX.md](docs/PROVIDER_MATRIX.md).
