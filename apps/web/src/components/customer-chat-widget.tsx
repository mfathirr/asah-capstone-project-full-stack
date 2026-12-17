import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  ChevronDown,
  Fish,
  MessageCircle,
  RotateCcw,
  SendHorizontal,
  X,
} from 'lucide-react';
import { useCustomerChat } from '@/hooks/use-customer-chat';
import {
  CHAT_MAX_MESSAGE_LENGTH,
  CHAT_SUGGESTIONS,
  formatChatTime,
  isSafeWhatsappUrl,
  type ChatEntry,
} from '@/lib/customer-chat';
import { cn } from '@/lib/utils';

const BOT_NAME = 'Asisten Usaha Gurame';
const WELCOME_MESSAGE =
  'Halo! Aku asisten Usaha Gurame. Mau tanya harga, stok, atau cara pesan gurame? Ketik saja di bawah ya.';

function BotAvatar({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground',
        className,
      )}
    >
      <Fish className="size-4" />
    </span>
  );
}

function BotBubble({
  children,
  time,
  tone = 'default',
}: {
  children: ReactNode;
  time?: string;
  tone?: 'default' | 'error';
}) {
  return (
    <div className="flex items-end gap-2">
      <BotAvatar />
      <div className="grid max-w-[82%] justify-items-start gap-1">
        <div
          className={cn(
            'rounded-2xl rounded-bl-md px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-line',
            tone === 'error'
              ? 'border border-destructive/30 bg-destructive/10 text-foreground'
              : 'bg-muted text-foreground',
          )}
        >
          {children}
        </div>
        {time && (
          <span className="px-1 text-[11px] text-muted-foreground">{time}</span>
        )}
      </div>
    </div>
  );
}

function ChatMessage({
  entry,
  onRetry,
  retryDisabled,
}: {
  entry: ChatEntry;
  onRetry: (entry: Extract<ChatEntry, { role: 'error' }>) => void;
  retryDisabled: boolean;
}) {
  const time = formatChatTime(entry.at);

  if (entry.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="grid max-w-[82%] justify-items-end gap-1">
          <p className="rounded-2xl rounded-br-md bg-primary px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-line text-primary-foreground">
            <span className="sr-only">Kamu: </span>
            {entry.text}
          </p>
          {time && (
            <span className="px-1 text-[11px] text-muted-foreground">
              {time}
            </span>
          )}
        </div>
      </div>
    );
  }

  if (entry.role === 'error') {
    return (
      <BotBubble time={time} tone="error">
        <span className="sr-only">Gagal: </span>
        {entry.text}
        <button
          type="button"
          onClick={() => onRetry(entry)}
          disabled={retryDisabled}
          className="mt-2 flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          Kirim ulang
        </button>
      </BotBubble>
    );
  }

  return (
    <BotBubble time={time}>
      <span className="sr-only">{BOT_NAME}: </span>
      {entry.text}
      {isSafeWhatsappUrl(entry.whatsappUrl) && (
        <a
          href={entry.whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 flex min-h-9 w-fit items-center gap-1.5 rounded-full bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <MessageCircle className="size-3.5" aria-hidden="true" />
          Lanjut ke WhatsApp
        </a>
      )}
    </BotBubble>
  );
}

function TypingIndicator() {
  return (
    <div className="flex items-end gap-2">
      <BotAvatar />
      <div className="flex items-center gap-1 rounded-2xl rounded-bl-md bg-muted px-3.5 py-3">
        <span className="sr-only">Asisten sedang mengetik…</span>
        {[0, 150, 300].map((delay) => (
          <span
            key={delay}
            aria-hidden="true"
            className="size-1.5 animate-bounce rounded-full bg-muted-foreground motion-reduce:animate-none"
            style={{ animationDelay: `${delay}ms` }}
          />
        ))}
      </div>
    </div>
  );
}

