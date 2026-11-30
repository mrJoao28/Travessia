import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { syncSmtpSettings } from '../scripts/sync-prod-smtp.mjs';

const config = {
  SMTP_HOST: 'smtp.example.invalid', SMTP_PORT: '587', SMTP_SECURE: 'false',
  SMTP_USER: 'mail-user', SMTP_PASSWORD: "pass'word\\with-specials", SMTP_FROM: 'Travessia <no-reply@example.invalid>',
};

function setupFile(contents = 'DEMO_MODE=false\nSMTP_HOST=\nDATABASE_URL=postgresql://private\n') {
  const dir = mkdtempSync(join(tmpdir(), 'travessia-smtp-'));
  const path = join(dir, '.env.docker');
  writeFileSync(path, contents, { mode: 0o600 });
  return { dir, path };
}

test('verifica SMTP antes de atualizar configuração, sem enviar e-mail', async () => {
  const { dir, path } = setupFile();
  let options;
  let verified = false;
  let closed = false;
  try {
    await syncSmtpSettings(config, {
      path,
      createTransport(value) {
        options = value;
        return { async verify() { verified = true; }, close() { closed = true; } };
      },
    });
    const output = readFileSync(path, 'utf8');
    assert.equal(verified, true);
    assert.equal(closed, true);
    assert.equal(options.port, 587);
    assert.equal(options.secure, false);
    assert.equal(options.requireTLS, true);
    assert.equal(options.auth.pass, config.SMTP_PASSWORD);
    assert.match(output, /DEMO_MODE=false/);
    assert.match(output, /DATABASE_URL=postgresql:\/\/private/);
    assert.equal((output.match(/^SMTP_HOST=/gm) ?? []).length, 1);
    assert.ok(output.includes("SMTP_PASSWORD='pass\\'word\\with-specials'"));
    assert.equal(statSync(path).mode & 0o777, 0o600);
    assert.equal(output.includes(config.SMTP_PASSWORD), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('mantém secrets existentes intactas se autenticação/conexão falhar e não expõe dados', async () => {
  const original = 'DEMO_MODE=false\nSMTP_HOST=old-host\nSMTP_PASSWORD=old-secret\n';
  const { dir, path } = setupFile(original);
  let closed = false;
  try {
    await assert.rejects(
      syncSmtpSettings(config, {
        path,
        createTransport() {
          return {
            async verify() { throw Object.assign(new Error(`failed ${config.SMTP_PASSWORD}`), { code: 'EAUTH', responseCode: 535, response: config.SMTP_USER }); },
            close() { closed = true; },
          };
        },
      }),
      error => {
        assert.match(error.message, /EAUTH, resposta: 535/);
        assert.equal(error.message.includes(config.SMTP_PASSWORD), false);
        assert.equal(error.message.includes(config.SMTP_USER), false);
        return true;
      },
    );
    assert.equal(closed, true);
    assert.equal(readFileSync(path, 'utf8'), original);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('rejeita configuração parcial ou inválida sem tentar SMTP nem alterar arquivo', async () => {
  const original = 'DEMO_MODE=false\nSMTP_HOST=\n';
  const { dir, path } = setupFile(original);
  let attempted = false;
  try {
    for (const invalid of [{ ...config, SMTP_PASSWORD: '' }, { ...config, SMTP_PORT: '70000' }, { ...config, SMTP_SECURE: 'yes' }]) {
      await assert.rejects(syncSmtpSettings(invalid, { path, createTransport() { attempted = true; } }));
      assert.equal(readFileSync(path, 'utf8'), original);
    }
    assert.equal(attempted, false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
