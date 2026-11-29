/**
 * Ask AI — client controller for the JMeter Docs chatbot.
 *
 * Responsibilities:
 *   - Open/close the slide-in panel (popover) with focus + inert management.
 *   - Maintain chat state (messages) and persist it to localStorage so a
 *     conversation survives page navigation and reloads (full persistence).
 *   - Send messages directly to Cloudflare AI Search (/chat/completions)
 *     and stream the SSE response back, with a typing indicator, a stop
 *     control, and live markdown rendering.
 *   - Render source citations from Cloudflare AI Search `event: chunks`
 *     merged with any docs.jmeter.ai links emitted in the answer.
 *   - Lazy-load `marked` and `highlight.js` only when first needed.
 */

import { extractDocSources, mergeDocSources } from '../lib/chat-sources.mjs';
import {
  DEFAULT_CF_AI_SEARCH_ENDPOINT,
  buildCfChatPayload,
  consumeCfSseStream,
} from '../lib/cf-ai-search.mjs';

type Role = 'user' | 'assistant';

interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  sources?: { title: string; url: string }[];
}

interface ChatState {
  messages: ChatMessage[];
}

const STORAGE_KEY = 'jmeter-ai-chat:v1';

/** Doc pages where "Explain this page" is useful. Home, legal, and shared threads are not. */
export function isAskableDocPath(pathname: string): boolean {
  const path = String(pathname || '').replace(/\/+$/, '') || '/';
  if (path === '/') return false;
  if (path.startsWith('/legal')) return false;
  if (path.startsWith('/shared')) return false;
  if (path.startsWith('/404')) return false;
  return true;
}

export function buildThisPagePrompt(title: string, pathname: string): string {
  const path = String(pathname || '').replace(/\/+$/, '') || '/';
  const cleanTitle = String(title || '')
    .replace(/\s*[·|].*$/, '')
    .trim() || path;
  return `Explain this page: ${cleanTitle} (${path}). Walk me through the key points and how to apply them in JMeter.`;
}

function currentPagePath(): string {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  return isAskableDocPath(path) ? path : '';
}
const API_ENDPOINT =
  (import.meta.env?.PUBLIC_CF_AI_SEARCH_URL || '').trim() || DEFAULT_CF_AI_SEARCH_ENDPOINT;
const CHAT_COUNT_ENDPOINT = '/api/chat-count';
const SHARE_ENDPOINT = '/api/share';
const MAX_CONVERSATIONS = 10; // 10 user+assistant pairs per thread
const DEFAULT_STATUS = 'Answers are AI-generated and grounded in JMeter Docs.';
const EMPTY_ANSWER_FALLBACK =
  'I looked up the docs but could not produce an answer. Please try rephrasing.';
const TEXTAREA_MAX_HEIGHT = 192; // px — auto-resize cap for the input (matches CSS max-block-size upper bound of 12rem)
const ERROR_PREVIEW_LENGTH = 300; // chars — truncate server error details

// Low-value messages (pure greetings, thanks, farewells) that don't warrant
// a Gemini API call. The check normalizes to lowercase + strips punctuation,
// and only matches if the ENTIRE message is one of these — "Hi, how do I..."
// still goes through to the API.
const LOW_VALUE_PATTERNS = new Set([
  // Greetings
  'hi', 'hello', 'hey', 'yo', 'sup', 'howdy', 'hola', 'hiya',
  'good morning', 'good afternoon', 'good evening', 'good night',
  'gm', 'gn',
  // Farewells
  'bye', 'goodbye', 'cya', 'see you', 'see ya', 'later',
  // Gratitude
  'thanks', 'thank you', 'thx', 'ty', 'tyvm', 'appreciate it',
  'much appreciated', 'thanks a lot', 'thanks a bunch',
  // Acknowledgements
  'ok', 'okay', 'k', 'cool', 'nice', 'great', 'got it', 'understood',
  'sounds good', 'will do',
]);

const LOW_VALUE_RESPONSES: Record<string, string> = {
  greeting: "Hi! I'm the JMeter Docs AI assistant. Ask me anything about Apache JMeter — test plans, listeners, timers, assertions, distributed testing, reports, and more.",
  farewell: 'Goodbye! Come back anytime you have JMeter questions.',
  thanks: "You're welcome! Feel free to ask another JMeter question anytime.",
  ack: 'Got it! Let me know if you have a JMeter question.',
};

