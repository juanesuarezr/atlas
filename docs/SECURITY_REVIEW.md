# Security review

29 December 2026, by the developer. **Not an external audit or a penetration test.** The rules in force are in [SECURITY.md](../SECURITY.md).

## What could be lost

1. A visitor's trips and booking files, which live only in their browser.
2. The owner's keys and AI budget.
3. Trust: a false price, or a page used to deceive.

There are no accounts, passwords, payments or database.

## Threats

| Threat | Defence | Checked by | Remaining risk |
| --- | --- | --- | --- |
| Code injected in the page (XSS) | React escapes text. One place inserts HTML, with fixed credits written in the code. The security policy allows only ATLAS's scripts | Header read on the real site | Inline styles are allowed, because the map needs them |
| A page of someone else calling the API | Exact address and origin | Real site: 403 from another origin | A program outside a browser can imitate the origin. The limit per visitor applies |
| Using the server to reach other machines (SSRF) | The visitor sends coordinates, names and dates, never an address. Hosts are fixed in code | Schemas and code review | |
| Emptying the AI budget | No shared AI. `/api/agent` answers 503 | Real site | None until it is turned on. Then see [AI](AI_ARCHITECTURE.md) |
| Flooding the open services in ATLAS's name | 120 requests a minute per visitor, cache, one request for equal questions | Tests with forged addresses | Many addresses at once could still exhaust a free quota |
| Orders hidden in data for the AI | Data and instructions apart, no dangerous tool, final check, human approval | Scenario J, `agent-api.test.ts` | A bad suggestion |
| A visitor's own AI key stolen | Kept in memory of the tab, sent only to its company, never to ATLAS or to storage | `public.spec.ts` watches every request | Browser extensions, and a malicious library shipped in a new version |
| Malicious imported file or shared link | Schema, size limits, only http and https links, personal data removed on both ends | Scenario J, `public.spec.ts` | |
| Damaged saved data | Set aside, never deleted | `resilience.spec.ts` | |
| Someone else using the same computer | None: the browser profile is the lock | | Told in the privacy page. Remove trips on shared computers |
| Secrets in Git or in the page | `.env` ignored, search before each release | Search on 29 December 2026: none | |
| A vulnerable dependency | Lock file, `npm audit`: 0 known, development tools included | 29 December 2026 | Says nothing about unknown ones |
| Logs with personal data | Provider, operation, time and result only | Code review | Cloudflare sees addresses, as any host |

## Findings

| # | Severity | Finding | State |
| --- | --- | --- | --- |
| S1 | Medium | `http://findatlas.world` answers without redirecting to `https://`. The first visit could be altered on a hostile network | Fixed on 29 December 2026: Always Use HTTPS is on, and `http://` answers 301 |
| S2 | Low | The policy names `generativelanguage.googleapis.com` and `api.anthropic.com` so visitors can use their own AI. That is two more places a compromised page could send data to | Accepted. The owner confirmed on 29 December 2026 that visitors may use their own key |
| S3 | Low | A shared link holds the plan and cannot be revoked | By design, said before sharing |
| S4 | Low | One library tried to build code from text, which the policy blocked and Firefox reported | Fixed: that mode is off |

## Not reviewed

The Cloudflare account itself (who has access, two-step sign-in), the domain at Hostinger, and the code inside the dependencies.
