import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { createHmac } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import type { Config } from './config.js';
import { digest, budget } from './rate-limit.js';
import { createPasswordResetEmailSender } from './password-reset-email.js';

export function createAuth(db: PrismaClient, config: Config) {
  const sendPasswordResetEmail = config.demo ? undefined : createPasswordResetEmailSender(config);
  return betterAuth({
    appName: 'Travessia', baseURL: config.baseURL, basePath: '/api/auth',
    secret: config.secret, database: prismaAdapter(db, { provider: 'postgresql' }),
    user: { additionalFields: {
      privacyConsent: { type: 'boolean', required: true, input: true, defaultValue: false },
      aiContentConsent: { type: 'boolean', required: true, input: true, defaultValue: false },
      consentVersion: { type: 'string', required: true, input: true, defaultValue: '2026-12-06' },
    } },
    trustedOrigins: [config.origin],
    emailAndPassword: {
      enabled: true, disableSignUp: false, autoSignIn: true,
      minPasswordLength: 8, maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      ...(sendPasswordResetEmail ? { sendResetPassword: async ({ user, url }: { user: { email: string }; url: string }) => {
        // Keep the public response independent of delivery time and SMTP failures.
        // The reset endpoint itself responds generically for existing/missing emails.
        void sendPasswordResetEmail(user.email, url).catch(() => {
          console.error('Falha ao enviar e-mail de recuperação de senha.');
        });
      } } : {}),
    },
    hooks: { before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === '/request-password-reset') {
        const email = ctx.body && typeof ctx.body === 'object' && 'email' in ctx.body ? ctx.body.email : '';
        if (typeof email === 'string' && email.trim()) {
          const emailKey = createHmac('sha256', config.secret).update(email.trim().toLowerCase()).digest('hex');
          await budget(db, `password-reset-email:${emailKey}`, 5, 15 * 60);
        }
        await budget(db, 'password-reset-global', 200, 60);
        return;
      }
      if (ctx.path !== '/sign-up/email') return;
      const raw = ctx.body && typeof ctx.body === 'object' && 'name' in ctx.body ? ctx.body.name : '';
      const name = typeof raw === 'string' ? raw.trim() : '';
      if (name.length < 2 || name.length > 80) throw APIError.from('BAD_REQUEST', { message: 'Informe seu nome.', code: 'INVALID_NAME' });
      if (!ctx.body || typeof ctx.body !== 'object' || !('privacyConsent' in ctx.body) || ctx.body.privacyConsent !== true)
        throw APIError.from('BAD_REQUEST', { message: 'Confirme o aviso de privacidade para criar a conta.', code: 'PRIVACY_CONSENT_REQUIRED' });
      if (!('aiContentConsent' in ctx.body) || typeof ctx.body.aiContentConsent !== 'boolean' ||
          !('consentVersion' in ctx.body) || ctx.body.consentVersion !== '2026-12-06')
        throw APIError.from('BAD_REQUEST', { message: 'Confirme sua escolha sobre o uso de produções por recursos de IA.', code: 'INVALID_CONSENT' });
      ctx.body.name = name;
    }) },
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24, cookieCache: { enabled: false } },
    advanced: { useSecureCookies: config.secureCookies,
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', path: '/' },
      database: { generateId: () => crypto.randomUUID() } },
    // Atomic, persistent request budgets are applied before this handler (runtime.ts).
    rateLimit: { enabled: false },
    logger: { disabled: true },
  });
}
export type Auth = ReturnType<typeof createAuth>;
