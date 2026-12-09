import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { addClient, connectionCount } from '../../realtime/event-bus.js';

const router = Router();

router.get('/stream', requireAuth, (req, res) => {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const remove = addClient(req.user.sub, res);
  res.write(`retry: 3000\n\n`);
  res.write(`event: ready\ndata: ${JSON.stringify({ userId: req.user.sub, connections: connectionCount() })}\n\n`);

  const heartbeat = setInterval(() => {
    if (res.writableEnded || res.destroyed) return;
    try {
      res.write(': heartbeat\n\n');
    } catch {
      // close handler cleans up
    }
  }, 25000);

  const cleanup = () => {
    clearInterval(heartbeat);
    remove();
  };
  req.on('close', cleanup);
  res.on('close', cleanup);
});

export default router;
