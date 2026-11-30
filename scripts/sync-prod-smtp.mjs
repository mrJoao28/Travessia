import { readFileSync, writeFileSync, statSync, chmodSync } from 'node:fs';

const settings = JSON.parse(readFileSync(0, 'utf8'));
const keys = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'];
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

const path = process.env.TRAVESSIA_ENV_FILE ?? '/run/travessia.env';
const original = readFileSync(path, 'utf8');
const mode = statSync(path).mode & 0o777;
const remaining = original.split(/\r?\n/).filter(line => !keys.some(key => line.startsWith(`${key}=`)));
while (remaining.length && remaining.at(-1) === '') remaining.pop();
const quote = value => `'${value.replaceAll("'", "\\'")}'`;
const updated = [...remaining, ...keys.map(key => `${key}=${quote(settings[key])}`), ''].join('\n');
writeFileSync(path, updated, { mode });
chmodSync(path, mode);
console.log('Configuração SMTP atualizada no ambiente privado do servidor.');