/** Classify a message as low-value (greeting/thanks/farewell/ack) or null. */
function classifyLowValue(msg: string): string | null {
  const normalized = msg.toLowerCase().trim().replace(/[.!?,;]+$/g, '').trim();
  if (!normalized || normalized.length > 40) return null; // skip long messages
  if (!LOW_VALUE_PATTERNS.has(normalized)) return null;
  // Classify into a category for the canned response.
  const greetings = ['hi', 'hello', 'hey', 'yo', 'sup', 'howdy', 'hola', 'hiya',
    'good morning', 'good afternoon', 'good evening', 'good night', 'gm', 'gn'];
  const farewells = ['bye', 'goodbye', 'cya', 'see you', 'see ya', 'later'];
  const thanks = ['thanks', 'thank you', 'thx', 'ty', 'tyvm', 'appreciate it',
    'much appreciated', 'thanks a lot', 'thanks a bunch'];
  if (greetings.includes(normalized)) return 'greeting';
  if (farewells.includes(normalized)) return 'farewell';
  if (thanks.includes(normalized)) return 'thanks';
  return 'ack';
}

// --- DOM references -------------------------------------------------------
const trigger = document.getElementById('ask-ai-trigger') as HTMLButtonElement | null;
const panel = document.getElementById('ask-ai-panel') as HTMLElement | null;
const closeBtn = document.getElementById('ask-ai-close') as HTMLButtonElement | null;
const clearBtn = document.getElementById('ask-ai-clear') as HTMLButtonElement | null;
const shareBtn = document.getElementById('ask-ai-share') as HTMLButtonElement | null;
const body = document.getElementById('ask-ai-body') as HTMLElement | null;
const empty = document.getElementById('ask-ai-empty') as HTMLElement | null;
const messagesEl = document.getElementById('ask-ai-messages') as HTMLElement | null;
const input = document.getElementById('ask-ai-input') as HTMLTextAreaElement | null;
const sendBtn = document.getElementById('ask-ai-send') as HTMLButtonElement | null;
const errorEl = document.getElementById('ask-ai-error') as HTMLElement | null;
const statusEl = document.getElementById('ask-ai-status') as HTMLElement | null;
const toastEl = document.getElementById('ask-ai-toast') as HTMLElement | null;
const toastTextEl = document.getElementById('ask-ai-toast-text') as HTMLElement | null;
const turnstileContainer = document.getElementById('ask-ai-turnstile') as HTMLElement | null;
const countEl = document.getElementById('ask-ai-count') as HTMLElement | null;

// --- State (declared before init() runs to avoid TDZ) ---------------------
let state: ChatState = { messages: [] };
let isStreaming = false;
let abortController: AbortController | null = null;
let renderScheduled = false;
let pendingAssistantEl: HTMLElement | null = null;
let pendingAssistantText = '';
let displayedCount = 0; // last count rendered into the badge
let countFetched = false; // whether we've already fetched the count this session
let toastHideTimer: ReturnType<typeof setTimeout> | undefined;
let toastRemoveTimer: ReturnType<typeof setTimeout> | undefined;

function showToast(message: string) {
  if (!toastEl || !toastTextEl) return;
  if (toastHideTimer) clearTimeout(toastHideTimer);
  if (toastRemoveTimer) clearTimeout(toastRemoveTimer);
  toastTextEl.textContent = message;
  toastEl.hidden = false;
  toastEl.classList.add('ask-ai-toast--visible');
  toastHideTimer = setTimeout(() => {
    toastEl.classList.remove('ask-ai-toast--visible');
    toastRemoveTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 200);
  }, 2000);
}

// --- Turnstile (bot protection) -------------------------------------------
let turnstileSitekey = '';
let turnstileToken = '';
let turnstileWidgetId: string | null = null;
let turnstileScriptLoaded = false;
// After the first successful send, the server sets a session cookie that
// allows subsequent messages to skip Turnstile. We track this client-side
// so we don't require a fresh token (or show the widget) unnecessarily.
let sessionVerified = false;

// The global Turnstile API is injected by the CF script.
declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      reset: (id?: string) => void;
      remove: (id: string) => void;
    };
    __jmeterAskAiPageLoadBound?: boolean;
  }
}