export function CustomerChatWidget() {
  const { entries, pending, send, retry, reset } = useCustomerChat();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const panelId = useId();
  const titleId = useId();
  const inputId = useId();
  const launcherRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    const log = logRef.current;
    if (open && log) log.scrollTop = log.scrollHeight;
  }, [open, entries.length, pending]);

  function close() {
    setOpen(false);
    launcherRef.current?.focus();
  }

  function submit(text: string) {
    if (pending || !text.trim()) return;
    setDraft('');
    void send(text);
    inputRef.current?.focus();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit(draft);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      submit(draft);
    }
  }

  function handlePanelKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
    }
  }

  const hasUserMessages = entries.some((entry) => entry.role === 'user');

  return (
    <>
      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
          onKeyDown={handlePanelKeyDown}
          className="fixed inset-x-3 bottom-[5.5rem] z-50 flex h-[min(560px,calc(100dvh-7rem))] flex-col overflow-hidden rounded-[var(--radius-card)] border border-border bg-card text-card-foreground shadow-2xl sm:inset-x-auto sm:right-6 sm:bottom-24 sm:w-[380px]"
        >
          <header className="flex items-center gap-3 bg-primary px-4 py-3 text-primary-foreground">
            <span
              aria-hidden="true"
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-foreground/15"
            >
              <Fish className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2
                id={titleId}
                className="truncate text-[15px] leading-tight font-semibold"
              >
                {BOT_NAME}
              </h2>
              <p className="truncate text-xs opacity-80">
                Tanya stok, harga, dan cara pesan
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                reset();
                inputRef.current?.focus();
              }}
              aria-label="Mulai percakapan baru"
              title="Mulai percakapan baru"
              className="flex size-9 cursor-pointer items-center justify-center rounded-full transition-colors outline-none hover:bg-primary-foreground/10 focus-visible:ring-[3px] focus-visible:ring-primary-foreground/40"
            >
              <RotateCcw className="size-[18px]" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={close}
              aria-label="Tutup panel chat"
              title="Tutup"
              className="flex size-9 cursor-pointer items-center justify-center rounded-full transition-colors outline-none hover:bg-primary-foreground/10 focus-visible:ring-[3px] focus-visible:ring-primary-foreground/40"
            >
              <X className="size-[18px]" aria-hidden="true" />
            </button>
          </header>

          <div
            ref={logRef}
            role="log"
            aria-live="polite"
            aria-label="Percakapan dengan asisten"
            className="flex-1 space-y-3 overflow-y-auto overscroll-contain bg-background px-4 py-4"
          >
            <BotBubble>{WELCOME_MESSAGE}</BotBubble>
            {!hasUserMessages && (
              <div className="flex flex-wrap gap-2 pl-9">
                {CHAT_SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => submit(suggestion)}
                    disabled={pending}
                    className="min-h-9 cursor-pointer rounded-full border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
            {entries.map((entry) => (
              <ChatMessage
                key={entry.id}
                entry={entry}
                onRetry={retry}
                retryDisabled={pending}
              />
            ))}
            {pending && <TypingIndicator />}
          </div>

          <form
            onSubmit={handleSubmit}
            className="border-t border-border bg-card px-3 pt-3 pb-2"
          >
            <div className="flex items-end gap-2">
              <label htmlFor={inputId} className="sr-only">
                Tulis pesan untuk asisten
              </label>
              <textarea
                id={inputId}
                ref={inputRef}
                rows={1}
                value={draft}
                maxLength={CHAT_MAX_MESSAGE_LENGTH}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Tulis pesan…"
                className="max-h-28 min-h-11 flex-1 resize-none rounded-[var(--radius-control)] border border-input bg-background px-3 py-2.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              />
              <button
                type="submit"
                disabled={pending || !draft.trim()}
                aria-label="Kirim pesan"
                className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground transition-colors outline-none hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <SendHorizontal className="size-[18px]" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-2 text-center text-[11px] leading-snug text-muted-foreground">
              Jawaban dibuat AI dan bisa keliru. Pesanan tetap dikonfirmasi
              lewat WhatsApp.
            </p>
          </form>
        </div>
      )}

      <button
        ref={launcherRef}
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={open ? 'Tutup asisten chat' : 'Buka asisten chat'}
        className="fixed right-4 bottom-4 z-50 flex size-14 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform outline-none hover:scale-105 focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none motion-reduce:hover:scale-100 sm:right-6 sm:bottom-6"
      >
        {open ? (
          <ChevronDown className="size-6" aria-hidden="true" />
        ) : (
          <MessageCircle className="size-6" aria-hidden="true" />
        )}
      </button>
    </>
  );
}
