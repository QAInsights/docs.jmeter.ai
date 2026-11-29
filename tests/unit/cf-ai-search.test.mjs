import { describe, it, expect, vi } from 'vitest';
import {
  DEFAULT_CF_AI_SEARCH_ENDPOINT,
  buildCfSystemPrompt,
  buildCfChatPayload,
  cleanChunkTitle,
  extractSourcesFromChunks,
  parseSseBuffer,
  consumeCfSseStream,
} from '../../src/lib/cf-ai-search.mjs';

describe('cf-ai-search payload & prompt helpers', () => {
  it('builds a streaming payload with system prompt and pagePath context', () => {
    const payload = buildCfChatPayload({
      messages: [{ role: 'user', content: 'Explain this page' }],
      pagePath: '/user-manual/best-practices',
      maxResults: 5,
    });
    expect(payload.stream).toBe(true);
    expect(payload.ai_search_options).toEqual({ retrieval: { max_num_results: 5 } });
    expect(payload.messages[0].role).toBe('system');
    expect(payload.messages[0].content).toContain(
      'https://docs.jmeter.ai/user-manual/best-practices/',
    );
    expect(payload.messages[1]).toEqual({ role: 'user', content: 'Explain this page' });
  });

  it('omits pagePath hint when none is provided', () => {
    const prompt = buildCfSystemPrompt('');
    expect(prompt).not.toContain('The user is currently reading');
    expect(DEFAULT_CF_AI_SEARCH_ENDPOINT).toContain('.search.ai.cloudflare.com/chat/completions');
  });

  it('decodes HTML entities and strips docs.jmeter.ai suffix from chunk titles', () => {
    expect(cleanChunkTitle('JMeter HTTP Request: Usage &amp; Examples | docs.jmeter.ai')).toBe(
      'JMeter HTTP Request: Usage & Examples',
    );
    expect(cleanChunkTitle('Thread Group · docs.jmeter.ai')).toBe('Thread Group');
  });

  it('extracts deduplicated canonical docs.jmeter.ai sources from chunks', () => {
    const chunks = [
      {
        item: {
          key: 'https://docs.jmeter.ai/user-manual/build-test-plan/',
          metadata: { title: 'Building a Test Plan | docs.jmeter.ai' },
        },
      },
      {
        item: {
          key: 'https://docs.jmeter.ai/user-manual/build-test-plan',
          metadata: { title: 'Duplicate' },
        },
      },
      {
        item: {
          key: 'https://example.com/other',
          metadata: { title: 'External' },
        },
      },
    ];
    expect(extractSourcesFromChunks(chunks)).toEqual([
      {
        title: 'Building a Test Plan',
        url: 'https://docs.jmeter.ai/user-manual/build-test-plan/',
      },
    ]);
  });
});

describe('cf-ai-search SSE parsing', () => {
  it('handles split frames and CRLF line endings', () => {
    const step1 = parseSseBuffer('event: chunks\r\ndata: [{"id":1}]\r\n\r\ndata: {"part":');
    expect(step1.events).toEqual([{ event: 'chunks', data: '[{"id":1}]' }]);
    expect(step1.rest).toBe('data: {"part":');

    const step2 = parseSseBuffer(`${step1.rest}2}\r\n\r\n`);
    expect(step2.events).toEqual([{ event: 'message', data: '{"part":2}' }]);
    expect(step2.rest).toBe('');
  });

  it('consumes event: chunks and delta tokens from a streamed Response', async () => {
    const encoder = new TextEncoder();
    const frames = [
      'event: chunks\ndata: [{"item":{"key":"https://docs.jmeter.ai/user-manual/build-test-plan/","metadata":{"title":"Build Test Plan &amp; Tips | docs.jmeter.ai"}}}]\n\n',
      'data: {"choices":[{"delta":{"role":"assistant","content":""}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"A Thread Group "}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"controls virtual users."}}]}\n\n',
      'data: [DONE]\n\n',
    ];
    const body = new ReadableStream({
      start(controller) {
        for (const f of frames) controller.enqueue(encoder.encode(f));
        controller.close();
      },
    });
    const res = new Response(body, {
      headers: { 'Content-Type': 'text/event-stream' },
    });

    const deltas = [];
    const onSources = vi.fn();
    const result = await consumeCfSseStream(res, {
      onSources,
      onDelta: (d) => deltas.push(d),
    });

    expect(deltas).toEqual(['A Thread Group ', 'controls virtual users.']);
    expect(result.text).toBe('A Thread Group controls virtual users.');
    expect(result.sources).toEqual([
      {
        title: 'Build Test Plan & Tips',
        url: 'https://docs.jmeter.ai/user-manual/build-test-plan/',
      },
    ]);
    expect(onSources).toHaveBeenCalledTimes(1);
  });

  it('falls back cleanly when the endpoint returns non-streaming JSON', async () => {
    const res = new Response(
      JSON.stringify({
        choices: [{ message: { content: 'Non-streaming answer.' } }],
        chunks: [
          {
            item: {
              key: 'https://docs.jmeter.ai/user-manual/best-practices/',
              metadata: { title: 'Best Practices | docs.jmeter.ai' },
            },
          },
        ],
      }),
      { headers: { 'Content-Type': 'application/json' } },
    );

    const result = await consumeCfSseStream(res);
    expect(result.text).toBe('Non-streaming answer.');
    expect(result.sources).toEqual([
      {
        title: 'Best Practices',
        url: 'https://docs.jmeter.ai/user-manual/best-practices/',
      },
    ]);
  });
});