// --- Lazy-loaded markdown/highlight modules -------------------------------
let markedPromise: Promise<typeof import('marked')> | null = null;
let hljsPromise: Promise<typeof import('highlight.js')> | null = null;

function loadMarked() {
  if (!markedPromise) markedPromise = import('marked');
  return markedPromise;
}

function loadHljs() {
  if (!hljsPromise) hljsPromise = import('highlight.js');
  return hljsPromise;
}

// --- Turnstile helpers (lazy-loaded for /api/share only) ------------------
function initTurnstile() {
  if (!turnstileContainer) return;
  turnstileSitekey = turnstileContainer.dataset.sitekey || '';
}

function loadTurnstileScript(): Promise<void> {
  if (turnstileScriptLoaded) return Promise.resolve();
  if (document.querySelector('script[src*="challenges.cloudflare.com/turnstile"]')) {
    turnstileScriptLoaded = true;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      turnstileScriptLoaded = true;
      resolve();
    };
    // If the script fails to load, resolve anyway so the UI doesn't hang.
    script.onerror = () => resolve();
    document.head.appendChild(script);
  });
}

function clearTurnstileWidget() {
  turnstileToken = '';
  if (turnstileWidgetId && window.turnstile) {
    try { window.turnstile.remove(turnstileWidgetId); } catch { /* ignore */ }
    turnstileWidgetId = null;
  }
  turnstileContainer?.classList.remove('ask-ai-turnstile--visible');
}

async function requestTurnstileToken(): Promise<string> {
  if (!turnstileContainer || !turnstileSitekey) return '';
  if (turnstileToken) return turnstileToken;
  await loadTurnstileScript();
  if (!window.turnstile) return '';
  clearTurnstileWidget();
  return new Promise((resolve) => {
    let settled = false;
    const finish = (token: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      turnstileContainer.classList.remove('ask-ai-turnstile--visible');
      resolve(token);
    };
    const timer = window.setTimeout(() => finish(''), 15000);
    turnstileContainer.classList.add('ask-ai-turnstile--visible');
    turnstileWidgetId = window.turnstile!.render(turnstileContainer, {
      sitekey: turnstileSitekey,
      theme: 'auto',
      size: 'compact',
      callback: (token: string) => {
        turnstileToken = token;
        finish(token);
      },
      'expired-callback': () => {
        turnstileToken = '';
      },
      'error-callback': () => {
        turnstileToken = '';
        finish('');
      },
    });
  });
}

function updateThisPageSuggestion() {
  const btn = document.getElementById('ask-ai-this-page') as HTMLButtonElement | null;
  if (!btn) return;
  const path = currentPagePath();
  if (!path) {
    btn.hidden = true;
    btn.removeAttribute('data-prompt');
    return;
  }
  const titleEl = document.querySelector('[data-slot="doc-title"] h1');
  const title = titleEl?.textContent?.trim() || document.title;
  btn.hidden = false;
  btn.dataset.prompt = buildThisPagePrompt(title, path);
  const label = btn.querySelector('[data-this-page-label]');
  if (label) {
    const short = titleEl?.textContent?.trim() || 'this page';
    label.textContent = short.length > 56 ? 'Explain this page' : `Explain this page: ${short}`;
  }
}

function init() {
  // Move the panel to <body> so it is a top-level element. This keeps the
  // popover's top-layer promotion clean and lets us inert every other
  // body child for keyboard/AT users while the panel is open.
  document.body.appendChild(panel!);
  loadState();
  updateThisPageSuggestion();
  renderAll();
  wireUI();
  initTurnstile();
  if (!window.__jmeterAskAiPageLoadBound) {
    window.__jmeterAskAiPageLoadBound = true;
    document.addEventListener('astro:page-load', updateThisPageSuggestion);
  }
}

if (
  trigger &&
  panel &&
  closeBtn &&
  clearBtn &&
  body &&
  empty &&
  messagesEl &&
  input &&
  sendBtn &&
  errorEl
) {
  init();
}

// --- Persistence ----------------------------------------------------------
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as ChatState;
    if (parsed && Array.isArray(parsed.messages)) {
      state.messages = parsed.messages.filter(
        (m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string',
      );
    }
  } catch {
    /* ignore corrupt storage */
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage full or disabled — non-fatal */
  }
}

