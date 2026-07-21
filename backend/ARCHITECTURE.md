# Backend Architecture (explained simply)

Think of this backend as a **middleman** between the chat app you see on
screen and Claude (Anthropic's AI). You never talk to Claude directly — you
talk to this backend, and it talks to Claude for you, then relays the answer
back to you **word by word, as it's being written**, instead of making you
wait for the whole answer.

That "word by word" delivery is called **streaming**, and the technique used
to send it is called **Server-Sent Events (SSE)** — basically a one-way pipe
from server to browser that stays open while the answer is typed out.

## 1. The big picture

```mermaid
flowchart LR
    Browser["🧑 You<br/>(the frontend)"] -->|"1. Ask a question"| Server["🖥️ Our backend"]
    Server -->|"2. Forward the question"| Claude["🤖 Claude API"]
    Claude -->|"3. Words, one at a time"| Server
    Server -->|"4. Same words, relayed live"| Browser
```

The backend doesn't come up with answers itself — it just checks your
question is well-formed, passes it on, and pipes the reply back as it
arrives.

## 2. What each file does

```mermaid
flowchart TD
    Index["index.ts<br/>Starts the server, sets the rules for who's allowed to connect"]
    Chat["routes/chat.ts<br/>The one door: 'POST /api/chat'<br/>(also defines the tools Claude can call)"]
    SSE["lib/sse.ts<br/>The megaphone — formats what gets sent back"]
    Anthro["lib/anthropic.ts<br/>The phone line to Claude"]
    Config["config.ts<br/>The secrets drawer (API key, port number...)"]

    Index --> Chat
    Chat --> SSE
    Chat --> Anthro
    Anthro --> Config
    Index --> Config
```

- **`config.ts`** — reads your `.env.local` file once when the server
  starts (things like your secret Claude API key). If something important
  is missing, the server refuses to start at all, rather than crashing
  halfway through answering someone.
- **`lib/anthropic.ts`** — sets up one connection to Claude that gets
  reused for every request, instead of reconnecting every time.
- **`lib/sse.ts`** — a couple of small helper functions that make sure
  every message we send back to the browser looks the same shape.
- **`routes/chat.ts`** — the actual worker that does the job, described
  next.

## 3. The route that starts the stream

`POST /api/chat` is the only door into this backend. Here's what happens,
step by step, when you send a message:

```mermaid
sequenceDiagram
    participant You as You (browser)
    participant Route as chat.ts

    You->>Route: "Here's my message"
    Route->>Route: Check the message makes sense
    alt Message is broken
        Route-->>You: "That wasn't valid" (error, stream never starts)
    else Message is fine
        Route->>Route: Open the live connection (SSE)
        Route->>Route: Ask Claude, and start listening for its reply
        loop While Claude is still typing
            Route-->>You: send the next word(s)
        end
        Route-->>You: "done"
        Route->>Route: close the connection
    end
```

Two things worth calling out:

- **We check the message *before* opening the live connection.** Once the
  stream starts, we can't easily say "actually, never mind, that request
  was bad" — so all the sanity-checking happens up front.
- Claude expects instructions (called a **system message**) to be sent
  separately from the actual conversation. So this route sorts your
  messages into two piles first: "instructions" and "the actual chat" —
  before it ever calls Claude.
- "Ask Claude, and start listening for its reply" can quietly involve
  Claude calling a tool first (see [section 5](#5-giving-claude-tools-it-can-call))
  — you just see it as a longer pause before words start arriving.

## 4. The `AbortController` — a "hang up the phone" button

Imagine you ask a question, then close the tab before Claude finishes
answering. Without doing anything special, the backend would just... keep
going. It would keep listening to Claude, keep paying for those words, for
an answer nobody will ever see.

The `AbortController` is what stops that from happening — it's a **hang-up
button** for the backend's phone call to Claude.

```mermaid
sequenceDiagram
    participant You as You (browser)
    participant Route as chat.ts
    participant Claude as Claude API

    Route->>Route: create a "hang up" button (AbortController)
    Route->>Claude: start the call, hand Claude the button too
    Note over You,Route: You close the tab early
    You--xRoute: connection drops
    Route->>Route: notices the connection closed
    alt The answer wasn't finished yet
        Route->>Claude: press the button — hang up!
    else The answer had already finished
        Route->>Route: do nothing, nothing to hang up
    end
```

Why the "else" branch matters: finishing an answer *normally* also looks a
bit like a "connection closed" event to the server. Without a check for
whether we were actually still mid-answer, the server would try to hang up
on a call that had already ended politely — harmless, but sloppy. So we
only press the hang-up button if the answer genuinely wasn't done yet.

## 5. Giving Claude tools it can call

Claude is a language model — great at conversation, but it can't actually
look up today's weather, and it's not reliable at exact arithmetic on big
numbers any more than you'd be without a calculator. So this backend gives
it a couple of small **tools**: things Claude can ask the backend to run on
its behalf, mid-answer, and then use the result to keep going.

Right now there are two, both defined in `routes/chat.ts` right next to the
route that uses them:

- **`get_weather`** — hands back the weather for a location (a stubbed
  answer for now, not a real weather service)
- **`calculator`** — does exact arithmetic (add, subtract, multiply, divide)

```mermaid
sequenceDiagram
    participant You as You (browser)
    participant Route as chat.ts
    participant Claude as Claude API

    You->>Route: "What's the weather in Boston?"
    Route->>Claude: forward the question, mention the tools it can use
    Claude-->>Route: "I need get_weather(Boston) first"
    Route->>Route: run get_weather locally
    Route->>Claude: "here's what get_weather returned"
    Claude-->>Route: the actual worded answer, streamed word by word
    Route-->>You: the words, live, as they arrive
```

That back-and-forth with a tool happens **entirely before any words reach
you** — from your side, it just looks like a longer pause before the
answer starts typing out. Claude can even chain a few of these in a row
(ask for a tool, get a result, ask for another tool); this backend caps
that at 5 round trips (`max_iterations`) so a confused model can't loop
forever.

One helper from Anthropic's SDK — `toolRunner` — handles that whole
exchange for us, instead of this backend having to manually notice "Claude
wants a tool," run it, and re-ask Claude itself. This backend just hands
`toolRunner` the tools and keeps forwarding the words it eventually streams
back.

## 6. Not everything Claude sends is sent to you

Claude doesn't just send back "here's the text." Behind the scenes it sends
lots of small technical signals — "I'm starting a message," "here's the
next block," "that block is done," "the whole message is done," "I want to
call a tool," and more.

This backend only forwards the **two that actually matter** to you:

| What Claude says                          | What you actually get     |
|--------------------------------------------|----------------------------|
| "Here's the next bit of text"              | a `delta` — the next chunk of words |
| "I'm completely finished" (after any tool round-trips are done) | a `done` signal            |
| Everything else, including the entire tool call/result handshake | nothing — quietly handled internally |

Why bother filtering it? Because the browser only ever needs to do one
thing: show words as they arrive, then know when to stop. Sending it all
the extra bookkeeping chatter would just be noise it has to ignore anyway.
If something goes wrong instead, there's a third signal — `error` — so the
browser can show a message like "something went wrong" instead of hanging
forever.

## 7. The "megaphone" format (`lib/sse.ts`)

Every message sent back to the browser is shaped the same way, like a
label on a walkie-talkie message: *which kind of message is this, and
what's in it.*

```mermaid
flowchart LR
    A["initSSE — open the line"] --> C[("Connection to your browser")]
    B["sendSSE — send one message"] --> C
```

- Opening the line sets a few headers telling the browser "this is a
  live stream, don't cache it, keep it open."
- Sending a message writes one small labeled chunk: which event it is
  (`delta`, `done`, or `error`) and the data that goes with it.

Keeping this in one shared place means if we ever add a second streaming
feature later, it automatically talks the same "language" as this one.

## 8. Two safety nets: env vars and request checking

- **Server secrets** (like the Claude API key) are only ever read in one
  place (`config.ts`), checked once when the server boots up. Miss one,
  and the server won't even start — much better than it crashing on the
  first real user.
- **Incoming messages** are checked against a strict shape before we do
  anything with them: at least one message, each one a proper role
  (`system`, `user`, or `assistant`), and not empty. Fail that check, and
  you get a normal error response — no stream, no wasted call to Claude.
