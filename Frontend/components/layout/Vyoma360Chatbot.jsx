'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

const SOURCE_SITES = {
  vyoma: 'Vyoma',
  sfh: 'Sanskrit From Home',
  dsg: 'Digital Sanskrit Guru',
  digitalsanskrit: 'Digital Sanskrit OTT',
};

function newChatId() {
  return globalThis.crypto?.randomUUID?.() || `vyoma-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const VYOMA_INITIAL_GREETING =
  'Welcome to Vyoma!\n\nI am Vyoma’s Digital Receptionist, here to assist you in exploring Vyoma’s public projects, resources, initiatives, and activities.\n\nHow may I assist you today?';

const VYOMA_DEFAULT_SUGGESTIONS = [
  'What is Vyoma?',
  'What projects does Vyoma run?',
  'How can I contact Vyoma?',
];

function createInitialMessages() {
  return [
    {
      role: 'assistant',
      text: VYOMA_INITIAL_GREETING,
      sources: [],
    },
  ];
}

function ChatBotIcon({ className = 'h-5 w-5' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M21 12a8.5 8.5 0 0 1-8.5 8.5c-1.45 0-2.82-.36-4.02-1L3 21l1.55-5.15A8.5 8.5 0 1 1 21 12Z" />
      <path d="M9.5 10.5h.01" />
      <path d="M12.5 10.5h.01" />
      <path d="M15.5 10.5h.01" />
    </svg>
  );
}

function SendIcon({ className = 'h-4 w-4' }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M17 3L9 11" />
      <path d="M17 3l-5 14-3-6-6-3 14-5Z" />
    </svg>
  );
}

function RefreshIcon({ className = 'h-3.5 w-3.5' }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M16.5 9.5a6.5 6.5 0 1 1-1.7-4.4" />
      <path d="M16.5 3.5v3.2h-3.2" />
    </svg>
  );
}

function CloseIcon({ className = 'h-4 w-4' }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M5 5l10 10" />
      <path d="M15 5L5 15" />
    </svg>
  );
}

function renderInlineTokens(text, keyPrefix) {
  const tokenRegex =
    /(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\((?:https?:\/\/|mailto:)[^)\s]+\)|https?:\/\/[^\s)]+)/g;
  const nodes = [];
  let lastIndex = 0;
  let tokenIdx = 0;
  let match;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${tokenIdx++}`;

    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key} className="font-semibold text-vyoma-blue-deep">
          {renderInlineTokens(token.slice(2, -2), key)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={key}>{renderInlineTokens(token.slice(1, -1), key)}</em>);
    } else {
      const mdLink = token.match(/^\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^)\s]+)\)$/);
      if (mdLink) {
        const href = mdLink[2];
        const isHttp = href.startsWith('http');
        nodes.push(
          <a
            key={key}
            href={href}
            target={isHttp ? '_blank' : undefined}
            rel={isHttp ? 'noopener noreferrer' : undefined}
            className="font-semibold text-vyoma-blue underline decoration-vyoma-blue/40 underline-offset-2 hover:text-vyoma-blue-deep"
          >
            {mdLink[1]}
          </a>
        );
      } else {
        nodes.push(
          <a
            key={key}
            href={token}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all font-semibold text-vyoma-blue underline decoration-vyoma-blue/40 underline-offset-2 hover:text-vyoma-blue-deep"
          >
            {token}
          </a>
        );
      }
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function FormattedBotMessage({ text }) {
  const lines = (text || '').split(/\r?\n/);
  const blocks = [];
  let listItems = [];
  let listKind = 'ul';

  function flushList() {
    if (!listItems.length) return;
    const ListTag = listKind === 'ol' ? 'ol' : 'ul';
    blocks.push(
      <ListTag
        key={`list-${blocks.length}`}
        className={[
          'space-y-1 pl-4 text-caption leading-relaxed',
          listKind === 'ol' ? 'list-decimal' : 'list-disc',
        ].join(' ')}
      >
        {listItems.map((item, idx) => (
          <li key={idx}>{renderInlineTokens(item, `li-${blocks.length}-${idx}`)}</li>
        ))}
      </ListTag>
    );
    listItems = [];
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) {
      flushList();
      continue;
    }
    const listMatch = line.match(/^(?:([-*])|(\d+)\.)\s+(.+)$/);
    if (listMatch) {
      const nextKind = listMatch[2] ? 'ol' : 'ul';
      if (listItems.length && nextKind !== listKind) {
        flushList();
      }
      listKind = nextKind;
      listItems.push(listMatch[3]);
      continue;
    }
    flushList();
    blocks.push(
      <p key={`p-${blocks.length}`} className="text-caption leading-relaxed">
        {renderInlineTokens(line, `p-${blocks.length}`)}
      </p>
    );
  }
  flushList();

  return <div className="space-y-2">{blocks.length ? blocks : text}</div>;
}