function clearState() {
  state.messages = [];
  saveState();
  renderAll();
}

// --- Rendering ------------------------------------------------------------
function renderAll() {
  if (!messagesEl || !empty) return;
  messagesEl.innerHTML = '';
  if (state.messages.length === 0) {
    empty.style.display = '';
  } else {
    empty.style.display = 'none';
    for (const m of state.messages) {
      messagesEl.appendChild(buildMessageEl(m));
    }
    scrollToBottom(false);
  }
  updateThreadLimit();
  updateSendEnabled();
  updateShareEnabled();
}

// Share is only meaningful once there is at least one AI answer.
function updateShareEnabled() {
  if (!shareBtn) return;
  const hasAnswer = state.messages.some(
    (m) => m.role === 'assistant' && m.content.trim().length > 0,
  );
  shareBtn.disabled = !hasAnswer || isStreaming;
}

// --- Share conversation ---------------------------------------------------
// Saves the thread via /api/share and copies the public URL to the
// clipboard. The endpoint accepts our session cookie (set on first chat);
// if that is missing it falls back to a fresh Turnstile token.
let isSharing = false;
async function shareConversation() {
  if (isSharing || !shareBtn) return;
  const hasAnswer = state.messages.some(
    (m) => m.role === 'assistant' && m.content.trim().length > 0,
  );
  if (!hasAnswer) return;

  isSharing = true;
  const originalTitle = shareBtn.title;
  shareBtn.disabled = true;
  shareBtn.title = 'Saving...';
  hideError();

  const messages = state.messages
    .filter((m) => m.content.trim().length > 0)
    .map((m) => ({ role: m.role, content: m.content }));

  try {
    const token = sessionVerified ? '' : await requestTurnstileToken();
    const res = await fetch(SHARE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, turnstileToken: token }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) {
      // 403 means the bot check failed or our session cookie expired:
      // drop the flag so the retry grabs a fresh Turnstile token instead
      // of failing the same way again.
      if (res.status === 403) sessionVerified = false;
      throw new Error(data.error || `Share failed (${res.status})`);
    }
    // The server accepted us and (when we sent a token) set the session
    // cookie, so later shares can skip Turnstile this session.
    sessionVerified = true;
    clearTurnstileWidget();
    await copyToClipboard(data.url);
    shareBtn.title = 'Link copied!';
    showToast('Link copied to clipboard');
    // Restore the original tooltip once the confirmation has been read.
    window.setTimeout(() => {
      if (!isSharing && shareBtn?.title === 'Link copied!') shareBtn.title = originalTitle;
    }, 2000);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Share failed.';
    showError(msg);
    shareBtn.title = originalTitle;
  } finally {
    isSharing = false;
    // Consume a single-use Turnstile token if we had to send one.
    if (!sessionVerified) clearTurnstileWidget();
    updateShareEnabled();
  }
}

async function copyToClipboard(text: string) {
  // The async clipboard API needs a secure context and, in some browsers,
  // still-valid user activation — which the awaited /api/share round trip
  // can outlive. Fall back to the legacy selection copy when it rejects.
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      /* fall through to the legacy path */
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
}

function updateThreadLimit() {
  if (!input || !sendBtn) return;
  const userCount = state.messages.filter((m) => m.role === 'user').length;
  const remaining = MAX_CONVERSATIONS - userCount;
  if (remaining <= 0) {
    input.disabled = true;
    input.placeholder = 'Thread limit reached. Start a new chat.';
    sendBtn.disabled = true;
    if (statusEl) statusEl.textContent = `Thread limit reached (${MAX_CONVERSATIONS} messages).`;
  } else {
    input.disabled = false;
    input.placeholder = 'Ask about JMeter... (Enter to send, Shift+Enter for newline)';
    if (remaining <= 3 && !isStreaming) {
      if (statusEl) statusEl.textContent = `${remaining} message${remaining > 1 ? 's' : ''} left in this thread.`;
    }
  }
}

