import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

interface ChatInputProps {
  onSubmit: (value: string) => void;
  isStreaming: boolean;
  onStop: () => void;
}

const MAX_HEIGHT_PX = 240;

export function ChatInput({ onSubmit, isStreaming, onStop }: ChatInputProps) {
  const [value, setValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, MAX_HEIGHT_PX)}px`;
  }, [value]);

  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed || isStreaming) return;
    onSubmit(trimmed);
    setValue("");
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <div className="flex w-full items-center gap-2 rounded-2xl border border-neutral-300 bg-white p-3 shadow-sm dark:border-neutral-700 dark:bg-neutral-900">
      <textarea
        ref={textareaRef}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={handleKeyDown}
        rows={1}
        placeholder="Message Claude..."
        className="max-h-60 flex-1 resize-none bg-transparent text-base leading-relaxed text-neutral-900 placeholder:text-neutral-400 focus:outline-none dark:text-neutral-100"
      />
      <button
        type="button"
        onClick={isStreaming ? onStop : submit}
        disabled={!isStreaming && value.trim() === ""}
        aria-label={isStreaming ? "Stop generating" : "Send message"}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-30 dark:bg-white dark:text-neutral-900"
      >
        {isStreaming ? (
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
            <rect x="6" y="6" width="12" height="12" rx="2" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 19V5M5 12l7-7 7 7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>
    </div>
  );
}
