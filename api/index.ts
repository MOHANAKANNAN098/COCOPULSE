import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server.ts';

const app = createApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    const parsed = new URL(req.url, 'http://localhost');
    const rewrittenRoute = parsed.searchParams.get('__route');
    if (rewrittenRoute !== null) {
      parsed.searchParams.delete('__route');
      const remainingQuery = parsed.searchParams.toString();
      const normalizedRoute = rewrittenRoute.replace(/^\/+/, '');
      req.url = `/api/${normalizedRoute}${remainingQuery ? `?${remainingQuery}` : ''}`;
    } else if (parsed.pathname === '/api/index') {
      const remainingQuery = parsed.searchParams.toString();
      req.url = `/api${remainingQuery ? `?${remainingQuery}` : ''}`;
    }
  }

  return app(
    req as Parameters<typeof app>[0],
    res as Parameters<typeof app>[1],
  );
}
