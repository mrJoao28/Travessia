import { readFileSync, writeFileSync, statSync, chmodSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const keys = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'];

export async function syncSmtpSettings(settings, { path = process.env.TRAVESSIA_ENV_FILE ?? '/run/travessia.env', createTransport } = {}) {
  if (!settings || typeof settings !== 'object' || keys.some(key => typeof settings[key] !== 'string' || !settings[key].trim())) {
    throw new Error('A configuração SMTP precisa conter os seis campos obrigatórios.');
  }
  if (!/^\d{1,5}$/.test(settings.SMTP_PORT) || Number(settings.SMTP_PORT) < 1 || Number(settings.SMTP_PORT) > 65535) {
    throw new Error('SMTP_PORT precisa ser uma porta válida.');
  }
  if (!['true', 'false'].includes(settings.SMTP_SECURE)) {
    throw new Error('SMTP_SECURE precisa ser true ou false.');
  }
  if (keys.some(key => /[\r\n]/.test(settings[key]))) {
    throw new Error('Os campos SMTP não podem conter quebras de linha.');
  }
  if (typeof createTransport !== 'function') {
    throw new Error('A verificação SMTP não foi configurada.');
  }

  const transporter = createTransport({
    host: settings.SMTP_HOST,
    port: Number(settings.SMTP_PORT),
    secure: settings.SMTP_SECURE === 'true',
    requireTLS: settings.SMTP_SECURE !== 'true',
    auth: { user: settings.SMTP_USER, pass: settings.SMTP_PASSWORD },
  });
  try {
    await transporter.verify();
  } catch (error) {
    const code = typeof error?.code === 'string' && /^[A-Z][A-Z0-9_]{0,30}$/.test(error.code) ? error.code : 'SMTP_ERROR';
    const responseCode = Number.isInteger(error?.responseCode) && error.responseCode >= 400 && error.responseCode <= 599
      ? error.responseCode : undefined;
    const diagnostic = [code, responseCode].filter(Boolean).join(', resposta: ');
    throw new Error(`A verificação SMTP falhou (${diagnostic}). As secrets não foram alteradas.`);
  } finally {
    transporter.close?.();
  }

  const original = readFileSync(path, 'utf8');
  const mode = statSync(path).mode & 0o777;
  const remaining = original.split(/\r?\n/).filter(line => !keys.some(key => line.startsWith(`${key}=`)));
  while (remaining.length && remaining.at(-1) === '') remaining.pop();
  const quote = value => `'${value.replaceAll("'", "\\'")}'`;
  const updated = [...remaining, ...keys.map(key => `${key}=${quote(settings[key])}`), ''].join('\n');
  writeFileSync(path, updated, { mode });
  chmodSync(path, mode);
}

async function main() {
  const settings = JSON.parse(readFileSync(0, 'utf8'));
  // This script runs inside the API image, whose Nodemailer package is installed in the API workspace.
  const require = createRequire('/app/apps/api/package.json');
  const { createTransport } = require('nodemailer');
  await syncSmtpSettings(settings, { createTransport });
  console.log('Conexão e autenticação SMTP verificadas; configuração atualizada no ambiente privado. Nenhum e-mail foi enviado.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
