# Security

There is no private address for reports yet. Open an [issue](https://github.com/juanesuarezr/atlas/issues) that says only that you found a vulnerability, without details, and you will be told where to send them.

## Model

By default ATLAS runs on one computer for one person and has no accounts. Set `ATLAS_PUBLIC_URL` before other people can reach it (see below).

- Both servers listen on `127.0.0.1`. The API refuses other `Host` and `Origin` values, non-JSON bodies, bodies over 4 MB and more than 120 writes a minute.
- Keys live in `.env`, are read by the API process and are reported to the browser only as present or absent.
- Every request, imported file, saved trip, provider response and AI tool call is validated with a schema. Damaged saved data is copied aside, never deleted.
- The production page has a Content-Security-Policy with no inline scripts and a fixed list of hosts. External links are limited to http and https.
- Request logs hold provider, operation, duration, result and an id. They never hold trip content.

## AI agent

The agent edits a server-side draft through validated commands. It has no tool to book, pay, cancel, unlock, share or approve. A final check discards any draft that changed something locked or confirmed. Place names and notes are passed as data, and the browser asks you before applying a proposal. Prompt injection can still make a model give a bad suggestion, so read the proposal.

## A copy for other people

`ATLAS_PUBLIC_URL` turns on the public mode:

- The API answers only to that address and origin.
- Choosing an AI, the MCP endpoint, the list of connections and the request log do not exist there.
- Each visitor gets 120 API requests a minute. The visitor is the last address in `X-Forwarded-For`, so the server must sit behind a proxy that adds it. It already listens only on `127.0.0.1`.
- The AI is off until `ATLAS_AI_DAILY` gives the whole site a number of questions a day. Each visitor gets at most 20 of them. The owner's own Claude or ChatGPT plan is never used.
- Prices from Kiwi.com and trivago need `ATLAS_REAL_PRICES=permitted`, because their terms cover personal use only.
- `/privacy.html` holds the privacy notice and terms. Review it when a provider or the host changes.

Trips stay in each visitor's browser, so the server has nothing to leak. A shared trip travels inside its link, after the `#`, which browsers do not send to servers. Names, notes, expenses, access needs and outside links are removed when it is made and again when it is opened. The link cannot be revoked.

Still to do before opening it: TLS and security headers at the host (`vite.config.ts` has the policy), a spending limit with the AI provider, and a shared store for the limits if it runs on more than one server. The counters live in memory and restart with the process.
