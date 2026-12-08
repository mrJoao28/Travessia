import { PDF_EDIT_BODY_BYTES, PDF_UPLOAD_BODY_BYTES } from './material-limits.js';
import 'reflect-metadata';
import { MaterialService } from './materials.js';
import { randomUUID } from 'node:crypto';
import { HttpException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { PrismaClient } from '@prisma/client';
import { fromNodeHeaders, toNodeHandler } from 'better-auth/node';
import type { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import expressParser from 'express';
import { ZodError } from 'zod';
import { AppModule, type ProductRuntime } from './app.module.js';
import { createAuth } from './auth.js';
import { routes, type Operation } from './contracts.js';
import type { Config } from './config.js';
import { fail, missing } from './errors.js';
import { ProductService } from './product.service.js';
import { budget, digest } from './rate-limit.js';
import type { DraftProvider } from './ai.js';
import { subscribeDraft, subscribeMaterial } from './draft-events.js';


async function readMultipart(req: Request, limit: number) {
  const type = req.headers['content-type'] ?? '';
  const boundary = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(type)?.[1] ?? /boundary=(?:"([^"]+)"|([^;]+))/i.exec(type)?.[2];
  if (!boundary) return fail(400, 'INVALID_MULTIPART', 'Envie um formulário multipart válido.');
  const chunks: Buffer[] = []; let size = 0;
  for await (const chunk of req) { const value = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk); size += value.length; if (size > limit) return fail(413, 'BODY_TOO_LARGE', 'Conteúdo muito grande.'); chunks.push(value); }
  const body = Buffer.concat(chunks); const delimiter = Buffer.from(`--${boundary}`);
  const fields: Record<string,string> = {}; let file: Buffer | null = null;
  for (const part of body.toString('binary').split(delimiter.toString('binary'))) {
    const start = part.indexOf('\r\n\r\n'); if (start < 0) continue;
    const headers = part.slice(0,start); let value = part.slice(start+4);
    if (value.endsWith('\r\n')) value = value.slice(0,-2);
    const name = /name="([^"]+)"/i.exec(headers)?.[1]; if (!name) continue;
    const filename = /filename="([^"]*)"/i.exec(headers)?.[1];
    if (filename !== undefined) file = Buffer.from(value, 'binary'); else fields[name] = value;
  }
  if (!file) return fail(400, 'INVALID_MULTIPART', 'Anexe um PDF válido.');
  return { fields, file };
}

function requestBodyLimit({ path, method }: Request) {
  if (method === 'POST' && /^\/v1\/(?:missions|activities)\/[^/]+\/material-sources(?:\/multipart)?\/?$/.test(path)) return PDF_UPLOAD_BODY_BYTES;
  if (method === 'PATCH' && /^\/v1\/(?:missions|activities)\/[^/]+\/material-adaptations\/[^/]+\/?$/.test(path)) return PDF_EDIT_BODY_BYTES;
  if (['POST', 'PATCH'].includes(method) && /^\/v1\/(?:missions|activities)\/[^/]+\/(?:strategy-plans(?:\/[^/]+)?|submissions)\/?$/.test(path)) return 2 * 1024 * 1024;
  return 64 * 1024;
}

