# AI architecture

The model chooses words and tools. ATLAS does the calculations, keeps the rules and shows the changes. Without a model, a built-in reader understands common requests in English and Spanish, so nothing in the planner depends on AI.

## One request

1. The page sends the message, the open trip, the saved versions and the last 10 messages.
2. The model works on a **draft**, only through 43 tools. They are the same commands the buttons use, each with a strict schema (`src/domain/commands.ts`).
3. Results go back with money written out, and text from outside marked as data.
4. A final check compares locked and confirmed items before and after. Any difference discards the proposal.
5. The page lists the changes, calculated from the two trips and not written by the model. Nothing is applied until you press Apply.

Limits per request: 12 steps, 3 minutes, one map movement. Stopping the answer cancels the call.

**It has no tool to** book, pay, cancel, unlock, share, delete a trip or approve. A test fails if one appears.

## Who pays, and where the key lives

| Way | Where it runs | Tested |
| --- | --- | --- |
| Your Claude or ChatGPT plan, through Claude Code or Codex | Your own computer | Real, 27 December 2026 |
| Your key in `.env` | Your own computer | Real with Gemini. Claude and OpenAI keys not tested |
| Your key on the public site | **Your browser tab**. It goes only to Google or Anthropic, is never saved, and disappears when the tab closes | Simulated answers, plus real refusals of invented keys from both companies. **Not with a working key** |
| Any OpenAI-style server | Your own computer | Real with a small local model |
| Paid by ATLAS for everyone | Does not exist | |

OpenAI keys do not work in the tab: on 29 December 2026 its answers did not allow web pages to read them. ATLAS explains it instead of failing.

A key in a page is as safe as the page. The security policy blocks scripts from elsewhere and lists the only hosts the page may contact. A browser extension could still read it, so use a key with a spending limit.

## A shared AI: design, not built

The Worker passes no model on purpose. An exposed endpoint with the owner's key is an open wallet. To turn it on:

| Need | How |
| --- | --- |
| Global daily budget | One Durable Object holds the money spent today. It reserves the worst case before a call and corrects after |
| Per visitor | The existing limit per address, plus 5 requests a day and one at a time |
| Tokens | A maximum output per step, 12 steps, trip and history cut to a fixed size |
| Abuse | Cloudflare Turnstile on the first request, origin check already in place |
| Provider ceiling | A hard monthly limit in the provider's own account, for when all else fails |
| Watching | Counters of requests, tokens, cost and refusals. Never the text |
| When it runs out | The built-in reader answers and says why. This part already exists |

**Cost, estimated and not measured.** Tools and rules take about 5,500 tokens and travel at every step. A new itinerary of 6 steps reads about 50,000 tokens and writes 1,500. At list prices of 10 December 2026, without cache:

| Model | Per itinerary | 100 a day, a month |
| --- | --- | --- |
| Claude Haiku 5.5 ($0.10 and $0.50 per million) | $0.006 | $17 |
| Claude Opus 5.6 ($4 and $20 per million) | $0.23 | $690 |

Measure 50 real requests before choosing: a small model may need more steps, and earlier tests showed small models describing changes badly.

**Decision needed from the owner:** a monthly amount, a provider and permission. A free Gemini tier is not an answer: its [terms](https://aistudio.google.com/docs/terms) limit serving visitors in Europe.

## Attacks considered

| Attack | Defence | Test |
| --- | --- | --- |
| Orders hidden in a place name, a note or an imported file | Passed as tool data, never as instructions. Even if obeyed, the result is only a proposal | `agent-api.test.ts`, scenario J |
| Changing something locked | Refused by the command, then again by the final check | `agent-api.test.ts` |
| Invented prices | Figures come from tools, and the list of changes is ATLAS's | `agent-api.test.ts` |
| Reading files or the web through Claude Code or Codex | Only the trip tools are offered | Tried by hand with both |

A model can still be talked into a bad suggestion. Read the proposal.
