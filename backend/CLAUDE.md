# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npm run dev` — start the server with hot reload (`tsx watch`)
- `npm run build` — compile TypeScript to `dist/`
- `npm run start` — run the compiled server from `dist/`
- `npm run typecheck` — type-check without emitting output

There is no test suite or linter configured yet.

Setup: copy `.env.example` to `.env.local` and set `ANTHROPIC_API_KEY` before running.

## Architecture

Express + TypeScript backend (ESM, `NodeNext` module resolution) that proxies streaming chat responses from the Claude API to clients over Server-Sent Events, rather than WebSockets.

Request flow: `src/index.ts` (Express app, CORS, JSON body parsing) → `src/routes/chat.ts` (`POST /api/chat`).

- **Env/config** (`src/config.ts`): all environment variables are parsed through a Zod schema at startup (`env`). This is the only place `process.env` should be read — import `env` from here elsewhere instead of touching `process.env` directly.
- **Request validation**: route handlers validate `req.body` with a Zod schema (see `chatRequestSchema` in `src/routes/chat.ts`) and return the flattened `ZodError` as JSON on failure, before any SSE headers are sent.
- **SSE protocol** (`src/lib/sse.ts`): `initSSE(res)` sets the `text/event-stream` headers and flushes them; `sendSSE(res, event, data)` writes one named SSE frame. All streaming routes should go through these helpers rather than writing to `res` directly, to keep the wire format consistent.
- **Claude streaming**: `src/routes/chat.ts` calls `anthropic.beta.messages.toolRunner(...)` (Beta Messages API, `stream: true`, `max_iterations: 5`) rather than the plain `messages.stream()`, since it needs to execute tool calls (see below) and feed results back automatically. With `stream: true`, `toolRunner` yields one `BetaMessageStream` per conversation turn, so the route uses a nested `for await` loop: forwarding each turn's `content_block_delta` (`text_delta`) → SSE event `delta`, and only sending `done` once the outer loop completes — i.e. after any tool round-trips are resolved and Claude's final answer has finished streaming, not on each turn's `message_stop`. `system`-role messages in the request are pulled out of `messages` and passed as the top-level `system` field, since the Messages API doesn't accept `system` as a message role. Client disconnects (`res.on("close")`, gated on `!res.writableEnded` so it doesn't fire on a normal completed response) abort the in-flight request via `AbortController`.
- **Tools** (`src/routes/chat.ts`): `weatherTool` (`get_weather`) is built with `betaZodTool` (Zod schema, from `@anthropic-ai/sdk/helpers/beta/zod`); `calculatorTool` (`calculator`) is built with the JSON-Schema `betaTool` helper (from `@anthropic-ai/sdk/helpers/beta/json-schema`). Both attach a `run` function that `toolRunner` invokes automatically — a tool defined this way only works when passed to `toolRunner`, not to plain `messages.stream()`/`messages.create()`, which have no way to call `run`.
- **Claude client** (`src/lib/anthropic.ts`): single shared client instance constructed from `env.ANTHROPIC_API_KEY`.

When adding another streaming endpoint, follow the same pattern: Zod-validate the body first, call `initSSE`, iterate the Claude stream, map its event types to your own SSE event names via `sendSSE`, and wire up abort-on-disconnect via `res.on("close")` guarded by `!res.writableEnded`. If the endpoint needs tools, use `toolRunner` (with runnable tools from the `betaZodTool`/`betaTool` helpers) rather than passing tools straight to `messages.stream()`.