export async function createApplication(db: PrismaClient, config: Config, provider?: DraftProvider) {
  // Este ponto conecta autenticação, validação HTTP e serviços de domínio.
  // Cada rota descrita no contrato vira um padrão de URL usado pelo dispatcher.
  const runtime: ProductRuntime = { handle: async () => { throw new Error('Runtime not initialized'); } };
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(runtime), { bodyParser: false, logger: false, abortOnError: false });
  const express = app.getHttpAdapter().getInstance();
  const auth = createAuth(db, config);
  const service = new ProductService(db, config, provider);
  const mapped = Object.entries(routes).map(([name, route]) => ({ name: name as Operation, route,
    names: Array.from(route.path.matchAll(/\{(\w+)\}/g), m => m[1]), regexes: [route.path, route.path.replaceAll('/activities', '/missions')].map(path => new RegExp('^' + path.replace(/\{\w+\}/g, '([^/]+)') + '/?$')) }));
  function respondError(error: unknown, _req: Request, res: Response) {
    const status = error instanceof HttpException ? error.getStatus() : error instanceof ZodError ? 400 : 500;
    const payload = error instanceof HttpException ? error.getResponse() : null;
    res.status(status).json({ ...(payload && typeof payload === 'object' ? payload : { code: status === 400 ? 'INVALID_INPUT' : 'INTERNAL_ERROR', message: status === 400 ? 'Confira os campos informados.' : 'Não foi possível concluir a operação.' }), requestId: res.locals.requestId });
  }
  app.use(helmet());
  express.get('/v1/activities/:id/material-events', async (req: Request, res: Response) => {
    try {
      const activityId = typeof req.params.id === 'string' ? req.params.id : req.params.id?.[0] ?? '';
      const versionId = typeof req.query.versionId === 'string' ? req.query.versionId : '';
      if (!versionId) return missing();
      const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
      if (!session) return fail(401, 'UNAUTHENTICATED', 'Entre novamente para continuar.');
      await service.execute('materialSources', session.user.id, { id: activityId }, {}, { versionId });
      res.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.flushHeaders?.();
      const unsubscribe = subscribeMaterial(versionId, res);
      // The material worker runs in a separate process. Reconcile its persisted state
      // while a viewer is connected, and emit only when the state actually changes.
      let lastState = '';
      let checking = false;
      const check = async () => {
        if (checking || res.writableEnded) return;
        checking = true;
        try {
          const [sources, adaptations] = await Promise.all([
            service.execute('materialSources', session.user.id, { id: activityId }, {}, { versionId }),
            service.execute('materialAdaptations', session.user.id, { id: activityId }, {}, { versionId }),
          ]);
          const state = JSON.stringify([sources, adaptations]);
          if (lastState && state !== lastState) res.write('event: material\\ndata: {}\\n\\n'.replaceAll('\\n', '\n'));
          lastState = state;
        } catch { res.end(); }
        finally { checking = false; }
      };
      void check();
      const reconciliation = setInterval(() => { void check(); }, 5000);
      const heartbeat = setInterval(() => { try { res.write(': heartbeat\n\n'); } catch {} }, 30000);
      req.on('close', () => { clearInterval(reconciliation); clearInterval(heartbeat); unsubscribe(); });
    } catch (error) { respondError(error, req, res); }
  });
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.locals.requestId = randomUUID(); res.setHeader('X-Request-Id', res.locals.requestId); res.setHeader('Cache-Control', 'no-store');
    try {
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin !== config.origin) fail(403, 'INVALID_ORIGIN', 'Origem não autorizada.');
      if (!['GET', 'HEAD', 'OPTIONS', 'DELETE'].includes(req.method) && !req.is('application/json') && !(/^\/v1\/activities\/[^/]+\/material-sources\/multipart\/?$/.test(req.path) && req.is('multipart/form-data'))) fail(415, 'JSON_REQUIRED', 'Envie dados em JSON.');
      const limit = requestBodyLimit(req);
      if (Number(req.headers['content-length'] ?? 0) > limit) fail(413, 'BODY_TOO_LARGE', 'Conteúdo muito grande.');
      // The auth handler consumes the raw stream. Require a bounded length there;
      // the frontend proxy must buffer its small JSON body instead of streaming it.
      if (req.path.startsWith('/api/auth/') && req.method === 'POST' && (!req.headers['content-length'] || req.headers['transfer-encoding'])) {
        fail(411, 'LENGTH_REQUIRED', 'Envie JSON com tamanho definido.');
      }
      next();
    } catch (error) { respondError(error, req, res); }
  });
  express.all('/api/auth/{*path}', async (req: Request, res: Response) => {
    try {
      const resetCallback = /^\/api\/auth\/reset-password\/[A-Za-z0-9_-]{12,128}$/.test(req.path);
      const authPaths = ['/api/auth/sign-in/email', '/api/auth/sign-up/email', '/api/auth/request-password-reset', '/api/auth/reset-password', '/api/auth/get-session', '/api/auth/sign-out'];
      if (!authPaths.includes(req.path) && !resetCallback) return missing();
      if ((req.path === '/api/auth/get-session' || resetCallback) ? req.method !== 'GET' : req.method !== 'POST') return missing();
      if (req.path === '/api/auth/request-password-reset' && (config.demo || !config.smtp)) {
        return fail(503, 'EMAIL_UNAVAILABLE', 'A recuperação por e-mail não está habilitada neste ambiente.');
      }
      if (req.path === '/api/auth/sign-in/email' || req.path === '/api/auth/sign-up/email') {
        const scope = req.path === '/api/auth/sign-up/email' ? 'signup' : 'login';
        await budget(db, `${scope}-ip:${digest(config.secret + (req.socket.remoteAddress ?? 'unknown'))}`, scope === 'signup' ? 10 : 20, 60);
        await budget(db, `${scope}-global`, scope === 'signup' ? 30 : 200, 60);
      }
      await toNodeHandler(auth)(req, res);
    } catch (error) { respondError(error, req, res); }
  });
  express.post('/v1/activities/:id/material-sources/multipart', async (req: Request, res: Response) => {
    try {
      if (req.headers.origin !== config.origin) return fail(403, 'INVALID_ORIGIN', 'Origem não autorizada.');
      const activityId = typeof req.params.id === 'string' ? req.params.id : req.params.id?.[0] ?? '';
      const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
      if (!session) return fail(401, 'UNAUTHENTICATED', 'Entre novamente para continuar.');
      const parsed = await readMultipart(req, PDF_UPLOAD_BODY_BYTES);
      const result = await service.execute('uploadMaterialSource', session.user.id, { id: activityId }, {
        versionId: parsed.fields.versionId ?? '', title: parsed.fields.title ?? '', downloadAllowed: parsed.fields.downloadAllowed === 'true',
        requestKey: parsed.fields.requestKey ?? '', fileBytes: parsed.file,
      }, {});
      res.status(200).json(result);
    } catch (error) { respondError(error, req, res); }
  });
  express.get('/v1/submissions/:id/events', async (req: Request, res: Response) => {
    try {
      const submissionId = typeof req.params.id === 'string' ? req.params.id : req.params.id?.[0] ?? '';
      const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
      if (!session) return fail(401, 'UNAUTHENTICATED', 'Entre novamente para continuar.');
      await service.execute('submission', session.user.id, { id: submissionId }, {}, {});
      res.status(200).set({
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-store',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.flushHeaders?.();
      const unsubscribe = subscribeDraft(submissionId, res);
      const heartbeat = setInterval(() => { try { res.write(': heartbeat\n\n'); } catch {} }, 30000);
      req.on('close', () => { clearInterval(heartbeat); unsubscribe(); });
    } catch (error) { respondError(error, req, res); }
  });
  app.use((req: Request, res: Response, next: NextFunction) => {
    expressParser.json({ limit: requestBodyLimit(req) })(req, res, next);
  });
  runtime.handle = async (req, res) => {
    try {
      // O contrato valida método, parâmetros, corpo, consulta e resposta; rotas
      // privadas também exigem uma sessão ativa antes de chegar ao serviço.
      const match = mapped.find(m => (m.route.method.toUpperCase() === req.method || m.name === 'materialAsset' && req.method === 'HEAD' && m.route.method.toUpperCase() === 'GET') && m.regexes.some(regex => regex.test(req.path)));
      if (!match) return missing();
      const values = match.regexes.find(regex => regex.test(req.path))!.exec(req.path)!;
      const params = Object.fromEntries(match.names.map((name, i) => [name, decodeURIComponent(values[i + 1])]));
      if (Object.values(params).some(value => value.length > 100)) return missing();
      let userId = '';
      if (!('public' in match.route && match.route.public === true)) {
        const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
        if (!session) return fail(401, 'UNAUTHENTICATED', 'Entre novamente para continuar.');
        userId = session.user.id;
        // Full browser integration runs in NODE_ENV=test and exercises many real routes
        // in one minute; keep production's stricter user budget unchanged.
        await budget(db, `api:${userId}`, process.env.NODE_ENV === 'test' ? 10000 : 300, 60);
      }
      const body = match.route.body.parse(req.body ?? {});
      const query = match.route.query.parse(req.query);
      if (match.name === 'materialAsset') {
        const asset = await new MaterialService(db, config).asset(userId, params);
        res.type(asset.mime); res.setHeader('Content-Disposition', `${asset.disposition ?? ((asset.mime === 'image/png' || asset.mime === 'audio/mpeg' || asset.mime === 'application/pdf') ? 'inline' : 'attachment')}; filename="${asset.name}"`);
        await new Promise<void>((resolve, reject) => res.sendFile(asset.path, error => error ? reject(new HttpException({ code: 'ASSET_UNAVAILABLE', message: 'Arquivo indisponível.' }, 404)) : resolve())); return;
      }
      const result = await service.execute(match.name, userId, params, body, query);
      const checked = match.route.response.safeParse(JSON.parse(JSON.stringify(result)));
      if (!checked.success) throw new Error('Response contract mismatch');
      res.status(200).json(checked.data);
    } catch (error) { respondError(error, req, res); }
  };
  app.use((error: unknown, req: Request, res: Response, _next: NextFunction) => {
    const tooLarge = error && typeof error === 'object' && 'type' in error && error.type === 'entity.too.large';
    respondError(tooLarge ? new HttpException({ code: 'BODY_TOO_LARGE', message: 'Conteúdo muito grande.' }, 413) :
      error instanceof SyntaxError ? new HttpException({ code: 'INVALID_JSON', message: 'JSON inválido.' }, 400) : error, req, res);
  });
  return { app, auth, service };
}
