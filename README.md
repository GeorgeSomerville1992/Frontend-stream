# Streaming ChatGPT-style App

A small chat app that streams Claude's responses word-by-word, like ChatGPT's
UI — built as two separate projects:

- **`backend/`** — Express + TypeScript API that proxies streaming chat
  requests to the Anthropic Claude API over Server-Sent Events (SSE), and
  lets Claude call a couple of tools (a weather lookup, a calculator)
  mid-conversation. See [`backend/ARCHITECTURE.md`](backend/ARCHITECTURE.md)
  for a full breakdown of how the streaming, tool-calling, and cancellation
  logic works.
- **`streaming-app-frontend/`** — React 19 + TypeScript + Tailwind v4 app
  (Vite) that sends messages to the backend and renders the streamed reply
  as it arrives.

```mermaid
flowchart LR
    FE["streaming-app-frontend<br/>(React + Vite)"] -->|"POST /api/chat"| BE["backend<br/>(Express)"]
    BE -->|"streamed response"| Claude["Anthropic Claude API"]
    Claude -->|"words, as they're generated"| BE
    BE -->|"SSE stream"| FE
```

## Getting started

You'll need a Claude API key from the [Anthropic Console](https://console.anthropic.com/).

### 1. Backend

```bash
cd backend
cp .env.example .env.local   # then add your ANTHROPIC_API_KEY
npm install
npm run dev                  # runs on http://localhost:3000
```

### 2. Frontend

```bash
cd streaming-app-frontend
npm install
npm run dev                  # runs on http://localhost:5173
```

Open the frontend URL in your browser — it talks to the backend, which
talks to Claude.

## Project docs

- [`backend/CLAUDE.md`](backend/CLAUDE.md) — backend commands & architecture notes
- [`backend/ARCHITECTURE.md`](backend/ARCHITECTURE.md) — deep dive on the SSE streaming route, the `AbortController`, and what gets sent to the client
- [`streaming-app-frontend/CLAUDE.md`](streaming-app-frontend/CLAUDE.md) — frontend commands & architecture notes
