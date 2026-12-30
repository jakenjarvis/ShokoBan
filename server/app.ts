import express from 'express';
import { RELAY_DEFAULT_UPSTREAM_TIMEOUT_MS } from './zeroLogHttpServer.contract';
import { createZeroLogHttpServerBoundary } from './zeroLogHttpServerBoundary';

const MAX_RELAY_BODY_BYTES = 4 * 1024 * 1024; // Vercel 4.5MB 制限を考慮した安全上限 (4 MiB)
const DEFAULT_UPSTREAM_TIMEOUT_MS = RELAY_DEFAULT_UPSTREAM_TIMEOUT_MS;

export function createApiApp(): express.Express {
  const app = express();
  const relayBoundary = createZeroLogHttpServerBoundary();
  const allowedOrigins = relayBoundary.parseAllowedOrigins(process.env.AI_RELAY_ALLOWED_ORIGINS);

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, service: 'shokoban-relay' });
  });

  // Zero-Log CORS Relay (A-02 ZeroLogHttpServerBoundary + D-31 RelayUrlSecurityPolicy)
  // Never logs headers, API keys, prompt text, or upstream responses.
  app.post('/api/ai/relay', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    const originDecision = relayBoundary.evaluateRelayOrigin({
      originHeader: typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
      hostHeader: typeof req.headers.host === 'string' ? req.headers.host : undefined,
      allowedOrigins,
    });
    if (!originDecision.allowed) {
      const status = relayBoundary.mapErrorCodeToHttpStatus(originDecision.error.code);
      res
        .status(status)
        .json({ code: originDecision.error.code, error: originDecision.error.message });
      return;
    }
    if (originDecision.allowOriginHeader !== null) {
      res.setHeader('Access-Control-Allow-Origin', originDecision.allowOriginHeader);
      res.setHeader('Vary', 'Origin');
    }

    const rawBody = req.body as {
      readonly targetUrl?: unknown;
      readonly method?: unknown;
      readonly headers?: unknown;
      readonly body?: unknown;
      readonly timeoutMs?: unknown;
    } | null;

    if (!rawBody || typeof rawBody !== 'object') {
      res.status(400).json({ code: 'INVALID_INPUT', error: 'リクエスト本文が不正です。' });
      return;
    }

    const rawHeaders: Record<string, string> = {};
    if (rawBody.headers && typeof rawBody.headers === 'object') {
      for (const [key, value] of Object.entries(rawBody.headers as Record<string, unknown>)) {
        if (typeof value === 'string') {
          rawHeaders[key] = value;
        }
      }
    }

    const result = await relayBoundary.handleAiRelay(
      {
        targetUrl: typeof rawBody.targetUrl === 'string' ? rawBody.targetUrl : '',
        method:
          rawBody.method === 'POST' || rawBody.method === undefined
            ? 'POST'
            : ('INVALID' as 'POST'),
        headers: rawHeaders,
        body: rawBody.body ?? {},
        ...(rawBody.timeoutMs !== undefined ? { timeoutMs: rawBody.timeoutMs as number } : {}),
      },
      {
        maxBodyBytes: MAX_RELAY_BODY_BYTES,
        upstreamTimeoutMs: DEFAULT_UPSTREAM_TIMEOUT_MS,
      },
    );

    if (!result.ok) {
      const status = relayBoundary.mapErrorCodeToHttpStatus(result.error.code);
      res.status(status).json({ code: result.error.code, error: result.error.message });
      return;
    }

    res.status(result.value.status);
    res.setHeader('Content-Type', result.value.contentType);
    res.send(result.value.bodyText);
  });

  return app;
}
