import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, chmodSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/sync-prod-smtp.mjs', import.meta.url));
const config = {
  SMTP_HOST: 'smtp.example.invalid', SMTP_PORT: '587', SMTP_SECURE: 'false',
  SMTP_USER: 'mail-user', SMTP_PASSWORD: "pass'word\\with-specials", SMTP_FROM: 'Travessia <no-reply@example.invalid>',
};

test('configura SMTP sem alterar outros valores e mantém o arquivo privado', () => {
  const dir = mkdtempSync(join(tmpdir(), 'travessia-smtp-'));
  const path = join(dir, '.env.docker');
  try {
    writeFileSync(path, 'DEMO_MODE=false\nSMTP_HOST=\nDATABASE_URL=postgresql://private\n', { mode: 0o600 });
    const result = spawnSync(process.execPath, [script], {
      input: JSON.stringify(config), encoding: 'utf8', env: { ...process.env, TRAVESSIA_ENV_FILE: path },
    });
    assert.equal(result.status, 0, result.stderr);
    const output = readFileSync(path, 'utf8');
    assert.match(output, /DEMO_MODE=false/);
    assert.match(output, /DATABASE_URL=postgresql:\/\/private/);
    assert.equal((output.match(/^SMTP_HOST=/gm) ?? []).length, 1);
    assert.ok(output.includes("SMTP_PASSWORD='pass\\'word\\with-specials'"));
    assert.equal(statSync(path).mode & 0o777, 0o600);
    for (const value of Object.values(config)) assert.equal(result.stdout.includes(value), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('rejeita configuração parcial ou valores inválidos sem alterar o arquivo', () => {
  const dir = mkdtempSync(join(tmpdir(), 'travessia-smtp-'));
  const path = join(dir, '.env.docker');
  try {
    const original = 'DEMO_MODE=false\nSMTP_HOST=\n';
    writeFileSync(path, original); chmodSync(path, 0o600);
    for (const invalid of [{ ...config, SMTP_PASSWORD: '' }, { ...config, SMTP_PORT: '70000' }, { ...config, SMTP_SECURE: 'yes' }]) {
      const result = spawnSync(process.execPath, [script], {
        input: JSON.stringify(invalid), encoding: 'utf8', env: { ...process.env, TRAVESSIA_ENV_FILE: path },
      });
      assert.notEqual(result.status, 0);
      assert.equal(readFileSync(path, 'utf8'), original);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
