import { PDF_EDIT_BODY_BYTES, PDF_UPLOAD_BODY_BYTES } from "./material-limits.ts";
import {
  apiRoutes,
  type ApiOperations,
  type ApiResponse,
} from "./api.generated";
export { type ApiResponse, type ApiBody } from "./api.generated";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
export async function api<K extends keyof ApiOperations>(
  operation: K,
  options: {
    params?: ApiOperations[K]["params"];
    body?: ApiOperations[K]["body"];
    cursor?: string;
    query?: ApiOperations[K]["query"];
    signal?: AbortSignal;
  } = {},
): Promise<ApiResponse<K>> {
  // Rotas e métodos são gerados a partir do OpenAPI, evitando manter uma lista
  // manual que poderia divergir dos endpoints implementados pela API.
  const serialized =
    options.body === undefined ? undefined : JSON.stringify(options.body);
  const maxBytes = operation === "uploadMaterialSource" ? PDF_UPLOAD_BODY_BYTES : operation === "editMaterial" ? PDF_EDIT_BODY_BYTES : ["createStrategyPlan", "updateStrategyPlan", "saveSubmission"].includes(operation) ? 2 * 1024 * 1024 : 64 * 1024;
  if (serialized && new TextEncoder().encode(serialized).byteLength > maxBytes)
    throw new ApiError(
      413,
      "BODY_TOO_LARGE",
      "O conteúdo excede o limite da operação. Reduza o conteúdo antes de enviar. Seu texto permanece nesta tela.",
    );
  const route = apiRoutes[operation];
  const path = route.path.replace(/\{(\w+)\}/g, (_, key) =>
    encodeURIComponent(
      (options.params as Record<string, string> | undefined)?.[key] ?? "",
    ),
  );
  const url = new URL(`/api/v1${path}`, window.location.origin);
  if (options.cursor) url.searchParams.set("cursor", options.cursor);
  for (const [name, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined) url.searchParams.set(name, String(value));
  }
  const response = await fetch(url, {
    method: route.method,
    credentials: "same-origin",
    cache: "no-store",
    ...(!["GET", "HEAD"].includes(route.method)
      ? { headers: { "Content-Type": "application/json" } }
      : {}),
    ...(options.body === undefined
      ? {}
      : {
          body: serialized,
          headers: { "Content-Type": "application/json" },
        }),
    signal: options.signal
      ? AbortSignal.any([options.signal, AbortSignal.timeout(35_000)])
      : AbortSignal.timeout(35_000),
  }).catch((reason: unknown) => {
    if (reason instanceof Error && reason.name === "TimeoutError")
      throw new ApiError(
        504,
        "TIMEOUT",
        "O tempo de resposta foi excedido. Seu texto permanece nesta tela. Consulte o estado da operação antes de solicitar novamente.",
      );
    throw new ApiError(
      503,
      "NETWORK_ERROR",
      "Não foi possível conectar. Seu texto permanece nesta tela. Tente novamente.",
    );
  });
  if (!response.ok) {
    const error: unknown = await response.json().catch(() => null);
    const code =
      error &&
      typeof error === "object" &&
      "code" in error &&
      typeof error.code === "string"
        ? error.code
        : "REQUEST_FAILED";
    const geminiErrors: Record<string, string> = {
      AI_CREDENTIALS: "O Gemini recusou as credenciais. Peça ao administrador para conferir a chave e as permissões.",
      AI_MODEL: "O modelo Gemini está indisponível para este projeto. Peça ao administrador para conferir a configuração.",
      AI_PROVIDER_QUOTA: "O projeto Gemini atingiu um limite de uso. Aguarde ou peça ao administrador para conferir a cota.",
      AI_TIMEOUT: "O Gemini demorou demais. Confira o estado do rascunho antes de tentar com menos material.",
    };
    const operationErrors: Record<string, string> = {
      MISSION_STORAGE_DELETE_FAILED:
        "Não foi possível remover os arquivos vinculados. Nenhum dado da atividade foi apagado. Tente novamente ou peça ajuda ao suporte.",
      GROUP_LEADER_ADD_ONLY:
        "Como líder, você pode adicionar pessoas à equipe. Para remover alguém ou mudar o nome e a liderança, peça autorização ao professor.",
      GROUP_HAS_SUBMISSIONS:
        "Esta equipe já tem entregas. Peça autorização ao professor para alterar os integrantes.",
    };
    const message = Object.hasOwn(geminiErrors, code) ? geminiErrors[code] :
      Object.hasOwn(operationErrors, code) ? operationErrors[code] :
      code === "MEMBERSHIP_EXISTS"
        ? "Sua conta já possui um vínculo com essa turma. Se deveria entrar como monitor, peça ao professor um novo convite de monitor."
        : code === "INVALID_INVITATION"
          ? "Este convite está indisponível ou expirou. Confira o código ou peça um novo ao professor."
        : response.status === 401
        ? "Sua sessão expirou. Entre novamente para salvar. Seu texto permanece nesta tela."
        : response.status === 409
          ? "O conteúdo mudou no servidor. Preserve seu texto e consulte a versão atual antes de tentar novamente."
          : response.status === 429
            ? "O limite de solicitações foi atingido. Aguarde antes de tentar novamente."
            : code === "AI_FAILED"
              ? "Não foi possível gerar o rascunho. Seu planejamento foi preservado e você pode continuar manualmente."
              : code === "INPUT_TOO_LARGE"
                ? "Os materiais selecionados excedem o limite da assistência. Selecione menos conteúdo e tente novamente."
                : code === "AI_UNAVAILABLE"
                  ? "A assistência está desativada. Você pode continuar editando manualmente."
                  : response.status === 404 || response.status === 403
                    ? "Este recurso não está disponível para seu vínculo atual."
                    : "Não foi possível concluir a operação. Confira os campos e tente novamente. Seu texto foi preservado.";
    throw new ApiError(response.status, code, message);
  }
  if (!["GET", "HEAD"].includes(route.method)) pageCache.clear();
  return response.json() as Promise<ApiResponse<K>>;
}
export function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Não foi possível concluir a operação.";
}

