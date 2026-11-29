import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockGet, mockIncr } = vi.hoisted(() => ({
  mockGet: vi.fn(async () => 10),
  mockIncr: vi.fn(async () => 11),
}));

vi.mock('../../src/lib/counter.mjs', () => ({
  getChatCount: mockGet,
  incrementChatCount: mockIncr,
}));

import { GET, POST } from '../../src/pages/api/chat-count.ts';

describe('/api/chat-count endpoint', () => {
  beforeEach(() => {
    mockGet.mockClear();
    mockIncr.mockClear();
  });

  it('returns the current count on GET', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ count: 10 });
  });

  it('increments the count on same-origin POST', async () => {
    const request = new Request('https://docs.jmeter.ai/api/chat-count', {
      method: 'POST',
      headers: { Origin: 'https://docs.jmeter.ai' },
    });
    const res = await POST({ request });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ count: 11 });
    expect(mockIncr).toHaveBeenCalledTimes(1);
  });

  it('rejects cross-origin POST with 403', async () => {
    const request = new Request('https://docs.jmeter.ai/api/chat-count', {
      method: 'POST',
      headers: { Origin: 'https://evil.example.com' },
    });
    const res = await POST({ request });
    expect(res.status).toBe(403);
    expect(mockIncr).not.toHaveBeenCalled();
  });
});
