import { readFile } from 'node:fs/promises';
import { togetherDraftProvider, togetherSupportProvider } from './ai.js';
import type { Config } from './config.js';
import { missionInput, supportDraft } from './contracts.js';
import { aiFailure } from './ai-errors.js';
import { materialDocument } from './material-contracts.js';
import { materialProvider } from './material-provider.js';
import { togetherReachable } from './together-chat.js';

async function main() {
  const togetherApiKey = process.env.TOGETHER_API_KEY?.trim();
  const model = process.env.TOGETHER_MODEL?.trim();
  if (!togetherApiKey || !model) {
    console.error('Preencha TOGETHER_API_KEY e TOGETHER_MODEL no ambiente privado.');
    process.exitCode = 1;
    return;
  }
  const config = { togetherApiKey, model } satisfies Pick<Config, 'togetherApiKey' | 'model'>;
  let stage = 'configuração';
  try {
    await togetherReachable(config, AbortSignal.timeout(10_000));
    console.log('Chave e modelo acessíveis.');
    if (!process.argv.includes('--smoke')) return;

    const objectives = ['Comparar duas rotas fictícias usando distâncias e justificar uma escolha.'];
    const materials = [{ title: 'Rotas fictícias', text: 'Rota A: 180 m e dois degraus. Rota B: 240 m e caixas em parte da passagem. Rota C: 310 m, sem degraus observados e com placas pequenas.' }];
    stage = 'missão';
    const mission = await togetherDraftProvider(config)({ objectives, materials }, AbortSignal.timeout(180_000));
    missionInput.parse(mission.draft);
    console.log('Missão: rascunho válido.');

    stage = 'apoio';
    const support = supportDraft.parse(await togetherSupportProvider(config)({
      objectives, materials, step: { title: 'Comparar rotas', instructions: 'Use as duas distâncias.' },
      strategies: [{ id: 'step-checklist', title: 'Checklist', guidance: 'Divida a atividade em passos verificáveis.' }],
    }, AbortSignal.timeout(180_000)));
    if (support.items.length !== 1 || support.items[0].strategyId !== 'step-checklist') throw new Error('Unexpected strategy');
    console.log('Apoio: estratégia solicitada retornada.');

    stage = 'material';
    const image = await readFile(new URL('../../web/public/preview/campus-page-1.png', import.meta.url));
    const original = materials[0].text;
    const material = await materialProvider(config)({
      objectives, supports: ['Descreva informações visuais úteis da página.'], descriptionsOnly: true,
      pages: [{ page: 1, text: original, image }],
    }, AbortSignal.timeout(180_000));
    const [page] = materialDocument.parse(material.document);
    if (page.page !== 1 || page.text !== original || !page.description.trim()) throw new Error('Invalid material');
    console.log('Material: página identificada, texto preservado e descrição preenchida.');
  } catch (error) {
    const failure = aiFailure(error);
    console.error(`Falha em ${stage} (${failure.code}). ${failure.message}`);
    process.exitCode = 1;
  }
}

void main();