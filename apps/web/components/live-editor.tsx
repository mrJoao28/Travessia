"use client";
import { PDF_MAX_BYTES, PDF_MAX_MB, PDF_MAX_PAGES } from "../lib/material-limits";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { TeacherSteps, useTeacherDraftGuard } from "./teacher-steps";
import { MissionSupportsEditor } from "./live-strategies";
import { SupportGenerator } from "./support-generator";
import { GroupManager } from "./group-manager";
import { ActivityInteractionEditor } from "./activity-interaction-editor";
import { defaultInteraction, interactionLabels, interactionSummary, type ActivityInteraction } from "../lib/activity-interactions";
import { TeacherNeedsNotice } from "./teacher-needs-notice";
import { OperationStatus } from "./operation-status";
import {
  api,
  errorMessage,
  type ApiBody,
  type ApiResponse,
} from "../lib/product-client";

type PersistedInput = ApiBody<"createMission">;
type Input = Omit<PersistedInput, "steps"> & { steps: Array<Omit<PersistedInput["steps"][number], "maxPoints"> & { maxPoints: number | null }> };
type Version = NonNullable<ApiResponse<"mission">["draftVersion"]>;
type CarriedSource = ApiResponse<"materialSources">["items"][number];
function editable(version: Version): Input {
  return {
    title: version.title,
    description: version.description,
    objectives: version.objectives,
    criteria: version.criteria,
    dueAt: version.dueAt,
    workMode: version.workMode,
    studentsCanFormTeams: version.studentsCanFormTeams,
    steps: version.steps.map((step) => ({
      title: step.title,
      instructions: step.instructions,
      example: step.example,
      ...(step.interaction ? { interaction: step.interaction } : {}),
      dueAt: step.dueAt,
      maxPoints: step.maxPoints,
    })),
    materials: version.materials.map((material) => ({
      title: material.title,
      text: material.text,
    })),
  };
}
function restorePdfSelection(field: HTMLInputElement, file: File | null) {
  // O navegador limpa o input de arquivo quando a etapa troca; restauramos a
  // seleção pendente para o professor não precisar escolher o PDF novamente.
  const selection = new DataTransfer();
  if (file) selection.items.add(file);
  field.files = selection.files;
}
const empty: Input = {
  title: "",
  description: "",
  objectives: [""],
  criteria: [""],
  dueAt: null,
  workMode: "individual",
  studentsCanFormTeams: false,
  steps: [{ title: "", instructions: "", example: "", maxPoints: null }],
  materials: [],
};

