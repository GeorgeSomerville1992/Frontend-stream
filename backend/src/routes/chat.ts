import { Router } from "express";
import { z } from "zod";
import { anthropic } from "../lib/anthropic.js";
import { initSSE, sendSSE } from "../lib/sse.js";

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
    const stream = anthropic.messages.stream(
      {
        model,
        max_tokens: MAX_TOKENS,
        system: system || undefined,
        messages: conversation,
      },
      { signal: controller.signal }
    );

    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        sendSSE(res, "delta", { text: event.delta.text });
      } else if (event.type === "message_stop") {
        sendSSE(res, "done", {});
      }
    }
  } catch (err) {
    if (!res.writableEnded) {
      const message = err instanceof Error ? err.message : "Unknown error";
      sendSSE(res, "error", { message });
    }
  } finally {
    res.end();
  }
});