function buildMessageEl(m: ChatMessage): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = `ask-ai-msg ask-ai-msg--${m.role}`;
  wrap.dataset.id = m.id;

  const role = document.createElement('span');
  role.className = 'ask-ai-msg__role';
  role.textContent = m.role === 'user' ? 'You' : 'AI';
  wrap.appendChild(role);

  const bubble = document.createElement('div');
  bubble.className = 'ask-ai-msg__bubble';
  wrap.appendChild(bubble);

  if (m.role === 'user') {
    bubble.textContent = m.content;
  } else if (m.content) {
    // Assistant messages are rendered as markdown. For already-finished
    // messages from storage, render via the lazy loader. Skip for empty
    // messages (the streaming flow handles those via showTyping/readStream).
    bubble.textContent = m.content;
    renderMarkdownInto(bubble, m.content, true);
  }

  if (m.sources && m.sources.length) {
    wrap.appendChild(buildSourcesEl(m.sources));
  }

  return wrap;
}

function buildSourcesEl(sources: { title: string; url: string }[]): HTMLElement {
  const container = document.createElement('div');
  container.className = 'ask-ai-sources';
  container.setAttribute('aria-label', 'Sources');
  for (const s of sources) {
    const a = document.createElement('a');
    a.className = 'ask-ai-source';
    a.href = s.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.title = s.url;
    a.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
    const label = document.createElement('span');
    label.textContent = s.title;
    a.appendChild(label);
    container.appendChild(a);
  }
  return container;
}

/**
 * Render markdown into a bubble. When `withHighlight` is true (final render),
 * syntax-highlight code blocks with highlight.js. During streaming we skip
 * highlighting for performance and apply it once at the end.
 */
async function renderMarkdownInto(el: HTMLElement, markdown: string, withHighlight: boolean) {
  const { marked } = await loadMarked();
  let html: string;
  try {
    html = marked.parse(markdown, { async: false, breaks: true }) as string;
  } catch {
    html = escapeHtml(markdown);
  }
  el.innerHTML = sanitizeHtml(html);
  if (withHighlight) {
    try {
      const hljs = await loadHljs();
      const highlight = (hljs as { highlightElement?: (el: HTMLElement) => void })
        .highlightElement;
      if (highlight) {
        el.querySelectorAll('pre code').forEach((node) => {
          try {
            highlight(node as HTMLElement);
          } catch {
            /* unknown language — leave as-is */
          }
        });
      }
    } catch {
      /* highlight.js failed to load — code stays unstyled, still readable */
    }
  }
}