const pageCache = new Map<string, { expiresAt: number; promise: Promise<unknown[]> }>();
export async function pages<
  K extends "classrooms" | "missions" | "submissions" | "barriers" | "members" | "invitations" | "strategyRecipients" | "sharedLearningNeeds",
>(operation: K, id?: string, query?: ApiOperations[K]["query"]) {
  // Percorre páginas em ordem e mantém um cache curto para que componentes
  // montados juntos não repitam a mesma consulta ao servidor.
  const cacheKey = JSON.stringify([operation, id ?? "", query ?? {}]);
  const cached = pageCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.promise as Promise<ApiResponse<K>["items"]>;
  const promise = (async () => {
    const items: Array<ApiResponse<K>["items"][number]> = [];
    let cursor: string | undefined;
    for (let page = 0; page < 100; page++) {
      const params = (id ? { id } : {}) as ApiOperations[K]["params"];
      const response = await api(operation, { params, cursor, query });
      items.push(...(response.items as Array<ApiResponse<K>["items"][number]>));
      if (!response.nextCursor) return items as ApiResponse<K>["items"];
      if (cursor === response.nextCursor) throw new Error("Não foi possível carregar a próxima página.");
      cursor = response.nextCursor;
    }
    throw new Error("A lista excede o limite desta visualização.");
  })();
  pageCache.set(cacheKey, { expiresAt: Date.now() + 1500, promise: promise as Promise<unknown[]> });
  try { return await promise; } catch (error) { pageCache.delete(cacheKey); throw error; }
}

export async function uploadMaterialSourceMultipart(input: { missionId: string; versionId: string; title: string; downloadAllowed: boolean; requestKey: string; file: File }): Promise<ApiResponse<"uploadMaterialSource">> {
  const form = new FormData();
  form.set("versionId", input.versionId); form.set("title", input.title);
  form.set("downloadAllowed", String(input.downloadAllowed)); form.set("requestKey", input.requestKey);
  form.set("file", input.file, input.file.name);
  const fallback = async () => {
    const bytes = new Uint8Array(await input.file.arrayBuffer());
    let binary = ""; for (let index = 0; index < bytes.length; index += 8192) binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
    return api("uploadMaterialSource", { params: { id: input.missionId }, body: {
      versionId: input.versionId, title: input.title, downloadAllowed: input.downloadAllowed,
      base64: btoa(binary), requestKey: input.requestKey,
    } });
  };
  let response: Response;
  try {
    response = await fetch(`/api/v1/activities/${encodeURIComponent(input.missionId)}/material-sources/multipart`, {
      method: "POST", credentials: "same-origin", cache: "no-store", body: form,
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new ApiError(503, "NETWORK_ERROR", "Não foi possível enviar o PDF. Tente novamente.");
  }
  if (!response.ok && [404, 405, 415].includes(response.status)) return fallback();
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { message?: string } | null;
    throw new ApiError(response.status, "UPLOAD_FAILED", payload?.message ?? "Não foi possível enviar o PDF.");
  }
  return response.json() as Promise<ApiResponse<"uploadMaterialSource">>;
}