export function LiveEditor({
  id,
  classroomId,
  classroomNames,
}: {
  id?: string;
  classroomId?: string;
  classroomNames?: Record<string, string>;
}) {
  const [stage, setStage] = useState(0);
  const [supportsDirty,setSupportsDirty]=useState(false);
  const [pendingPdf, setPendingPdf] = useState<File | null>(null);
  const [pendingPdfDownloadAllowed, setPendingPdfDownloadAllowed] = useState(false);
  const pdfField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (pdfField.current) restorePdfSelection(pdfField.current, pendingPdf);
  }, [stage, pendingPdf]);
  const [published, setPublished] = useState(false);
  const stageTitle = useRef<HTMLHeadingElement>(null);
  const invalidField = useRef<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null>(null);
  useEffect(() => {
    // Ao mudar de etapa, o foco vai para o primeiro campo inválido ou para o
    // título da nova etapa, mantendo o fluxo claro para teclado e leitor de tela.
    if (invalidField.current) { invalidField.current.focus(); invalidField.current.reportValidity(); invalidField.current = null; }
    else stageTitle.current?.focus();
  }, [stage]);
  const [mission, setMission] = useState<ApiResponse<"mission"> | null>(null);
  const [input, setInput] = useState<Input>(empty);
  const [loading, setLoading] = useState(!!id);
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [carrySources, setCarrySources] = useState<CarriedSource[]>([]);
  const [carryForwardMaterialIds, setCarryForwardMaterialIds] = useState<string[]>([]);
  const [carrySourcesLoading, setCarrySourcesLoading] = useState(false);
  const [carrySourcesError, setCarrySourcesError] = useState(false);
  const [carrySourceRetry, setCarrySourceRetry] = useState(0);
  const [review, setReview] = useState<string | null>(null);
  useEffect(() => {
    const published = mission?.publishedVersion;
    if (!mission || !published) { setCarrySources([]); setCarrySourcesLoading(false); setCarrySourcesError(false); return; }
    let active = true;
    setCarrySourcesLoading(true); setCarrySourcesError(false);
    void api("materialSources", { params: { id: mission.id }, query: { versionId: published.id } })
      .then(value => { if (active) setCarrySources(value.items.filter(source => source.status === "ready")); })
      .catch(() => { if (active) { setCarrySources([]); setCarrySourcesError(true); } })
      .finally(() => { if (active) setCarrySourcesLoading(false); });
    return () => { active = false; };
  }, [mission?.id, mission?.publishedVersion?.id, carrySourceRetry]);
  useEffect(() => {
    if (review) document.getElementById("publish-review")?.focus();
  }, [review]);
  const [confirmed, setConfirmed] = useState(false);
  const [aiStep, setAiStep] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const [stepKeys, setStepKeys] = useState<number[]>([1]);
  const nextKey = useRef(2);
  function adopt(value: ApiResponse<"mission">) {
    setMission(value);
    const version = value.draftVersion ?? value.publishedVersion;
    if (version) {
      setInput(editable(version));
      setStepKeys(version.steps.map(() => nextKey.current++));
    }
    setDirty(false);
    setReview(null);
    setConfirmed(false);
    setAiStep("");
  }
  useEffect(() => {
    let active = true;
    if (id)
      api("mission", { params: { id } })
        .then((value) => {
          if (active) adopt(value);
        })
        .catch((reason) => {
          if (active) setLoadError(errorMessage(reason));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    return () => {
      active = false;
    };
  }, [id]);
  useTeacherDraftGuard(dirty||supportsDirty||!!pendingPdf);
  function change(next: Input) {
    setInput(next);
    setDirty(true);
    setReview(null);
    setConfirmed(false);
    setMessage("");
  }
  function validate(onlyStage?: number) {
    for (const [fieldId, lines] of [["editor-objectives", input.objectives], ["editor-criteria", input.criteria]] as const) {
      const field = document.getElementById(fieldId) as HTMLTextAreaElement | null;
      field?.setCustomValidity(lines.length > 10 || lines.some(line => !line.trim() || line.trim().length > 200) ? "Use de 1 a 10 linhas preenchidas, com até 200 caracteres em cada linha." : "");
    }
    for (const [index, step] of input.steps.entries()) {
      const interaction = step.interaction;
      if (!interaction || interaction.type === "written") continue;
      const questionField = document.getElementById(`live-interaction-question-${stepKeys[index]}`) as HTMLInputElement | HTMLTextAreaElement | null;
      questionField?.setCustomValidity(interaction.question?.trim() ? "" : "Escreva a pergunta desta etapa.");
      if (interaction.type === "single_choice" || interaction.type === "multiple_choice") {
        const optionsField = document.getElementById(`live-interaction-options-${stepKeys[index]}`) as HTMLTextAreaElement | null;
        const options = (interaction.options ?? []).map(option => option.trim()).filter(Boolean);
        const repeated = new Set(options.map(option => option.toLocaleLowerCase("pt-BR"))).size !== options.length;
        optionsField?.setCustomValidity(options.length < 2 || repeated ? "Inclua pelo menos duas opções diferentes, uma por linha." : "");
      }
      if (interaction.type === "fill_blank") {
        const blankCount = [...(interaction.question ?? "").matchAll(/\[\[(\d+)\]\]/g)].length;
        const answerField = document.getElementById(`live-interaction-answer-key-${stepKeys[index]}`) as HTMLTextAreaElement | null;
        answerField?.setCustomValidity(blankCount < 1 || blankCount > 5 || (interaction.answerKey?.length ?? 0) !== blankCount
          ? "Use espaços numerados em sequência (até cinco) e informe uma resposta para cada um." : "");
      }
      if (interaction.type === "code") {
        const languageMode = document.getElementById(`live-interaction-${stepKeys[index]}-language-mode`) as HTMLSelectElement | null;
        languageMode?.setCustomValidity(interaction.languageMode === "any" || interaction.languages?.length
          ? "" : "Selecione ao menos uma linguagem ou permita qualquer linguagem.");
      }
    }
    const selector = onlyStage === undefined ? 'input, textarea, select' : `[data-editor-stage="${onlyStage}"] input, [data-editor-stage="${onlyStage}"] textarea, [data-editor-stage="${onlyStage}"] select`;
    const fields = Array.from(form.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(selector) ?? []);
    const invalid = fields.find(field => !field.checkValidity());
    if (!invalid) return true;
    const targetStage = Number(invalid.closest<HTMLElement>('[data-editor-stage]')?.dataset.editorStage ?? 0);
    const details = invalid.closest("details"); if (details) details.open = true;
    if (targetStage !== stage) { invalidField.current = invalid; setStage(targetStage); }
    else { invalid.focus(); invalid.reportValidity(); }
    return false;
  }
  async function save(forReview = false, nextStage?: number) {
    if (!validate() || pending) return;
    if (mission?.publishedVersion && carrySourcesLoading) { setMessage("Aguarde a lista de PDFs da versão publicada carregar antes de salvar."); return; }
    if (mission?.publishedVersion && carrySourcesError) { setMessage("Não foi possível consultar os PDFs publicados. Recarregue a lista antes de salvar."); return; }
    if (!dirty && mission?.draftVersion) {
      if (forReview) setReview(mission.draftVersion.id);
      if (nextStage !== undefined) setStage(nextStage);
      return;
    }
    setPending(true);
    setMessage("");
    try {
      const normalizedInput: PersistedInput = {
        ...input,
        steps: input.steps.map(step => ({
          ...step,
          maxPoints: step.maxPoints!,
          ...(step.interaction?.options ? {
            interaction: {
              ...step.interaction,
              options: step.interaction.options.map(option => option.trim()).filter(Boolean),
            },
          } : {}),
        })),
      };
      const value = mission
        ? await api("editMission", {
            params: { id: mission.id },
            body: {
              ...normalizedInput,
              expectedDraftVersionId: mission.draftVersion?.id ?? null,
              carryForwardMaterialIds,
            },
          })
        : await api("createMission", {
            params: { id: classroomId ?? "" },
            body: normalizedInput,
          });
      setCarryForwardMaterialIds([]);
      adopt(value);
      setMessage("Rascunho salvo no servidor. Ainda não publicado.");
      if (!id)
        window.history.replaceState(
          null,
          "",
          `/professor/atividades/${value.id}/editar`,
        );
      if (nextStage !== undefined) setStage(nextStage);
      if (forReview && value.draftVersion) {
        setReview(value.draftVersion.id);
      }
    } catch (reason) {
      setMessage(errorMessage(reason));
    } finally {
      setPending(false);
    }
  }
  if (loading) return <p role="status">Abrindo rascunho…</p>;
  if (loadError) return <section className="paper"><h1>Não foi possível abrir esta atividade</h1><p role="alert">{loadError}</p><Link className="text-link" href="/professor/atividades">Voltar às minhas atividades</Link></section>;
  if (published && mission) return <section className="paper teacher-success"><p className="eyebrow">Atividade publicada</p><h1>Pronto para sua turma!</h1><p role="status">Atividade publicada pelo servidor e disponível para a turma.</p><p>Os apoios liberados para esta versão acompanham a atividade. Você pode revisá-los ou acompanhar as entregas.</p><div className="actions"><Link className="button" href={`/professor/atividades/${mission.id}/apoios`}>Preparar apoios desta atividade</Link><Link className="text-link" href="/professor/entregas">Acompanhar entregas</Link></div></section>;
  const storedVersion = mission?.draftVersion ?? mission?.publishedVersion;
  return (
    <div className="teacher-guide">
      <header className="teacher-guide-heading"><p className="eyebrow">{classroomNames?.[mission?.classroomId ?? classroomId ?? ""] ?? "Preparar atividade"}</p><Link className="text-link" href="/professor/atividades">← Minhas atividades</Link><h1>{mission ? "Editar atividade" : "Criar atividade"}</h1><p>Organize o objetivo, as etapas e os materiais. Você confere tudo antes de publicar.</p></header>
      <TeacherSteps labels={["Sobre a atividade", "Etapas e materiais", "Apoios", "Revisão"]} current={stage} disabled={pending||supportsDirty} onBack={value => { setConfirmed(false); setReview(null); setStage(value); }} />
      <div className={`teacher-guide-grid${stage===2?" teacher-support-stage":""}`}><section className="paper teacher-editor-panel">
        <h2 ref={stageTitle} tabIndex={-1} id="editor-stage-title">{["O que a turma vai aprender?", "Como o aluno vai realizar a atividade?", "Quer oferecer alguma ajuda?", "Confira antes de publicar"][stage]}</h2>
        <p className="muted">{["Dê um nome à atividade e explique o que será aprendido e avaliado.", "Divida o trabalho em ações claras. Acrescente os materiais que o aluno vai consultar.", "Os apoios são opcionais. Você pode prepará-los agora ou depois da publicação.", "Confira o conteúdo completo. Só você pode autorizar a publicação."][stage]}</p>
        {storedVersion?.source === "demo_fixture" && (
          <p className="notice">
            Rascunho fictício pré-criado para a demonstração, sem geração
            Gemini.
          </p>
        )}
        {storedVersion?.source === "gemini" && (
          <p className="notice">
            Rascunho com assistência Gemini. Revise conteúdo e adequação
            pedagógica.
          </p>
        )}
        <form
          className="form-stack"
          noValidate
          ref={form}
          onChange={(event) => {
            const target = event.target;
            if (
              target instanceof HTMLInputElement ||
              target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement
            )
              target.setCustomValidity("");
          }}
          onSubmit={(e) => {
            e.preventDefault();
            if (stage === 0) { if (validate(0)) setStage(1); } else void save(false, 2);
          }}
        >
          <fieldset className="editor-fields" disabled={pending || mission?.status === "archived"}>
            <div className="form-stack" data-editor-stage="0" hidden={stage !== 0}>
              <label htmlFor="editor-title">
                Título da atividade
                <input
                  placeholder="Ex.: Comparar soluções de acesso à informação"
                  id="editor-title"
                  required
                  maxLength={200}
                  value={input.title}
                  onChange={(e) => change({ ...input, title: e.target.value })}
                />
              </label>
              <label htmlFor="editor-description">
                Descrição
                <textarea
                  id="editor-description"
                  required
                  maxLength={6000}
                  value={input.description}
                  onChange={(e) =>
                    change({ ...input, description: e.target.value })
                  }
                />
              </label>
              <label htmlFor="editor-work-mode">Forma de realização
                <select id="editor-work-mode" value={input.workMode ?? "individual"} onChange={e => { const workMode = e.target.value as "individual" | "group" | "mixed"; change({ ...input, workMode, ...(workMode === "individual" ? { studentsCanFormTeams: false } : {}) }); }}>
                  <option value="individual">Individual: cada aluno envia sua atividade</option>
                  <option value="group">Em grupo: uma entrega compartilhada por equipe</option>
                  <option value="mixed">Individual ou grupo: o professor pode abrir exceções</option>
                </select>
              </label>
              {input.workMode !== "individual" && <div className="form-stack">
                <label className="check"><input type="checkbox" checked={input.studentsCanFormTeams ?? false} onChange={e => change({ ...input, studentsCanFormTeams: e.target.checked })} aria-describedby="editor-student-team-help" />Permitir que os alunos criem a própria equipe ao iniciar esta atividade</label>
                <p className="small" id="editor-student-team-help">Quando desativado, o professor designa as equipes na página da atividade. A permissão vale somente para esta versão publicada.</p>
              </div>}
              <label htmlFor="editor-objectives">
                Objetivos de aprendizagem · um por linha
                <textarea
                  id="editor-objectives"
                  required
                  value={input.objectives.join("\n")}
                  onChange={(e) =>
                    change({ ...input, objectives: e.target.value.split("\n") })
                  }
                  aria-describedby="line-limits"
                />
              </label>
              <label htmlFor="editor-criteria">
                Critérios de avaliação · um por linha
                <textarea
                  id="editor-criteria"
                  required
                  value={input.criteria.join("\n")}
                  onChange={(e) =>
                    change({ ...input, criteria: e.target.value.split("\n") })
                  }
                />
              </label>
              <p className="small" id="line-limits">
                De 1 a 10 objetivos e critérios; até 200 caracteres por linha.
                Não inclua linhas vazias.
              </p>
              <details className="teacher-disclosure"><summary>Data de entrega (opcional)</summary>
              <label htmlFor="editor-due">
                Data prevista de entrega · opcional
                <input
                  id="editor-due"
                  type="date"
                  value={input.dueAt?.slice(0, 10) ?? ""}
                  onChange={(e) =>
                    change({
                      ...input,
                      dueAt: e.target.value
                        ? `${e.target.value}T23:59:00.000Z`
                        : null,
                    })
                  }
                />
              </label>
              </details>
            </div>
            <div className="form-stack" data-editor-stage="1" hidden={stage !== 1}>
              <h3>Etapas</h3>
              {input.steps.map((step, index) => (
                <fieldset className="editor-step" key={stepKeys[index]}>
                  <legend>Etapa {index + 1}</legend>
                  <div className="form-stack">
                    <label htmlFor={`live-step-${stepKeys[index]}`}>
                      Título da etapa
                      <input
                        id={`live-step-${stepKeys[index]}`}
                        required
                        maxLength={200}
                        value={step.title}
                        onChange={(e) =>
                          change({
                            ...input,
                            steps: input.steps.map((s, i) =>
                              i === index ? { ...s, title: e.target.value } : s,
                            ),
                          })
                        }
                      />
                    </label>
                    <label htmlFor={`live-instruction-${index}`}>
                      Instrução
                      <textarea
                        id={`live-instruction-${index}`}
                        required
                        maxLength={6000}
                        value={step.instructions}
                        onChange={(e) =>
                          change({
                            ...input,
                            steps: input.steps.map((s, i) =>
                              i === index
                                ? { ...s, instructions: e.target.value }
                                : s,
                            ),
                          })
                        }
                      />
                    </label>
                    <label htmlFor={`live-example-${index}`}>
                      Exemplo de apoio
                      <textarea
                        id={`live-example-${index}`}
                        required
                        maxLength={6000}
                        value={step.example}
                        onChange={(e) =>
                          change({
                            ...input,
                            steps: input.steps.map((s, i) =>
                              i === index
                                ? { ...s, example: e.target.value }
                                : s,
                            ),
                          })
                        }
                      />
                    </label>
                    <ActivityInteractionEditor
                      id={`live-interaction-${stepKeys[index]}`}
                      value={step.interaction ?? defaultInteraction}
                      onChange={(interaction: ActivityInteraction) => change({
                        ...input,
                        steps: input.steps.map((item, position) => position === index ? { ...item, interaction } : item),
                      })}
                    />
                    <label htmlFor={`live-step-due-${stepKeys[index]}`}>
                      Data de entrega da etapa (opcional)
                      <input id={`live-step-due-${stepKeys[index]}`} type="datetime-local"
                        value={step.dueAt ? (() => { const date = new Date(step.dueAt); return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16); })() : ""}
                        onChange={(e) => change({ ...input, steps: input.steps.map((s, i) => i === index ? { ...s, dueAt: e.target.value ? new Date(e.target.value).toISOString() : null } : s) })} />
                    </label>
                    <label htmlFor={`live-step-points-${stepKeys[index]}`}>
                      Pontuação máxima da etapa (obrigatória · de 1 a 100)
                      <input id={`live-step-points-${stepKeys[index]}`} type="number" min="1" max="100" step="1" required
                        value={step.maxPoints ?? ""}
                        onChange={(e) => change({ ...input, steps: input.steps.map((s, i) => i === index ? { ...s, maxPoints: e.target.value === "" ? null : Number(e.target.value) } : s) })} />
                    </label>
                  </div>
                  <div className="actions">
                    {([-1, 1] as const).map((direction) => (
                      <button
                        className="button button-outline"
                        type="button"
                        key={direction}
                        disabled={
                          index + direction < 0 ||
                          index + direction >= input.steps.length
                        }
                        aria-label={`Mover etapa ${index + 1} para ${direction === -1 ? "cima" : "baixo"}`}
                        onClick={() => {
                          const steps = [...input.steps];
                          const key = stepKeys[index];
                          [steps[index], steps[index + direction]] = [
                            steps[index + direction],
                            steps[index],
                          ];
                          const reorderedKeys = [...stepKeys];
                          [
                            reorderedKeys[index],
                            reorderedKeys[index + direction],
                          ] = [
                            reorderedKeys[index + direction],
                            reorderedKeys[index],
                          ];
                          setStepKeys(reorderedKeys);
                          change({ ...input, steps });
                          setMessage(
                            `Etapa movida para a posição ${index + direction + 1}. Ainda não salva.`,
                          );
                          requestAnimationFrame(() =>
                            document
                              .getElementById(`live-step-${key}`)
                              ?.focus(),
                          );
                        }}
                      >
                        {direction === -1 ? "↑ Subir" : "↓ Descer"}
                      </button>
                    ))}
                    <button
                      className="text-button"
                      type="button"
                      disabled={input.steps.length === 1}
                      onClick={() => {
                        setStepKeys((all) => all.filter((_, i) => i !== index));
                        change({
                          ...input,
                          steps: input.steps.filter((_, i) => i !== index),
                        });
                        requestAnimationFrame(() =>
                          document.getElementById("live-add-step")?.focus(),
                        );
                      }}
                    >
                      Remover etapa {index + 1}
                    </button>
                  </div>
                </fieldset>
              ))}
              <button
                id="live-add-step"
                className="button button-outline"
                type="button"
                disabled={input.steps.length >= 10}
                onClick={() => {
                  const key = nextKey.current++;
                  setStepKeys((all) => [...all, key]);
                  change({
                    ...input,
                    steps: [
                      ...input.steps,
                      { title: "", instructions: "", example: "", maxPoints: null, interaction: { type: "written" } },
                    ],
                  });
                  requestAnimationFrame(() =>
                    document.getElementById(`live-step-${key}`)?.focus(),
                  );
                }}
              >
                Adicionar etapa
              </button>
              {<section className="mission-file-entry form-stack" aria-label="Arquivos da atividade">
                <h3>Materiais da atividade</h3><p>Acrescente o PDF que toda a turma verá ao abrir esta atividade, depois que a versão for publicada. Apoios adaptados para alunos específicos são opcionais.</p>
                <label htmlFor="editor-pdf-upload">Adicionar PDF à atividade</label>
                <label className="check"><input type="checkbox" checked={pendingPdfDownloadAllowed} onChange={event=>setPendingPdfDownloadAllowed(event.target.checked)}/>Ao adicionar este PDF, disponibilizar também o botão de download</label>
                <p className="small">Sem marcar, o aluno verá as páginas da prévia no site, sem acesso ao PDF original.</p>
                <input ref={pdfField} id="editor-pdf-upload" type="file" accept="application/pdf,.pdf" onChange={e=>{
                  const file=e.currentTarget.files?.[0];
                  if(!file){restorePdfSelection(e.currentTarget,pendingPdf);return;}
                  if(!/\.pdf$/i.test(file.name)||file.size>PDF_MAX_BYTES){
                    restorePdfSelection(e.currentTarget,pendingPdf);
                    setMessage(`Escolha um PDF de até ${PDF_MAX_MB} MB.`);return;
                  }
                  setPendingPdf(file);
                }}/>
                {pendingPdf&&<p className="small">PDF escolhido: {pendingPdf.name}. Complete as etapas para anexá-lo à atividade; após a publicação e a verificação do arquivo, ele aparecerá para todos os alunos ativos da turma.</p>}
                <p className="small">PDF de até {PDF_MAX_MB} MB e {PDF_MAX_PAGES} páginas, sem senha ou conteúdo ativo. A publicação da atividade disponibiliza este arquivo para toda a turma. Apoios individuais continuam opcionais.</p>
              </section>}
              {mission?.publishedVersion && carrySourcesLoading && <p role="status">Consultando os PDFs publicados para escolher quais acompanham a nova versão…</p>}
              {mission?.publishedVersion && carrySourcesError && <p role="alert">Não foi possível consultar os PDFs publicados. <button type="button" className="text-button" onClick={() => setCarrySourceRetry(value => value + 1)}>Tentar novamente</button></p>}
              {mission?.publishedVersion && !carrySourcesLoading && !carrySourcesError && carrySources.length === 0 && <p className="small">A versão publicada não tem PDFs verificados para acompanhar este rascunho.</p>}
              {mission?.publishedVersion && carrySources.length > 0 && <fieldset className="mission-file-entry form-stack"><legend>PDFs que acompanham a nova versão</legend>
                <p className="small">Selecione os PDFs originais verificados que devem ser copiados para este rascunho. Apoios adaptados precisam ser preparados e revisados novamente.</p>
                {carrySources.map(source => <label className="check" key={source.id}><input type="checkbox" checked={carryForwardMaterialIds.includes(source.id)} onChange={event => {
                  setCarryForwardMaterialIds(previous => event.target.checked ? [...previous, source.id] : previous.filter(id => id !== source.id));
                  setDirty(true); setConfirmed(false); setReview(null);
                }}/>{source.title} · {source.pageCount} {source.pageCount === 1 ? "página" : "páginas"} · manter até {new Date(source.expiresAt).toLocaleDateString("pt-BR")}</label>)}
              </fieldset>}
              <h3>Conteúdo em texto (opcional)</h3>
              {input.materials.map((material, index) => (
                <fieldset key={index} className="editor-step">
                  <legend>Material {index + 1}</legend>
                  <div className="form-stack">
                    <label htmlFor={`material-title-${index}`}>
                      Título do material
                      <input
                        id={`material-title-${index}`}
                        required
                        maxLength={200}
                        value={material.title}
                        onChange={(e) =>
                          change({
                            ...input,
                            materials: input.materials.map((m, i) =>
                              i === index ? { ...m, title: e.target.value } : m,
                            ),
                          })
                        }
                      />
                    </label>
                    <label htmlFor={`material-text-${index}`}>
                      Texto do material
                      <textarea
                        id={`material-text-${index}`}
                        required
                        maxLength={6000}
                        value={material.text}
                        onChange={(e) =>
                          change({
                            ...input,
                            materials: input.materials.map((m, i) =>
                              i === index ? { ...m, text: e.target.value } : m,
                            ),
                          })
                        }
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() =>
                      change({
                        ...input,
                        materials: input.materials.filter(
                          (_, i) => i !== index,
                        ),
                      })
                    }
                  >
                    Remover material {index + 1}
                  </button>
                </fieldset>
              ))}
              <button
                className="button button-outline"
                type="button"
                disabled={input.materials.length >= 10}
                onClick={() =>
                  change({
                    ...input,
                    materials: [...input.materials, { title: "", text: "" }],
                  })
                }
              >
                Adicionar material textual
              </button>
              <p className="small">
                O PDF anexado à atividade ficará disponível para toda a turma depois da publicação. Você pode preparar versões adaptadas para alunos específicos, se desejar.
              </p>
            </div>
          </fieldset>
        </form>
        {stage === 3 && review && mission?.draftVersion && (
          <section className="notice" style={{ marginTop: "1rem" }}>
            <h3 id="publish-review" tabIndex={-1}>
              Revisão antes de publicar
            </h3>
            <p>
              <strong>{input.title}</strong>
            </p>
            <p>{input.description}</p>
            <h4>Objetivos</h4>
            <ul>
              {input.objectives.map((value, i) => (
                <li key={i}>{value}</li>
              ))}
            </ul>
            <h4>Critérios</h4>
            <ul>
              {input.criteria.map((value, i) => (
                <li key={i}>{value}</li>
              ))}
            </ul>
            <ol>
              {input.steps.map((step, i) => (
                <li key={i}>
                  <strong>{step.title}</strong>
                  <p>{step.instructions}</p>
                  <p>Exemplo: {step.example}</p>
                  <p><strong>Resposta do aluno:</strong> {interactionLabels[step.interaction?.type ?? "written"]}</p>
                  <p className="interaction-summary"><strong>Resumo apresentado ao aluno:</strong> {interactionSummary(step.interaction ?? defaultInteraction)}</p>
                  {step.interaction?.question && <p><strong>Pergunta:</strong> {step.interaction.question}</p>}
                  {!!step.interaction?.answerKey?.length && <p><strong>Resposta de referência (visível só ao professor):</strong> {step.interaction.answerKey.join(" · ")}</p>}
                  {step.dueAt && <p>Entrega da etapa: {new Date(step.dueAt).toLocaleString("pt-BR")}</p>}
                  {step.maxPoints !== null && step.maxPoints !== undefined && <p>Pontuação máxima: {step.maxPoints}</p>}
                </li>
              ))}
            </ol>
            <p>
              A publicação disponibiliza esta versão aos alunos da turma.
            </p>
            <h4>Materiais</h4>{input.materials.map((m, i) => <details className="example" key={i}><summary>{m.title}</summary><p className="submission-content">{m.text}</p></details>)}
            <label className="check">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              Revisei objetivos, critérios, etapas e materiais.
            </label>
            <button
              className="button"
              disabled={pending || !confirmed || dirty}
              onClick={async () => {
                setPending(true);
                setMessage("");
                try {
                  const value = await api("publish", {
                    params: { id: mission.id },
                    body: { versionId: review, reviewed: true },
                  });
                  adopt(value);
                  setPublished(true);
                  setMessage(
                    "Atividade publicada pelo servidor e disponível para a turma.",
                  );
                } catch (reason) {
                  setMessage(errorMessage(reason));
                } finally {
                  setPending(false);
                }
              }}
            >
              Publicar atividade
            </button>
          </section>
        )}
        {stage === 2 && <div className="form-stack">
          {mission && storedVersion?.workMode !== "individual" && <GroupManager missionId={mission.id} />}
          {mission && <TeacherNeedsNotice classroomId={mission.classroomId} activityId={mission.id} />}
          {mission && storedVersion && <MissionSupportsEditor key={storedVersion.id} entry={{mission,classroom:{id:mission.classroomId,name:classroomNames?.[mission.classroomId]??"Turma da atividade",role:"teacher"},submissions:[]}} version={storedVersion} initialFile={pendingPdf} initialDownloadAllowed={pendingPdfDownloadAllowed} onFileReceived={()=>setPendingPdf(null)} onUnsavedChange={setSupportsDirty}/>}
          <p className="notice">Finalize os apoios desejados e clique em “Salvar e revisar” para publicar a mesma versão. Não é necessário sair do editor. Se voltar e alterar o conteúdo da atividade, uma nova versão será criada e os apoios precisarão de nova revisão.</p>
          {mission && storedVersion && !dirty && storedVersion.materials.length > 0 && (
            <details className="teacher-ai">
              <summary>Refazer instruções de uma etapa com Gemini</summary>
              <label htmlFor="ai-edit-step">Etapa que você quer revisar</label>
              <select id="ai-edit-step" value={aiStep} disabled={pending || supportsDirty} onChange={event => setAiStep(event.target.value)}>
                <option value="">Escolha uma etapa</option>
                {storedVersion.steps.map(step => <option key={step.id} value={step.id}>{step.title}</option>)}
              </select>
              {aiStep && !supportsDirty && <SupportGenerator
                key={`${storedVersion.id}:${aiStep}`}
                missionId={mission.id}
                version={storedVersion}
                stepId={aiStep}
                selected={[{ id: "written-instructions", title: "Instruções da etapa" }]}
                instructionsOnly
                disabled={pending}
                onBusy={setPending}
                onApply={(_id, instructions) => {
                  const index = storedVersion.steps.findIndex(step => step.id === aiStep);
                  if (index < 0) return;
                  change({ ...input, steps: input.steps.map((step, position) => position === index ? { ...step, instructions } : step) });
                  setStage(1);
                }}
              />}
            </details>
          )}
        </div>}
        <OperationStatus message={message} />
        <p className="small">
          {dirty
            ? "Há alterações ainda não salvas."
            : mission
              ? "Versão carregada do servidor."
              : "Este rascunho ainda não foi criado no servidor."}
        </p>
      </section>
      <aside className="teacher-guidance paper"><h2>{stage === 0 ? "Uma boa atividade tem" : "Você está no controle"}</h2><ul><li>Um objetivo claro</li><li>Uma ação possível</li><li>Critérios compreensíveis</li></ul><p>O aluno verá as instruções e os critérios antes de começar.</p><p className="small">{mission ? "Rascunho salvo no servidor. Alterações precisam ser salvas novamente." : "Seu texto permanece nesta tela. O primeiro salvamento acontece depois de preencher as etapas."}</p></aside></div>
      {supportsDirty&&<p className="notice" role="status">Salve ou descarte os ajustes abertos nos apoios antes de avançar para a revisão da atividade.</p>}
      <footer className="teacher-guide-footer"><div>{stage > 0 && <button type="button" className="text-button" disabled={pending||supportsDirty} onClick={() => { setConfirmed(false); setStage(stage - 1); }}>← Voltar</button>}<span className="small">Etapa {stage + 1} de 4</span></div><div className="actions">{stage > 0 && stage < 3 && <button type="button" className="text-button" disabled={pending||supportsDirty} onClick={() => void save()}>Salvar rascunho</button>}{stage < 3 && <button type="button" className="button" disabled={pending || supportsDirty || mission?.status === "archived"} onClick={() => { if (stage === 0) { if (validate(0)) setStage(1); } else void save(stage === 2, stage + 1); }}>{pending ? "Salvando…" : ["Continuar para as etapas →", "Salvar e continuar →", "Salvar e revisar"][stage]}</button>}</div></footer>
    </div>
  );
}