// --- Streaming send -------------------------------------------------------
async function send(text: string) {
  const trimmed = text.trim();
  if (!trimmed || isStreaming) return;

  // Enforce per-thread conversation limit (10 user+assistant pairs).
  const userCount = state.messages.filter((m) => m.role === 'user').length;
  if (userCount >= MAX_CONVERSATIONS) {
    showError(
      `This thread has reached the ${MAX_CONVERSATIONS}-message limit. Start a new chat to continue.`,
    );
    return;
  }

  // Short-circuit low-value messages (greetings, thanks, farewells) with a
  // canned response — no API call, no Turnstile token needed.
  const lowValueCategory = classifyLowValue(trimmed);
  if (lowValueCategory) {
    const userMsg: ChatMessage = { id: uid(), role: 'user', content: trimmed };
    const assistantMsg: ChatMessage = {
      id: uid(),
      role: 'assistant',
      content: LOW_VALUE_RESPONSES[lowValueCategory],
    };
    state.messages.push(userMsg, assistantMsg);
    saveState();
    renderAll();
    setInput('');
    scrollToBottom(true);
    return;
  }

  hideError();

  const userMsg: ChatMessage = { id: uid(), role: 'user', content: trimmed };
  state.messages.push(userMsg);
  saveState();
  renderAll();
  setInput('');

  // Prepare an empty assistant bubble + typing indicator.
  const assistantMsg: ChatMessage = { id: uid(), role: 'assistant', content: '' };
  state.messages.push(assistantMsg);
  const el = buildMessageEl(assistantMsg);
  if (messagesEl) messagesEl.appendChild(el);
  const bubble = el.querySelector('.ask-ai-msg__bubble') as HTMLElement;
  pendingAssistantEl = bubble;
  pendingAssistantText = '';
  showTyping(bubble);
  scrollToBottom(true);
  setStreaming(true);
  if (statusEl) statusEl.textContent = 'Looking up docs…';

  abortController = new AbortController();
  const modelMessages = state.messages
    .filter((m) => m !== assistantMsg)
    .map((m) => ({ role: m.role, content: m.content }));

  try {
    const res = await fetch(API_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        buildCfChatPayload({
          messages: modelMessages,
          pagePath: currentPagePath(),
        }),
      ),
      signal: abortController.signal,
    });

    if (!res.ok) {
      const detail = await safeText(res);
      let msg = `Request failed (${res.status})`;
      if (detail) {
        try {
          const parsed = JSON.parse(detail);
          if (parsed.error) {
            msg = typeof parsed.error === 'string' ? parsed.error : parsed.error.message || msg;
          } else {
            msg += `: ${detail}`;
          }
        } catch {
          msg += `: ${detail}`;
        }
      }
      throw new Error(msg);
    }

    let firstDelta = true;
    const { sources: chunkSources } = await consumeCfSseStream(res, {
      onDelta: (delta) => {
        if (firstDelta) {
          firstDelta = false;
          hideTyping(bubble);
        }
        pendingAssistantText += delta;
        scheduleStreamRender(bubble);
      },
    });
    hideTyping(bubble);

    // Finalize: persist the answer and enable Share before the slower
    // markdown/highlight pass so the control is usable as soon as text exists.
    const finalText = pendingAssistantText.trim() || EMPTY_ANSWER_FALLBACK;
    const sources = finalText === EMPTY_ANSWER_FALLBACK
      ? []
      : mergeDocSources(chunkSources, extractDocSources(finalText));
    assistantMsg.content = finalText;
    assistantMsg.sources = sources;
    saveState();
    setStreaming(false);
    if (sources.length) {
      el.appendChild(buildSourcesEl(sources));
    }
    if (finalText !== EMPTY_ANSWER_FALLBACK) {
      void incrementAndRenderCount();
    }
    await renderMarkdownInto(bubble, finalText, true);
    if (statusEl) {
      if (finalText === EMPTY_ANSWER_FALLBACK) {
        statusEl.textContent = DEFAULT_STATUS;
      } else if (sources.length) {
        statusEl.textContent = `Based on ${sources.length} doc page${sources.length > 1 ? 's' : ''}. AI-generated, verify important steps.`;
      } else {
        statusEl.textContent = 'AI-generated from JMeter Docs. Verify important steps.';
      }
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError') {
      // Keep partial text if any was streamed.
      assistantMsg.content = pendingAssistantText || '(stopped)';
      saveState();
      setStreaming(false);
      if (statusEl) statusEl.textContent = 'Stopped.';
      if (pendingAssistantEl) {
        await renderMarkdownInto(pendingAssistantEl, assistantMsg.content, true);
      }
    } else {
      // Request error (429 rate limit, 500, network failure, etc.).
      // Roll back the user message and empty assistant bubble so the
      // chat state stays clean; the user can retry after fixing the issue.
      showError((err as Error).message || 'Something went wrong. Please try again.');
      state.messages = state.messages.filter(
        (m) => m.id !== userMsg.id && m.id !== assistantMsg.id,
      );
      saveState();
      renderAll();
      if (statusEl) statusEl.textContent = DEFAULT_STATUS;
    }
  } finally {
    setStreaming(false);
    abortController = null;
    pendingAssistantEl = null;
    pendingAssistantText = '';
    updateThreadLimit();
    updateSendEnabled();
    input?.focus();
  }
}

function scheduleStreamRender(bubble: HTMLElement) {
  if (renderScheduled) return;
  renderScheduled = true;
  requestAnimationFrame(() => {
    renderScheduled = false;
    if (!pendingAssistantEl) return;
    const text = pendingAssistantText;
    // During streaming, render markdown without code highlighting for speed,
    // and show a blinking caret to signal active generation.
    void renderMarkdownInto(bubble, text + ' ▋', false);
    scrollToBottom(true);
  });
}

function stopStreaming() {
  if (abortController) abortController.abort();
}

