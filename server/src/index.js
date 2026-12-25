import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import morgan from 'morgan';
import { config } from './config.js';
import { pingDb } from './db.js';
import authRoutes from './modules/auth/auth.routes.js';
import cvRoutes from './modules/cv/cv.routes.js';
import jobsRoutes from './modules/jobs/jobs.routes.js';
import applicationsRoutes from './modules/applications/applications.routes.js';
import profileRoutes from './modules/profile/profile.routes.js';
import locationsRoutes from './modules/locations/locations.routes.js';
import companiesRoutes from './modules/companies/companies.routes.js';
import researchRoutes from './modules/research/research.routes.js';
import messagesRoutes from './modules/messages/messages.routes.js';
import notificationsRoutes from './modules/notifications/notifications.routes.js';
import adminRoutes from './modules/admin/admin.routes.js';
import analyticsRoutes from './modules/analytics/analytics.routes.js';
import eventsRoutes from './modules/events/events.routes.js';
import aiRoutes from './modules/ai/ai.routes.js';
import { googleCallbackRouter, meetApiRouter } from './modules/meet/meet.routes.js';
import { errorHandler, notFound } from './middleware/error.js';
import { getWsdlXml, startSoapServer } from './soap/cv-soap-server.js';
import { startGrpcServer } from './grpc/cv-grpc-server.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(cors({ origin: config.corsOrigin.includes('*') ? true : config.corsOrigin }));
app.use('/uploads/profile', express.static(path.resolve(here, '../uploads/profile')));
app.use('/uploads/company', express.static(path.resolve(here, '../uploads/company')));
app.use(express.json({ limit: '1mb' }));
app.use(morgan('dev'));

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'employment-platform-api',
    time: new Date().toISOString()
  });
});

app.get('/health/db', async (req, res) => {
  try {
    const row = await pingDb();
    res.json({ status: 'ok', db: row });
  } catch (error) {
    res.status(503).json({
      status: 'error',
      code: 'DB_UNAVAILABLE',
      message: error.message
    });
  }
});

app.get('/api/soap/wsdl', (req, res) => {
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.send(getWsdlXml());
});

app.use('/auth', googleCallbackRouter);
app.use('/api/auth', authRoutes);
app.use('/api/cvs', cvRoutes);
app.use('/api/jobs', jobsRoutes);
app.use('/api/applications', applicationsRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/locations', locationsRoutes);
app.use('/api/companies', companiesRoutes);
app.use('/api/research', researchRoutes);
app.use('/api/conversations', messagesRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/meet', meetApiRouter);
app.use('/api/events', eventsRoutes);
app.use('/api/ai', aiRoutes);

const webDistDir = path.resolve(here, '../../web/dist');
if (fs.existsSync(path.join(webDistDir, 'index.html'))) {
  app.use(express.static(webDistDir));
  app.get('*', (req, res, next) => {
    if (
      req.path.startsWith('/api') ||
      req.path.startsWith('/auth') ||
      req.path.startsWith('/uploads') ||
      req.path.startsWith('/health')
    ) {
      return next();
    }
    return res.sendFile(path.join(webDistDir, 'index.html'));
  });
}

app.use(notFound);
app.use(errorHandler);

async function main() {
  const soapServer = await startSoapServer(config.soap.port);
  const grpcServer = await startGrpcServer(config.grpc.port);

  const server = app.listen(config.port, () => {
    console.log(`API listening on http://localhost:${config.port} (and http://127.0.0.1:${config.port})`);
    console.log(`SOAP listening on ${config.soap.url}`);
    console.log(`gRPC listening on ${config.grpc.url}`);
  });

  process.on('SIGINT', () => {
    server.close();
    soapServer.close();
    grpcServer.tryShutdown(() => process.exit(0));
  });
}

main().catch((error) => {
  console.error('Failed to start services:', error);
  process.exit(1);
});
