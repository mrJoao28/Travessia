import { z } from 'zod';

// Messages and variable names are authored here; never include environment values.
export class ConfigurationError extends Error {
  readonly variables: string[];
  constructor(variables: string[], message: string) {
    super(message);
    this.name = 'ConfigurationError';
    this.variables = variables;
  }
}

function value<T>(schema: z.ZodType<T>, env: NodeJS.ProcessEnv, name: string): T {
  const parsed = schema.safeParse(env[name]);
  if (!parsed.success) throw new ConfigurationError([name], 'Variável ausente ou inválida.');
  return parsed.data;
}

export function readConfig(env: NodeJS.ProcessEnv = process.env) {
  // Validamos configurações logo na inicialização para falhar com o nome da
  // variável incorreta, sem expor seu valor ou deixar o serviço instável.
  const origin = value(z.url(), env, 'TRUSTED_WEB_ORIGIN');
  const baseURL = value(z.url(), env, 'BETTER_AUTH_URL');
  // Production images can be tested on loopback without changing NODE_ENV.
  // Public domains always require HTTPS, even when this local opt-in is set.
  const localHttp = env.ALLOW_LOCAL_HTTP === 'true' &&
    new URL(origin).protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname);
  for (const [name, address] of [['TRUSTED_WEB_ORIGIN', origin], ['BETTER_AUTH_URL', baseURL]]) {
    const url = new URL(address);
    if (url.origin !== address || !['http:', 'https:'].includes(url.protocol) ||
      (env.NODE_ENV === 'production' && url.protocol !== 'https:' && !localHttp)) {
      throw new ConfigurationError([name], 'Use somente a origem pública, sem caminho ou barra final; produção exige HTTPS.');
    }
  }
  if (origin !== baseURL) throw new ConfigurationError(['BETTER_AUTH_URL', 'TRUSTED_WEB_ORIGIN'], 'As duas variáveis devem usar a mesma origem pública do frontend.');
  const secret = value(z.string().min(32), env, 'BETTER_AUTH_SECRET');
  if (new Set(secret).size < 12) throw new ConfigurationError(['BETTER_AUTH_SECRET'], 'Use um segredo aleatório com pelo menos 32 caracteres.');
  if ((env.DEMO_MODE === 'true') !== (env.DEMO_ONLY === 'true')) throw new ConfigurationError(['DEMO_MODE', 'DEMO_ONLY'], 'Demo exige os dois indicadores de isolamento.');
  const demo = env.DEMO_MODE === 'true' && env.DEMO_ONLY === 'true';
  const databaseURL = value(z.string().url(), env, 'DATABASE_URL');
  if (!['postgres:', 'postgresql:'].includes(new URL(databaseURL).protocol)) throw new ConfigurationError(['DATABASE_URL'], 'Use uma conexão PostgreSQL.');
  const schema = new URL(databaseURL).searchParams.get('schema') ?? 'public';
  if (!/^[a-z_][a-z0-9_]*$/.test(schema) || schema === 'public') throw new ConfigurationError(['DATABASE_URL'], 'Configure um schema privado; a demonstração usa schema=travessia.');
  const aiEnabled = env.AI_ENABLED === 'true';
  const togetherApiKey = env.TOGETHER_API_KEY?.trim();
  const togetherModel = env.TOGETHER_MODEL?.trim();
  if (aiEnabled && (!togetherApiKey || !togetherModel)) throw new ConfigurationError(['TOGETHER_API_KEY', 'TOGETHER_MODEL'], 'Together não configurado.');
  if (aiEnabled && !demo && env.GEMINI_PUBLIC_USE_APPROVED !== 'true') throw new ConfigurationError(['GEMINI_PUBLIC_USE_APPROVED'], 'Validar termos e público antes de ativar IA.');
  const smtpHost = env.SMTP_HOST?.trim() ?? '';
  const smtpUser = env.SMTP_USER?.trim() ?? '';
  const smtpPassword = env.SMTP_PASSWORD ?? '';
  const smtpFrom = env.SMTP_FROM?.trim() ?? '';
  const smtpValuesPresent = [smtpHost, smtpUser, smtpPassword, smtpFrom].some(Boolean);
  if (smtpValuesPresent && (!smtpHost || !smtpFrom || Boolean(smtpUser) !== Boolean(smtpPassword))) {
    throw new ConfigurationError(['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'], 'Configure host e remetente; usuário e senha devem ser informados juntos.');
  }
  const smtpPort = value(z.coerce.number().int().min(1).max(65535), { SMTP_PORT: env.SMTP_PORT ?? '587' }, 'SMTP_PORT');
  if (env.SMTP_SECURE !== undefined && !['true', 'false'].includes(env.SMTP_SECURE)) {
    throw new ConfigurationError(['SMTP_SECURE'], 'Use true ou false.');
  }
  const smtp = smtpHost && smtpFrom ? { host: smtpHost, port: smtpPort,
    secure: env.SMTP_SECURE === 'true', user: smtpUser || undefined,
    password: smtpPassword || undefined, from: smtpFrom } : undefined;
  const portName = env.PORT === undefined ? 'API_PORT' : 'PORT';
  const port = value(z.coerce.number().int().min(0).max(65535), { [portName]: env[portName] ?? '3001' }, portName);
  return { origin, baseURL, secret, demo, aiEnabled, model: togetherModel ?? 'disabled',
    togetherApiKey, production: env.NODE_ENV === 'production',
    secureCookies: new URL(origin).protocol === 'https:',
    smtp,
    storageURL: env.SUPABASE_URL, storageKey: env.SUPABASE_STORAGE_SECRET,
    port };
}
export type Config = ReturnType<typeof readConfig>;
