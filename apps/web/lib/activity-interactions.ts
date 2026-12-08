export const interactionTypes = [
  "written",
  "short_text",
  "single_choice",
  "multiple_choice",
  "true_false",
  "fill_blank",
  "confidence",
  "code",
] as const;

export type InteractionType = (typeof interactionTypes)[number];
export type ActivityInteraction = {
  type: InteractionType;
  question?: string;
  options?: string[];
  /** Private to the professor; removed by the API for student responses. */
  answerKey?: string[];
  languageMode?: "any" | "specific";
  languages?: string[];
  allowCustomLanguage?: boolean;
};

export const interactionLabels: Record<InteractionType, string> = {
  written: "Resposta descritiva",
  short_text: "Resposta curta",
  single_choice: "Múltipla escolha · uma opção",
  multiple_choice: "Múltipla escolha · várias opções",
  true_false: "Verdadeiro ou falso",
  fill_blank: "Preencher espaços",
  confidence: "Escala de confiança",
  code: "Código",
};

export const commonCodeLanguages = ["C", "C++", "C#", "Go", "HTML", "Java", "JavaScript", "Kotlin", "PHP", "Python", "R", "Ruby", "Rust", "SQL", "Swift", "TypeScript"] as const;

export function interactionSummary(interaction: ActivityInteraction) {
  // A mesma descrição é reutilizada no editor do docente e na atividade do
  // estudante para explicar o formato antes de responder.
  switch (interaction.type) {
    case "written": return "O aluno escreve uma resposta livre. O professor revisa e comenta.";
    case "short_text": return "O aluno responde com um texto curto, de até 1.000 caracteres.";
    case "single_choice": return "O aluno seleciona uma opção. A resposta esperada fica privada para a revisão do professor.";
    case "multiple_choice": return "O aluno pode selecionar várias opções. A resposta esperada fica privada para a revisão do professor.";
    case "true_false": return "O aluno escolhe entre verdadeiro e falso. A resposta esperada fica privada para a revisão.";
    case "fill_blank": return "O aluno preenche os espaços indicados na frase. As respostas não recebem nota automática.";
    case "confidence": return "O aluno indica quanta orientação precisa. Essa resposta ajuda o professor e não altera a nota.";
    case "code": {
      const languages = interaction.languages ?? [];
      const languageSummary = interaction.languageMode === "specific"
        ? languages.length ? languages.join(", ") : "as linguagens liberadas pelo professor"
        : "qualquer linguagem, informada pelo aluno";
      return `O aluno escreve código em fonte monoespaçada (${languageSummary}). O professor revisa; o código não é executado nem recebe nota automática.`;
    }
  }
}

export const defaultInteraction: ActivityInteraction = { type: "written" };

export function readAnswerList(value: string | undefined, expectedLength?: number) {
  // Respostas estruturadas são JSON em texto. Dados antigos inválidos viram
  // uma lista vazia para não impedir a pessoa de continuar editando.
  let answers: string[] = [];
  try {
    const parsed: unknown = JSON.parse(value ?? "[]");
    if (Array.isArray(parsed)) answers = parsed.filter((item): item is string => typeof item === "string");
  } catch {
    answers = [];
  }
  if (typeof expectedLength === "number")
    return Array.from({ length: expectedLength }, (_, index) => answers[index] ?? "");
  return answers;
}

export function displayInteractionAnswer(value: string) {
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const answer = parsed as { language?: unknown; source?: unknown };
      if (typeof answer.language === "string" && typeof answer.source === "string")
        return `Linguagem: ${answer.language}\n${answer.source}`;
    }
    if (Array.isArray(parsed) && parsed.every(item => typeof item === "string"))
      return parsed.length ? parsed.join(" · ") : "Sem resposta selecionada";
  } catch {
    // Older activities and written answers are plain text.
  }
  return value;
}
