import { Router } from "express";
import { z } from "zod";
import { anthropic } from "../lib/anthropic.js";
import { initSSE, sendSSE } from "../lib/sse.js";
import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';
import { betaTool } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import pgvector from 'pgvector/pg';
import { pool } from "../lib/db.js";
import { voyage, EMBEDDING_MODEL } from "../lib/voyage.js";

export const searchLogsTool = betaZodTool({
  name: 'search_logs',
  description: 'Search log history using a natural language query.',
  inputSchema: z.object({
    query: z.string().describe('What to search for, e.g. "errors in the last hour"'),
  }),
  run: async (input) => {
    const response = await voyage.embed({
      input: input.query,
      model: EMBEDDING_MODEL,
      inputType: "query",
    });
    const queryEmbedding = response.data?.[0]?.embedding;
    if (!queryEmbedding) {
      throw new Error("Voyage embed request returned no embedding");
    }

    const { rows } = await pool.query<{ content: string }>(
      "SELECT content FROM log_chunks ORDER BY embedding <=> $1 LIMIT 5",
      [pgvector.toSql(queryEmbedding)]
    );
    return rows.map((row) => row.content).join('\n---\n');
  },
});

const calculatorTool = betaTool({
  name: 'calculator',
  inputSchema: {
    type: 'object',
    properties: {
      operation: { type: 'string', enum: ['add', 'subtract', 'multiply', 'divide'] },
      a: { type: 'number' },
      b: { type: 'number' },
    },
    required: ['operation', 'a', 'b'],
  },
  description: 'Perform basic arithmetic operations',
  run: (input) => {
    const { operation, a, b } = input;
    switch (operation) {
      case 'add':
        return String(a + b);
      case 'subtract':
        return String(a - b);
      case 'multiply':
        return String(a * b);
      case 'divide':
        return String(a / b);
      default:
        throw new Error(`Unknown operation: ${operation}`);
    }
  },
});

const MAX_TOKENS = 1024;

const chatRequestSchema = z.object({
  model: z.string().default("claude-sonnet-4-6"),
  messages: z
    .array(
      z.object({
        role: z.enum(["system", "user", "assistant"]),
        content: z.string().min(1),
      })
    )
    .min(1),
});

const weatherTool = betaZodTool({
  name: 'get_weather',
  inputSchema: z.object({
    location: z.string().describe('The city and state, e.g. San Francisco, CA'),
    unit: z.enum(['celsius', 'fahrenheit']).default('fahrenheit'),
  }),
  description: 'Get the current weather in a given location',
  run: async (input: {
    location: unknown,
    unit: unknown
  }) => {
    return `The weather in ${input.location} is ${input.unit === 'celsius' ? '22°C' : '72°F'}`;
  },
});

export const chatRouter = Router();

chatRouter.post("/chat", async (req, res) => {
  const parsed = chatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const { model, messages } = parsed.data;
  // filter out by passed data
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");
  const conversation = messages
    .filter((m): m is typeof m & { role: "user" | "assistant" } => m.role !== "system")
    .map(({ role, content }) => ({ role, content }));

  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) controller.abort();
  });



  initSSE(res);

  try {
    const runner = anthropic.beta.messages.toolRunner(
      {
        model,
        max_tokens: MAX_TOKENS,
        system: system || undefined,
        messages: conversation,
        tools: [weatherTool, calculatorTool, searchLogsTool],
        max_iterations: 5,
        stream: true,
      },
      { signal: controller.signal }
    );

    for await (const messageStream of runner) {
      for await (const event of messageStream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          sendSSE(res, "delta", { text: event.delta.text });
        }
      }
    }
    sendSSE(res, "done", {});

  } catch (err) {
    if (!res.writableEnded) {
      const message = err instanceof Error ? err.message : "Unknown error";
      sendSSE(res, "error", { message });
    }
  } finally {
    res.end();
  }
});