// --- Typing indicator -----------------------------------------------------
function showTyping(bubble: HTMLElement) {
  // JMeter gauge-style spinner: a semicircle gauge with a sweeping needle,
  // evoking JMeter's performance-testing identity.
  bubble.innerHTML =
    '<span class="ask-ai-typing" aria-label="Assistant is thinking">' +
    '<span class="ask-ai-typing__gauge">' +
    '<svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round">' +
    '<path class="ask-ai-typing__arc" d="M3 18a9 9 0 0 1 18 0" />' +
    '<line class="ask-ai-typing__needle" x1="12" y1="18" x2="12" y2="6" />' +
    '<circle class="ask-ai-typing__pivot" cx="12" cy="18" r="1.5" stroke="none" />' +
    '</svg>' +
    '</span>' +
    '<span class="ask-ai-typing__label">Looking up docs</span>' +
    '</span>';
}

function hideTyping(bubble: HTMLElement) {
  if (bubble.querySelector('.ask-ai-typing')) bubble.innerHTML = '';
}

// --- UI wiring ------------------------------------------------------------
function wireUI() {
  trigger!.addEventListener('click', openPanel);
  closeBtn!.addEventListener('click', closePanel);
  clearBtn!.addEventListener('click', clearState);
  if (shareBtn) shareBtn.addEventListener('click', shareConversation);

  // Suggested prompts
  document.querySelectorAll<HTMLButtonElement>('.ask-ai-suggestion').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prompt = btn.dataset.prompt || '';
      if (prompt) send(prompt);
    });
  });

  // Composer
  input!.addEventListener('input', () => {
    autoResize(input!);
    updateSendEnabled();
  });
  input!.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (isStreaming) return;
      send(input!.value);
    }
  });
  sendBtn!.addEventListener('click', () => {
    if (isStreaming) {
      stopStreaming();
    } else {
      send(input!.value);
    }
  });

  // Backdrop click closes (popover="manual" disables light-dismiss).
  // The popover fills the viewport; clicking the dimmed area outside the
  // sheet targets the panel element itself. We check e.target === panel
  // (not sheet.contains) because send() may replace button innerHTML during
  // the same click, detaching the original event target and causing a false
  // "outside click" detection.
  panel!.addEventListener('click', (e) => {
    if (e.target === panel) closePanel();
  });

  // Escape closes (popover handles Escape to leave top layer, but we want
  // to also restore focus/inert reliably).
  panel!.addEventListener('toggle', (e: Event) => {
    const ce = e as ToggleEvent;
    if (ce.newState === 'closed') onClosed();
    if (ce.newState === 'open') onOpened();
  });
}

function openPanel() {
  if (!panel!.matches(':popover-open')) panel!.showPopover();
}

function closePanel() {
  if (panel!.matches(':popover-open')) panel!.hidePopover();
}

function onOpened() {
  trigger!.setAttribute('aria-expanded', 'true');
  // Mark the rest of the document inert so keyboard/AT users can't reach
  // content hidden behind the panel.
  setInertOutside(panel!, true);
  // Fetch the global chat count once to populate the header badge.
  void fetchAndRenderCount();
  updateThisPageSuggestion();
  // Focus the input if there's already a conversation, otherwise focus the
  // first suggestion so keyboard users get a quick start.
  if (state.messages.length > 0) {
    input?.focus();
    scrollToBottom(false);
  } else {
    const firstSuggestion = panel!.querySelector<HTMLButtonElement>(
      '.ask-ai-suggestion:not([hidden])',
    );
    firstSuggestion?.focus();
  }
}

function onClosed() {
  trigger!.setAttribute('aria-expanded', 'false');
  setInertOutside(panel!, false);
  trigger!.focus();
}

function setInertOutside(exclude: HTMLElement, on: boolean) {
  const skip = exclude;
  document.querySelectorAll<HTMLElement>('body > *').forEach((node) => {
    if (node === skip || skip.contains(node) || node.contains(skip)) return;
    if (on) {
      if (!node.hasAttribute('inert')) node.setAttribute('inert', '');
    } else {
      node.removeAttribute('inert');
    }
  });
}

// --- Chat counter badge ---------------------------------------------------
/**
 * Fetch the global chat count from /api/chat-count and render it into the
 * header badge. Called once when the panel first opens. Subsequent updates
 * arrive via the X-Chat-Count header on chat responses (see send()).
 */
