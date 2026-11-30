import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workflow = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8');

test('checkout do SHA de produção acontece antes de sincronizar o SMTP e publicar', () => {
  const checkout = workflow.indexOf('checkout="set -euo pipefail; cd');
  const syncAndDeploy = workflow.indexOf('bash scripts/sync-prod-smtp.sh; bash scripts/deploy-prod.sh');
  assert.notEqual(checkout, -1);
  assert.notEqual(syncAndDeploy, -1);
  assert.ok(checkout < syncAndDeploy, 'o servidor precisa trocar para o SHA novo antes de chamar o script SMTP');
  assert.ok(workflow.includes('"$checkout; bash scripts/sync-prod-smtp.sh; bash scripts/deploy-prod.sh"'));
  assert.ok(workflow.includes('git diff --quiet HEAD -- scripts/sync-prod-smtp.sh'));
  assert.ok(workflow.includes('cp -p scripts/sync-prod-smtp.sh'));
  assert.ok(workflow.includes('git reset HEAD -- scripts/sync-prod-smtp.sh; git checkout -- scripts/sync-prod-smtp.sh'));
  assert.ok(workflow.includes('preservada em backup fora do repositório'));
  assert.ok(workflow.includes('sync-prod-smtp.sh-$DEPLOY_SHA-'), 'o SHA precisa ser expandido no runner antes do comando SSH');
});
