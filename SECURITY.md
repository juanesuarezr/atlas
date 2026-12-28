# Security

Please report vulnerabilities privately to the maintainers, not in a public issue. No public contact exists yet because the project is unpublished; add one here before publishing.

## Model

ATLAS runs on one computer for one person. It has no accounts and must not be exposed to a network as it is.

- Both servers listen on `127.0.0.1`. The API refuses other `Host` and `Origin` values, non-JSON bodies, bodies over 4 MB and more than 120 writes a minute.
- Keys live in `.env`, are read by the API process and are reported to the browser only as present or absent.
- Every request, imported file, saved trip, provider response and AI tool call is validated with a schema. Damaged saved data is copied aside, never deleted.
- The production page has a Content-Security-Policy with no inline scripts and a fixed list of hosts. External links are limited to http and https.
- Request logs hold provider, operation, duration, result and an id. They never hold trip content.

## AI agent

The agent edits a server-side draft through validated commands. It has no tool to book, pay, cancel, unlock, share or approve. A final check discards any draft that changed something locked or confirmed. Place names and notes are passed as data, and the browser asks you before applying a proposal. Prompt injection can still make a model give a bad suggestion, so read the proposal.

## Before hosting it for others

Add authentication, authorization per trip, server-side storage with encryption, per-user limits, TLS, private-by-default sharing with revocable links, and a review of each provider's terms.