export function Vyoma360Chatbot() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState(createInitialMessages);
  const [suggestions, setSuggestions] = useState(VYOMA_DEFAULT_SUGGESTIONS);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const inputRef = useRef(null);
  const scrollRef = useRef(null);
  const sessionIdRef = useRef(null);

  if (!sessionIdRef.current) {
    sessionIdRef.current = newChatId();
  }

  const canSend = useMemo(() => input.trim().length > 0 && !loading, [input, loading]);
  const hasConversation = messages.length > 1;

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('vyoma:chatbot-state', { detail: { open } }));
  }, [open]);

  useEffect(() => {
    const onToggleEvent = () => setOpen((prev) => !prev);
    window.addEventListener('vyoma:toggle-chatbot', onToggleEvent);
    return () => window.removeEventListener('vyoma:toggle-chatbot', onToggleEvent);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && open) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, loading, open]);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    }
  }, [open]);

  function handleReset() {
    if (loading) return;
    sessionIdRef.current = newChatId();
    setMessages(createInitialMessages());
    setSuggestions(VYOMA_DEFAULT_SUGGESTIONS);
    setInput('');
    setError('');
    inputRef.current?.focus();
  }

  async function sendMessage(overrideText) {
    const question = (typeof overrideText === 'string' ? overrideText : input).trim();
    if (!question || loading) return;

    const history = messages
      .slice(1) // The greeting is presentation, not a previous answer.
      .filter((m) => !m.failed)
      .slice(-6)
      .map((m) => ({ role: m.role, message: m.text.slice(0, 2000) }));

    setMessages((prev) => [...prev, { role: 'user', text: question, sources: [] }]);
    setInput('');
    setError('');
    setSuggestions([]);
    setLoading(true);

    try {
      const res = await fetch('/api/chatbot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: question,
          history,
          session_id: sessionIdRef.current,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.message) {
        throw new Error(data?.error || 'Unable to get an answer right now. Please try again.');
      }

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: data.message,
          sources: Array.isArray(data.sources) ? data.sources : [],
        },
      ]);
      setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
    } catch (err) {
      // Keep a failed question visible, but don't continue it on the next request.
      setMessages((prev) => prev.map((m, i) => i === prev.length - 1 ? { ...m, failed: true } : m));
      setError(err?.message || 'Unable to complete your request. Please try again.');
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  return (
    <>
      <section
        id="vyoma-360-chatbot-panel"
        role="dialog"
        aria-modal="false"
        aria-label="Vyoma AI Bot"
        aria-hidden={!open ? 'true' : undefined}
        className={[
          'fixed bottom-[78px] inset-x-3 mx-auto max-w-[400px] sm:inset-x-auto sm:mx-0 sm:right-5 md:bottom-20 z-40 flex-col overflow-hidden rounded-2xl',
          'sm:w-[min(calc(100vw-2.5rem),400px)] h-[min(calc(100dvh-6.5rem),540px)] md:h-[min(74vh,560px)]',
          'border border-vyoma-blue/20 bg-white',
          'shadow-[0_24px_60px_-15px_rgba(0,30,86,0.35)]',
          open ? 'flex' : 'hidden',
        ].join(' ')}
      >
        {/* Header */}
        <header className="flex items-center justify-between gap-3 bg-gradient-to-r from-vyoma-blue-deep via-vyoma-blue to-vyoma-blue-deep px-4 py-3 text-white">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
              <ChatBotIcon className="h-5 w-5 text-white" />
              <span
                className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-amber-gold ring-2 ring-vyoma-blue-deep"
                aria-hidden="true"
              />
            </span>
            <div className="min-w-0">
              <p className="truncate font-serif text-[15px] font-bold leading-tight tracking-tight text-white">
                Vyoma AI Bot
              </p>
              <p className="truncate font-sans text-mini font-medium text-sky-mist/90">
                Vyoma Public Knowledge Assistant
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {hasConversation && (
              <button
                type="button"
                onClick={handleReset}
                disabled={loading}
                title="Start a new chat"
                aria-label="Reset conversation"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-gold"
              >
                <RefreshIcon className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close Vyoma AI Bot"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-gold"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Host site. A partner can supply the answer. */}
        <div
          id="vyoma-scope-bar"
          className="flex items-center justify-between gap-2 border-b border-vyoma-blue/10 bg-sky-mist/55 px-4 py-2 font-sans"
        >
          <span className="text-mini font-semibold uppercase tracking-wider text-charcoal/70">
            Website scope
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/20 bg-white px-2.5 py-0.5 text-mini font-semibold text-vyoma-blue-deep shadow-xs">
            <span className="h-1.5 w-1.5 rounded-full bg-teal-600" aria-hidden="true" />
            <span>Vyoma</span>
          </span>
        </div>

        {/* Conversation Feed */}
        <div
          ref={scrollRef}
          aria-live="polite"
          className="flex-1 space-y-3 overflow-y-auto bg-white px-4 py-3.5 font-sans"
        >
          {messages.map((msg, idx) => (
            <article
              key={`${msg.role}-${idx}`}
              className={[
                'flex flex-col gap-1.5',
                msg.role === 'user' ? 'items-end' : 'items-start',
              ].join(' ')}
            >
              <div
                className={[
                  'max-w-[88%] rounded-2xl px-3.5 py-2.5 text-caption leading-relaxed',
                  msg.role === 'user'
                    ? 'rounded-tr-sm bg-vyoma-blue text-white shadow-xs'
                    : 'rounded-tl-sm border border-vyoma-blue/15 bg-sky-mist/45 text-charcoal',
                ].join(' ')}
              >
                {msg.role === 'assistant' ? (
                  <FormattedBotMessage text={msg.text} />
                ) : (
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                )}
              </div>

              {msg.sources && msg.sources.length > 0 && (
                <div className="flex max-w-[90%] flex-wrap items-center gap-1.5 pl-1">
                  <span className="text-mini font-semibold uppercase tracking-wider text-charcoal/55">
                    Sources:
                  </span>
                  {msg.sources.map((src) => (
                    <a
                      key={src.url}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full border border-vyoma-blue/20 bg-sky-mist/50 px-2 py-0.5 text-mini font-medium text-vyoma-blue-deep transition-colors hover:bg-sky-mist"
                    >
                      <span className="max-w-[240px] truncate">
                        {SOURCE_SITES[src.platform_id] && src.platform_id !== 'vyoma' && !src.title.startsWith(SOURCE_SITES[src.platform_id])
                          ? `${SOURCE_SITES[src.platform_id]} · ${src.title}`
                          : src.title}
                      </span>
                      <span aria-hidden="true">↗</span>
                    </a>
                  ))}
                </div>
              )}
            </article>
          ))}

          {loading && (
            <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-sm border border-vyoma-blue/15 bg-sky-mist/45 px-3.5 py-2 text-xs font-medium text-charcoal/75">
              <span className="inline-flex h-2 w-2 animate-pulse rounded-full bg-vyoma-blue" />
              <span>Searching public Vyoma information…</span>
            </div>
          )}
        </div>

        {/* Suggested Prompts */}
        {suggestions.length > 0 && (
          <div
            aria-label="Suggested questions"
            className="flex flex-wrap gap-1.5 border-t border-[var(--border-subtle)] bg-sky-mist/25 px-3.5 py-2 font-sans"
          >
            {suggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                disabled={loading}
                onClick={() => sendMessage(suggestion)}
                className="rounded-full border border-vyoma-blue/20 bg-white px-2.5 py-1 text-left text-mini font-medium text-vyoma-blue-deep transition-colors hover:border-vyoma-blue/40 hover:bg-sky-mist/50 disabled:opacity-50"
              >
                {suggestion}
              </button>
            ))}
          </div>
        )}

        {/* Composer */}
        <form
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault();
            sendMessage();
          }}
          className="border-t border-[var(--border-subtle)] bg-white px-3.5 py-2.5 font-sans"
        >
          <div className="flex items-center gap-2">
            <label htmlFor="vyoma-bot-input" className="sr-only">
              Ask a public question about Vyoma
            </label>
            <input
              id="vyoma-bot-input"
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about Vyoma…"
              maxLength={2000}
              className="h-9 flex-1 rounded-xl border border-vyoma-blue/20 bg-sky-mist/25 px-3 text-sm text-charcoal placeholder:text-charcoal/50 focus:border-vyoma-blue focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={!canSend}
              aria-label="Send message"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-vyoma-blue px-3.5 text-xs font-semibold text-white transition-colors hover:bg-vyoma-blue-deep disabled:cursor-not-allowed disabled:opacity-45"
            >
              <span>{loading ? 'Sending' : 'Send'}</span>
              {!loading && <SendIcon className="h-3.5 w-3.5" />}
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-1.5 text-mini font-medium text-red-600">
              {error}
            </p>
          )}
          <div className="mt-1.5 flex items-center justify-between text-mini text-charcoal/55">
            <span>Powered by Vyoma AI Bot · Public info only</span>
          </div>
        </form>
      </section>

      {/* Desktop Floating Launcher Pill (on mobile, AI Bot lives inside MobileAppBar) */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls="vyoma-360-chatbot-panel"
        aria-label={open ? 'Close Vyoma AI Bot' : 'Open Vyoma AI Bot'}
        className={[
          'fixed bottom-5 right-4 sm:right-5 z-40 hidden md:inline-flex items-center gap-2.5 rounded-full',
          'bg-gradient-to-r from-vyoma-blue-deep via-vyoma-blue to-vyoma-blue-deep text-white',
          'border border-white/25 shadow-[0_12px_30px_-8px_rgba(0,30,86,0.5)]',
          'transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_34px_-8px_rgba(0,30,86,0.55)]',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-accent',
          open ? 'h-12 w-12 justify-center p-0' : 'h-12 px-4 sm:px-5',
        ].join(' ')}
      >
        {open ? (
          <CloseIcon className="h-5 w-5" />
        ) : (
          <>
            <span className="relative flex items-center justify-center">
              <ChatBotIcon className="h-5 w-5 text-white" />
              <span
                className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-gold ring-2 ring-vyoma-blue-deep"
                aria-hidden="true"
              >
                <span className="absolute inset-0 animate-ping rounded-full bg-amber-gold/75" />
              </span>
            </span>
            <span className="hidden font-sans text-sm font-semibold tracking-tight sm:inline">
              Vyoma AI Bot
            </span>
          </>
        )}
      </button>
    </>
  );
}
