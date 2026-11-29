/** @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CF_AI_SEARCH_ENDPOINT } from '../../src/lib/cf-ai-search.mjs';

function makeCfSseResponse({ chunks = [], tokens = [] }) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      if (chunks.length) {
        controller.enqueue(encoder.encode(`event: chunks\ndata: ${JSON.stringify(chunks)}\n\n`));
      }
      for (const token of tokens) {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: token } }] })}\n\n`),
        );
      }
      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();
    },
  });
  return new Response(body, {
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

function installChatDom() {
  document.body.innerHTML = `
    <div data-slot="doc-title"><h1>Best Practices</h1></div>
    <button id="ask-ai-trigger"></button>
    <section id="ask-ai-panel">
      <button id="ask-ai-close"></button>
      <button id="ask-ai-clear"></button>
      <button id="ask-ai-share" disabled></button>
      <div id="ask-ai-body"></div>
      <div id="ask-ai-empty">
        <button id="ask-ai-this-page" class="ask-ai-suggestion ask-ai-suggestion--page" hidden>
          <span data-this-page-label>Explain this page</span>
        </button>
      </div>
      <div id="ask-ai-messages"></div>
      <textarea id="ask-ai-input"></textarea>
      <button id="ask-ai-send"></button>
      <div id="ask-ai-error"></div>
      <span id="ask-ai-status">Answers are AI-generated and grounded in JMeter Docs.</span>
    </section>
  `;
  document.querySelector('#ask-ai-body').scrollTo = vi.fn();
}

function stubLocalStorage() {
  const store = new Map();
  const memory = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => {
      store.set(String(key), String(value));
    },
    removeItem: (key) => {
      store.delete(String(key));
    },
    clear: () => {
      store.clear();
    },
  };
  vi.stubGlobal('localStorage', memory);
}

describe('Ask AI share button state', () => {
  beforeEach(() => {
    vi.resetModules();
    stubLocalStorage();
    installChatDom();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllTimers();
    document.body.innerHTML = '';
  });

  it('enables sharing after a canned answer and disables it after clearing', async () => {
    await import('../../src/scripts/ask-ai-chat.ts');

    const input = document.querySelector('#ask-ai-input');
    const send = document.querySelector('#ask-ai-send');
    const share = document.querySelector('#ask-ai-share');
    const clear = document.querySelector('#ask-ai-clear');

    input.value = 'hello';
    input.dispatchEvent(new Event('input'));
    send.click();
    expect(share.disabled).toBe(false);

    clear.click();
    expect(share.disabled).toBe(true);
  });

  it('enables sharing after a streamed answer completes and increments counter', async () => {
    global.fetch = vi.fn(async (url, opts) => {
      if (url === '/api/chat-count') {
        return new Response(JSON.stringify({ count: opts?.method === 'POST' ? 42 : 41 }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url !== DEFAULT_CF_AI_SEARCH_ENDPOINT) throw new Error(`Unexpected fetch: ${url}`);

      return makeCfSseResponse({
        chunks: [
          {
            item: {
              key: 'https://docs.jmeter.ai/user-manual/build-test-plan/',
              metadata: { title: 'Thread Group | docs.jmeter.ai' },
            },
          },
        ],
        tokens: ['A JMeter **Thread Group** ', 'defines virtual users and ramp-up.'],
      });
    });

    await import('../../src/scripts/ask-ai-chat.ts');

    const input = document.querySelector('#ask-ai-input');
    const send = document.querySelector('#ask-ai-send');
    const share = document.querySelector('#ask-ai-share');

    input.value = 'How do I configure a Thread Group?';
    input.dispatchEvent(new Event('input'));
    send.click();

    expect(global.fetch).toHaveBeenCalledWith(
      DEFAULT_CF_AI_SEARCH_ENDPOINT,
      expect.objectContaining({ method: 'POST' }),
    );
    expect(share.disabled).toBe(true);
    await vi.waitFor(() => expect(share.disabled).toBe(false));

    const chatCall = global.fetch.mock.calls.find(
      (call) => call[0] === DEFAULT_CF_AI_SEARCH_ENDPOINT,
    );
    const payload = JSON.parse(chatCall[1].body);
    expect(payload.stream).toBe(true);
    expect(payload.messages[0].role).toBe('system');
    await vi.waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith('/api/chat-count', { method: 'POST' }),
    );
  });

  it('includes the current docs path in the system prompt', async () => {
    window.history.pushState({}, '', '/user-manual/best-practices/');
    global.fetch = vi.fn(async (url) => {
      if (url === '/api/chat-count') {
        return new Response(JSON.stringify({ count: 0 }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return makeCfSseResponse({ tokens: ['ok'] });
    });

    await import('../../src/scripts/ask-ai-chat.ts');

    const input = document.querySelector('#ask-ai-input');
    const send = document.querySelector('#ask-ai-send');
    input.value = 'Summarize the key points';
    input.dispatchEvent(new Event('input'));
    send.click();

    await vi.waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith(
        DEFAULT_CF_AI_SEARCH_ENDPOINT,
        expect.objectContaining({ method: 'POST' }),
      ),
    );
    const chatCall = global.fetch.mock.calls.find(
      (call) => call[0] === DEFAULT_CF_AI_SEARCH_ENDPOINT,
    );
    const payload = JSON.parse(chatCall[1].body);
    expect(payload.messages[0].content).toContain(
      'https://docs.jmeter.ai/user-manual/best-practices/',
    );
  });

  it('collects source citations from markdown links when chunks event is absent', async () => {
    global.fetch = vi.fn(async (url) => {
      if (url === '/api/chat-count') {
        return new Response(JSON.stringify({ count: 0 }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url !== DEFAULT_CF_AI_SEARCH_ENDPOINT) throw new Error(`Unexpected fetch: ${url}`);
      return makeCfSseResponse({
        tokens: [
          'See the [Thread Group](https://docs.jmeter.ai/user-manual/build-test-plan/) page.',
        ],
      });
    });

    await import('../../src/scripts/ask-ai-chat.ts');

    const input = document.querySelector('#ask-ai-input');
    const send = document.querySelector('#ask-ai-send');
    input.value = 'What is a Thread Group?';
    input.dispatchEvent(new Event('input'));
    send.click();

    await vi.waitFor(() => {
      const chip = document.querySelector('.ask-ai-source');
      expect(chip).toBeTruthy();
      expect(chip.getAttribute('href')).toContain('build-test-plan');
    });
  });

  it('clears Looking up docs status when the user stops generation', async () => {
    global.fetch = vi.fn((url, opts) => {
      if (url === '/api/chat-count') {
        return Promise.resolve(
          new Response(JSON.stringify({ count: 0 }), {
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return new Promise((_, reject) => {
        opts?.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    });

    await import('../../src/scripts/ask-ai-chat.ts');
    const input = document.querySelector('#ask-ai-input');
    const send = document.querySelector('#ask-ai-send');
    const status = document.querySelector('#ask-ai-status');
    input.value = 'How do I size a thread group?';
    input.dispatchEvent(new Event('input'));
    send.click();
    await vi.waitFor(() => expect(status.textContent).toContain('Looking up docs'));
    send.click();
    await vi.waitFor(() => expect(status.textContent).toBe('Stopped.'));
  });

  it('restores the default status after a server error', async () => {
    global.fetch = vi.fn(async (url) => {
      if (url === '/api/chat-count') {
        return new Response(JSON.stringify({ count: 0 }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ error: 'boom' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    await import('../../src/scripts/ask-ai-chat.ts');
    const input = document.querySelector('#ask-ai-input');
    const send = document.querySelector('#ask-ai-send');
    const status = document.querySelector('#ask-ai-status');
    input.value = 'How do I size a thread group?';
    input.dispatchEvent(new Event('input'));
    send.click();
    await vi.waitFor(() =>
      expect(status.textContent).toBe('Answers are AI-generated and grounded in JMeter Docs.'),
    );
  });

  it('does not persist an empty assistant bubble as a successful tool answer', async () => {
    global.fetch = vi.fn(async (url) => {
      if (url === '/api/chat-count') {
        return new Response(JSON.stringify({ count: 0 }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('', {
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Grounded': 'true' },
      });
    });

    await import('../../src/scripts/ask-ai-chat.ts');
    const input = document.querySelector('#ask-ai-input');
    const send = document.querySelector('#ask-ai-send');
    const status = document.querySelector('#ask-ai-status');
    input.value = 'How do I size a thread group?';
    input.dispatchEvent(new Event('input'));
    send.click();
    await vi.waitFor(() => {
      expect(document.querySelector('.ask-ai-msg--assistant .ask-ai-msg__bubble')?.textContent).toContain(
        'could not produce an answer',
      );
      expect(status.textContent).toBe('Answers are AI-generated and grounded in JMeter Docs.');
      expect(document.querySelector('.ask-ai-source')).toBeNull();
    });
  });
});

describe('Ask AI this-page helpers', () => {
  it('rejects home, legal, and shared paths', async () => {
    const { isAskableDocPath, buildThisPagePrompt } = await import('../../src/scripts/ask-ai-chat.ts');
    expect(isAskableDocPath('/')).toBe(false);
    expect(isAskableDocPath('/legal/disclaimer')).toBe(false);
    expect(isAskableDocPath('/shared/abc')).toBe(false);
    expect(isAskableDocPath('/tools/cli-builder/')).toBe(true);
    expect(buildThisPagePrompt('CLI Command Builder', '/tools/cli-builder/')).toContain(
      'Explain this page: CLI Command Builder (/tools/cli-builder)',
    );
  });
});
