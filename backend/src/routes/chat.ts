import { Router } from "express";
import { z } from "zod";
import { openai } from "../lib/openai.js";
import { initSSE, sendSSE } from "../lib/sse.js";

const chatRequestSchema = z.object({
  model: z.string().default("gpt-5.5"),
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

  const controller = new AbortController();
  req.on("close", () => controller.abort());

  initSSE(res);

  try {
    const stream = await openai.responses.create(
      {
        model,
        input: messages,
        stream: true,
      },
      { signal: controller.signal }
    );

    for await (const event of stream) {
      if (event.type === "response.output_text.delta") {
        sendSSE(res, "delta", { text: event.delta });
      } else if (event.type === "response.completed") {
        sendSSE(res, "done", {});
      } else if (event.type === "error") {
        sendSSE(res, "error", { message: event.message });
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
