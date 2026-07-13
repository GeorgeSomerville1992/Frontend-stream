import { useCallback, useRef, useState } from "react";

export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
}

function createMessage(role: ChatRole, content: string): ChatMessage {
  return { id: crypto.randomUUID(), role, content };
}

const API_URL = "http://localhost:3000/api/chat";

interface SSEFrame {
  event: string;
  data: unknown;
}

function parseFrame(frame: string): SSEFrame | null {
  const lines = frame.split("\n");
  const eventLine = lines.find((line) => line.startsWith("event:"));
  const dataLine = lines.find((line) => line.startsWith("data:"));
  if (!eventLine || !dataLine) return null;

  return {
    event: eventLine.slice("event:".length).trim(),
    data: JSON.parse(dataLine.slice("data:".length).trim()),
  };
}

export interface UseChatStreamResult {
  messages: ChatMessage[];
  isStreaming: boolean;
  error: string | null;
  sendMessage: (content: string) => void;
  stop: () => void;
}

export function useChatStream(): UseChatStreamResult {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const messagesRef = useRef<ChatMessage[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const updateMessages = useCallback((next: ChatMessage[]) => {
    messagesRef.current = next;
    setMessages(next);
  }, []);

  const appendToLastMessage = useCallback(
    (delta: string) => {
      const lastId = messagesRef.current[messagesRef.current.length - 1]?.id;
      updateMessages(
        messagesRef.current.map((message) =>
          message.id === lastId
            ? { ...message, content: message.content + delta }
            : message
        )
      );
    },
    [updateMessages]
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const sendMessage = useCallback(
    (content: string) => {
      const trimmed = content.trim();
      if (!trimmed || isStreaming) return;

      setError(null);
      const history: ChatMessage[] = [...messagesRef.current, createMessage("user", trimmed)];
      updateMessages([...history, createMessage("assistant", "")]);

      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);

      void (async () => {
        try {
          const response = await fetch(API_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages: history }),
            signal: controller.signal,
          });

          if (!response.ok || !response.body) {
            throw new Error(`Request failed with status ${response.status}`);
          }

          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const frames = buffer.split("\n\n");
            buffer = frames.pop() ?? "";

            for (const rawFrame of frames) {
              if (!rawFrame.trim()) continue;
              const frame = parseFrame(rawFrame);
              if (!frame) continue;

              if (frame.event === "delta") {
                appendToLastMessage((frame.data as { text: string }).text);
              } else if (frame.event === "error") {
                throw new Error((frame.data as { message: string }).message);
              }
            }
          }
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setError(err instanceof Error ? err.message : "Something went wrong");
        } finally {
          setIsStreaming(false);
          abortRef.current = null;
        }
      })();
    },
    [isStreaming, updateMessages, appendToLastMessage]
  );

  return { messages, isStreaming, error, sendMessage, stop };
}