async function fetchAndRenderCount() {
  if (countFetched || !countEl) return;
  countFetched = true;
  try {
    const res = await fetch(CHAT_COUNT_ENDPOINT);
    if (!res.ok) return;
    const data = (await res.json()) as { count?: number };
    if (typeof data.count === 'number') {
      renderCount(data.count);
    }
  } catch {
    /* non-fatal — badge stays hidden */
  }
}

/**
 * Fire-and-forget increment of the global chat counter after a successful
 * Cloudflare AI Search response. Never throws or blocks the chat UI.
 */
async function incrementAndRenderCount() {
  try {
    const res = await fetch(CHAT_COUNT_ENDPOINT, { method: 'POST' });
    if (!res.ok) return;
    const data = (await res.json()) as { count?: number | null };
    if (typeof data.count === 'number' && data.count > 0) {
      renderCount(data.count);
    }
  } catch {
    /* non-fatal — counter failure never breaks chat */
  }
}

/**
 * Render the count into the badge with a count-up animation from the
 * previously displayed value. The phrase: "AI answered N JMeter questions".
 */
function renderCount(target: number) {
  if (!countEl || target < 0) return;
  countEl.hidden = false;
  if (target === displayedCount) {
    countEl.textContent = formatCountPhrase(target);
    return;
  }
  const start = displayedCount;
  const diff = target - start;
  const duration = 600;
  const startTime = performance.now();
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (prefersReducedMotion) {
    displayedCount = target;
    countEl.textContent = formatCountPhrase(target);
    return;
  }

  const tick = (now: number) => {
    const elapsed = now - startTime;
    const t = Math.min(1, elapsed / duration);
    // ease-out cubic
    const eased = 1 - Math.pow(1 - t, 3);
    const current = Math.round(start + diff * eased);
    countEl.textContent = formatCountPhrase(current);
    if (t < 1) {
      requestAnimationFrame(tick);
    } else {
      displayedCount = target;
    }
  };
  requestAnimationFrame(tick);
}

function formatCountPhrase(n: number): string {
  return `AI answered ${n.toLocaleString()} JMeter question${n === 1 ? '' : 's'}`;
}


function setStreaming(on: boolean) {
  isStreaming = on;
  updateShareEnabled();
  if (sendBtn) {
    sendBtn.classList.toggle('ask-ai-send--stop', on);
    sendBtn.setAttribute('aria-label', on ? 'Stop generating' : 'Send message');
    sendBtn.disabled = false;
    sendBtn.innerHTML = on
      ? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>'
      : '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4 20-7z" /></svg>';
  }
  updateShareEnabled();
}

function updateSendEnabled() {
  if (!sendBtn || isStreaming) return;
  sendBtn.disabled = input ? input.value.trim().length === 0 : true;
}

function setInput(value: string) {
  if (input) {
    input.value = value;
    autoResize(input);
  }
  updateSendEnabled();
}

function autoResize(el: HTMLTextAreaElement) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, TEXTAREA_MAX_HEIGHT) + 'px';
}

function scrollToBottom(smooth: boolean) {
  if (!body) return;
  requestAnimationFrame(() => {
    body.scrollTo({ top: body.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  });
}

function showError(msg: string) {
  if (!errorEl) return;
  errorEl.textContent = msg;
  errorEl.hidden = false;
}

function hideError() {
  if (errorEl) errorEl.hidden = true;
}

async function safeText(res: Response): Promise<string> {
  try {
    const t = await res.text();
    return t.slice(0, ERROR_PREVIEW_LENGTH);
  } catch {
    return '';
  }
}

function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Minimal post-parse sanitization: strip <script>/<style>/<iframe>, remove
 * event-handler attributes and javascript: URLs. The model output is
 * grounded in docs, but this guards against any injected markup.
 */
function sanitizeHtml(html: string): string {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  tpl.content.querySelectorAll('script, style, iframe, object, embed, form').forEach((n) => n.remove());
  tpl.content.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.toLowerCase().trim();
      if (name.startsWith('on')) el.removeAttribute(attr.name);
      else if ((name === 'href' || name === 'src' || name === 'xlink:href') && val.startsWith('javascript:'))
        el.removeAttribute(attr.name);
    }
    // Force external links to open safely.
    if (el.tagName === 'A') {
      const href = el.getAttribute('href');
      if (href && /^https?:\/\//i.test(href)) {
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener noreferrer');
      }
    }
  });
  return tpl.innerHTML;
}
