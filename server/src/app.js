import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { TARGETS } from '../../shared/eyes.js';
import { createRateLimiter } from './ratelimit.js';
import { ChatError, parseChatBody, runChat, friendly, UUID_V4 } from './chat.js';
import * as db from './db.js';

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  'frame-src https://eyes.nasa.gov',
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(here, '../../client/dist');

function errorBody(code) {
  return { error: code, reply_text: friendly(code) };
}

export function createApp({ anthropic, model, mongoEnabled = false, rateLimit, distDir = DIST, logRequests = true } = {}) {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': CSP,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
    next();
  });

  // One log line per chat request. Never includes message text.
  app.use('/api/chat', (req, res, next) => {
    const t0 = Date.now();
    res.on('finish', () => {
      if (!logRequests) return;
      const l = res.locals.log ?? {};
      console.log(
        `[chat] status=${res.statusCode} ms=${Date.now() - t0} model=${l.model ?? model ?? '-'} target=${l.target ?? '-'} in=${l.input ?? 0} out=${l.output ?? 0}${l.error ? ` error=${l.error}` : ''}${l.limited ? ' limited' : ''}`,
      );
    });
    next();
  });

  const limiter = createRateLimiter(rateLimit);
  app.locals.stop = limiter.stop;

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, model, mongo: Boolean(mongoEnabled), targets: TARGETS.length });
  });

  app.post(
    '/api/chat',
    // Count every attempt (even malformed ones) before doing any work.
    limiter.middleware((req, res) => {
      res.locals.log = { limited: true };
      res.status(429).json(errorBody('rate_limited'));
    }),
    express.json({ limit: '16kb' }),
    async (req, res) => {
      const log = (res.locals.log = { model, target: null, input: 0, output: 0 });
      try {
        const parsed = parseChatBody(req.body);
        const result = await runChat({ anthropic, model, parsed });
        log.target = result.scene?.target ?? null;
        log.input = result.usage.input;
        log.output = result.usage.output;
        const { usage, ...body } = result;
        res.json(body);

        if (mongoEnabled && parsed.clientId) {
          const userMsg = parsed.messages[parsed.messages.length - 1].content;
          const saved = [
            { role: 'user', content: userMsg },
            {
              role: 'assistant',
              content: body.reply_text.slice(0, 2000),
              ...(body.scene ? { sceneLabel: body.scene.display_name, sceneUrl: body.scene.url } : {}),
            },
          ];
          db.appendMessages(parsed.clientId, saved).catch(() => console.error('[mongo] save failed'));
        }
      } catch (err) {
        const e = err instanceof ChatError ? err : new ChatError(502, 'upstream_error');
        log.error = e.code;
        res.status(e.status).json(errorBody(e.code));
      }
    },
  );

  const validId = (req, res) => {
    if (UUID_V4.test(req.params.clientId)) return true;
    res.status(400).json(errorBody('invalid_request'));
    return false;
  };

  app.get('/api/history/:clientId', async (req, res) => {
    if (!validId(req, res)) return;
    if (!mongoEnabled) return res.json({ messages: [] });
    try {
      res.json({ messages: await db.getMessages(req.params.clientId.toLowerCase()) });
    } catch {
      res.json({ messages: [] });
    }
  });

  app.delete('/api/history/:clientId', async (req, res) => {
    if (!validId(req, res)) return;
    if (mongoEnabled) await db.clearMessages(req.params.clientId.toLowerCase()).catch(() => {});
    res.json({ ok: true });
  });

  app.all('/api/{*splat}', (req, res) => res.status(404).json({ error: 'not_found', reply_text: 'Not found.' }));

  // Static client (production build) with SPA fallback.
  if (fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders(res, file) {
          if (file.includes(`${path.sep}assets${path.sep}`)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
          else res.set('Cache-Control', 'no-cache');
        },
      }),
    );
    app.get('/{*splat}', (req, res) => {
      res.set('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const tooBig = err?.type === 'entity.too.large';
    const code = tooBig ? 'message_too_long' : 'invalid_request';
    res.status(400).json(errorBody(code));
  });

  return app;
}
