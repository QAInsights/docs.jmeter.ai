/**
 * /api/mcp-stats — lightweight read-only endpoint returning aggregated
 * Docs MCP tool usage stats from Cloudflare Workers Analytics Engine (`mcp_events`).
 *
 * Accepts an optional `?days=N` query param (1..90, default 30).
 * Cached at the Cloudflare edge for 5 minutes (s-maxage=300) so page loads
 * never consume Analytics Engine SQL read quota on every request.
 */

import { queryMcpStats } from '../../lib/mcp/analytics-sql.mjs';
import { buildApiErrorResponse } from '../../lib/agent-negotiation.mjs';

export const prerender = false;

export async function GET({ request }: { request: Request }) {
  const url = new URL(request.url);
  const daysParam = url.searchParams.get('days');
  let days: number | undefined;
  if (daysParam !== null && daysParam !== '') {
    days = Number(daysParam);
    if (!Number.isInteger(days) || days < 1 || days > 90) {
      return buildApiErrorResponse({
        status: 400,
        code: 'INVALID_QUERY_PARAM',
        error: 'Invalid "days" query parameter. Expected an integer between 1 and 90.',
        message: `Query parameter "days" must be an integer between 1 and 90 (received "${daysParam}").`,
        hint: 'Retry with e.g. GET /api/mcp-stats?days=30 or omit the days parameter for the 30-day default.',
      });
    }
  }
  const stats = await queryMcpStats({ days });

  return new Response(JSON.stringify(stats), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
    },
  });
}
