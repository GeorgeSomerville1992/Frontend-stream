import { ChatInput } from './components/ChatInput'
import { useChatStream } from './hooks/useChatStream'

function App() {
  const { messages, isStreaming, error, sendMessage, stop } = useChatStream()

  return (
    <div className="mx-auto flex h-svh w-full max-w-3xl flex-col px-4">
      <main className="flex-1 overflow-y-auto py-8">
        {messages.length === 0 ? (
          <p className="mt-20 text-center text-neutral-400">
            Start a conversation below.
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            {messages.map((message) => (
              <div
                key={message.id}
                className={
                  message.role === 'user'
                    ? 'self-end rounded-2xl bg-neutral-900 px-4 py-2 text-white dark:bg-white dark:text-neutral-900'
                    : 'self-start whitespace-pre-wrap text-neutral-900 dark:text-neutral-100'
                }
              >
                {message.content}
              </div>
            ))}
          </div>
        )}
        {error && <p className="mt-4 text-sm text-red-500">{error}</p>}
      </main>
      <div className="sticky bottom-0 bg-white py-4 dark:bg-neutral-950">
        <ChatInput onSubmit={sendMessage} isStreaming={isStreaming} onStop={stop} />
      </div>
    </div>
  )
}

export default App
