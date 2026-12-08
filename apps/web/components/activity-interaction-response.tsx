"use client";

import { useState, type ReactNode } from "react";

import {
  type ActivityInteraction,
  defaultInteraction,
  commonCodeLanguages,
  interactionSummary,
  readAnswerList,
} from "../lib/activity-interactions";

export function ActivityInteractionResponse({
  id,
  interaction = defaultInteraction,
  value,
  disabled,
  onChange,
}: {
  id: string;
  interaction?: ActivityInteraction;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const question = interaction.question?.trim();
  const options = interaction.type === "true_false" ? ["true", "false"] : interaction.options ?? [];
  const allowedLanguages = interaction.languageMode === "specific" ? interaction.languages ?? [] : [];
  let codeAnswer: { language: string; source: string } = { language: "", source: "" };
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const item = parsed as { language?: unknown; source?: unknown };
      if (typeof item.language === "string" && typeof item.source === "string") codeAnswer = { language: item.language, source: item.source };
    }
  } catch { /* Existing plain text answers remain editable as text in their original format. */ }
  const [customLanguageOverride, setCustomLanguageOverride] = useState<boolean | null>(null);
  const customLanguage = customLanguageOverride ?? Boolean(codeAnswer.language && !allowedLanguages.includes(codeAnswer.language));
  function withSummary(content: ReactNode) {
    return <div className="student-interaction form-stack">
      <aside className="interaction-summary student-interaction-summary">
        <strong>Como responder</strong>
        <p>{interactionSummary(interaction)}</p>
      </aside>
      {content}
    </div>;
  }
  function updateCode(next: Partial<typeof codeAnswer>) {
    // A resposta fica armazenada como texto estruturado para revisão; o código
    // enviado pelo estudante nunca é executado pela plataforma.
    onChange(JSON.stringify({ ...codeAnswer, ...next }));
  }

  if (interaction.type === "short_text") return withSummary(
    <label htmlFor={id}>{question || "Resposta curta"}
      <input id={id} type="text" maxLength={1000} required disabled={disabled} value={value}
        onChange={event => onChange(event.target.value)} />
    </label>
  );

  if (interaction.type === "single_choice" || interaction.type === "true_false") return withSummary(
    <fieldset className="student-interaction-choice">
      <legend>{question || "Escolha uma opção"}</legend>
      {options.map((option, index) => <label className="student-interaction-option" key={`${index}-${option}`}>
        <input type="radio" name={`answer-${id}`} value={option} required disabled={disabled} checked={value === option}
          onChange={() => onChange(option)} />
        <span>{interaction.type === "true_false" ? (option === "true" ? "Verdadeiro" : "Falso") : option}</span>
      </label>)}
    </fieldset>
  );

  if (interaction.type === "multiple_choice") {
    const selected = readAnswerList(value);
    return withSummary(
      <fieldset className="student-interaction-choice">
        <legend>{question || "Marque todas as opções que se aplicam"}</legend>
        <p className="small">Você pode marcar mais de uma opção.</p>
        {options.map((option, index) => <label className="student-interaction-option" key={`${index}-${option}`}>
          <input type="checkbox" disabled={disabled} checked={selected.includes(option)}
            onChange={event => onChange(JSON.stringify(event.target.checked ? [...selected, option] : selected.filter(item => item !== option)))} />
          <span>{option}</span>
        </label>)}
      </fieldset>
    );
  }

  if (interaction.type === "fill_blank") {
    const template = question ?? "";
    const count = [...template.matchAll(/\[\[(\d+)\]\]/g)].length;
    const answers = readAnswerList(value, count);
    const parts = template.split(/(\[\[\d+\]\])/g);
    return withSummary(
      <div className="student-fill-blank form-stack">
        <p>{parts.map((part, index) => part.match(/^\[\[(\d+)\]\]$/)
          ? <span className="fill-blank-marker" key={index}>Espaço {part.slice(2, -2)}</span>
          : <span key={index}>{part}</span>)}</p>
        <p className="small">Preencha os espaços na ordem em que aparecem.</p>
        {answers.map((answer, index) => <label htmlFor={`${id}-${index}`} key={index}>
          Espaço {index + 1}
          <input id={`${id}-${index}`} type="text" maxLength={200} required disabled={disabled} value={answer}
            onChange={event => onChange(JSON.stringify(answers.map((item, itemIndex) => itemIndex === index ? event.target.value : item)))} />
        </label>)}
      </div>
    );
  }

  if (interaction.type === "confidence") return withSummary(
    <fieldset className="student-interaction-choice confidence-scale">
      <legend>{question || "Como você se sente com esta etapa?"}</legend>
      {[
        ["1", "Preciso de orientação"],
        ["2", "Quero um exemplo"],
        ["3", "Estou avançando"],
        ["4", "Consigo continuar"],
        ["5", "Consigo explicar para alguém"],
      ].map(([score, label]) => <label className="student-interaction-option" key={score}>
        <input type="radio" name={`answer-${id}`} value={score} required disabled={disabled} checked={value === score}
          onChange={() => onChange(score)} />
        <span><strong>{score}</strong> · {label}</span>
      </label>)}
      <p className="small">Esta resposta orienta o apoio do professor; não altera a nota.</p>
    </fieldset>
  );

  if (interaction.type === "code") return withSummary(<section className="code-response form-stack" aria-label={question || "Resposta em código"}>
    <p><strong>{question || "Escreva seu código"}</strong></p>
    {interaction.languageMode === "any" ? <label htmlFor={`${id}-language`}>Linguagem utilizada
      <input id={`${id}-language`} type="text" maxLength={50} required disabled={disabled}
        list={`${id}-language-options`} value={codeAnswer.language}
        onChange={event => updateCode({ language: event.target.value })} />
      <datalist id={`${id}-language-options`}>{commonCodeLanguages.map(language => <option value={language} key={language} />)}</datalist>
    </label> : <>
      <label htmlFor={`${id}-language`}>Linguagem utilizada
        <select id={`${id}-language`} required disabled={disabled} value={customLanguage ? "__custom__" : codeAnswer.language}
          onChange={event => {
            const isCustom = event.target.value === "__custom__";
            setCustomLanguageOverride(isCustom);
            updateCode({ language: isCustom ? "" : event.target.value });
          }}>
          <option value="" disabled>Selecione uma linguagem</option>
          {allowedLanguages.map(language => <option value={language} key={language}>{language}</option>)}
          {interaction.allowCustomLanguage && <option value="__custom__">Outra linguagem</option>}
        </select>
      </label>
      {customLanguage && interaction.allowCustomLanguage && <label htmlFor={`${id}-custom-language`}>Escreva o nome da linguagem
        <input id={`${id}-custom-language`} type="text" maxLength={50} required disabled={disabled}
          value={codeAnswer.language} onChange={event => updateCode({ language: event.target.value })} />
      </label>}
    </>}
    <label htmlFor={id}>Código
      <textarea id={id} className="code-input" maxLength={10000} required disabled={disabled}
        spellCheck={false} autoCapitalize="off" autoCorrect="off" value={codeAnswer.source}
        onChange={event => updateCode({ source: event.target.value })} />
    </label>
  </section>);

  return withSummary(
    <label htmlFor={id}>{question || "Escreva a sua resposta"}
      <textarea id={id} maxLength={12000} disabled={disabled} value={value}
        onChange={event => onChange(event.target.value)} aria-describedby="submission-help" />
    </label>
  );
}
