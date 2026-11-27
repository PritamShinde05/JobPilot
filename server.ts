import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import fs from 'fs';
import { db, initDatabase } from './server/db.ts';
import { requestIdMiddleware } from './server/security.ts';
import { createApiRouter } from './server/routes.ts';
import { runSourceIngestion } from './server/ingestion.ts';

async function runScheduledIngestionCycle() {
  try {
    const activeSources = db
      .prepare(`SELECT id, user_id FROM sources WHERE status = 'ok' AND route = 'ats'`)
      .all() as Array<{ id: string; user_id: string }>;
    for (const s of activeSources) {
      await runSourceIngestion(s.user_id, s.id).catch(() => {});
    }
  } catch {
    // Non-fatal background scheduler error
  }
}

async function startServer() {
  initDatabase();

  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(requestIdMiddleware);
  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));

  // Mount /api/v1 REST API
  app.use('/api/v1', createApiRouter());

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'jobpilot-api', timestamp: new Date().toISOString() });
  });

  // Clean JSON 404 for unknown API paths
  app.use('/api', (_req, res) => {
    res.status(404).json({ code: 'NOT_FOUND', message: 'API endpoint not found.' });
  });

  // Clean JSON error handler (e.g. malformed JSON bodies)
  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = err?.status || err?.statusCode || 500;
    res.status(status).json({
      code: err?.type === 'entity.parse.failed' ? 'INVALID_JSON' : 'SERVER_ERROR',
      message: err?.message || 'Unexpected server error.',
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    app.get('*', async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) return next();
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        let html = fs.readFileSync(indexPath, 'utf-8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`JobPilot server running on http://0.0.0.0:${PORT}`);
  });

  // PRD Section 9.5: Scheduled ATS Ingestion every 3 hours
  const THREE_HOURS_MS = 3 * 60 * 60 * 1000;
  const schedulerTimer = setInterval(() => {
    void runScheduledIngestionCycle();
  }, THREE_HOURS_MS);

  const shutdown = () => {
    clearInterval(schedulerTimer);
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start JobPilot server:', err);
  process.exit(1);
});
