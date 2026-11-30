// Better Auth's HTTP endpoints. No session token is stored in browser storage.
export async function authRequest(
  path:
    | "sign-in/email"
    | "sign-up/email"
    | "request-password-reset"
    | "reset-password"
    | "sign-out"
    | "get-session",
  body?: unknown,
) {
  const response = await fetch(`/api/auth/${path}`, {
    method: body === undefined ? "GET" : "POST",
    credentials: "same-origin",
    cache: "no-store",
    ...(body === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
    signal: AbortSignal.timeout(35_000),
  });
  if (!response.ok) {
    if (response.status === 400 && path === "sign-up/email")
      throw new Error(
        "Confira nome, e-mail e senha. A senha precisa ter de 8 a 128 caracteres.",
      );
    if (response.status === 422 && path === "sign-up/email")
      throw new Error("Já existe uma conta com esse e-mail.");
    if (response.status === 401)
      throw new Error(
        "Não foi possível entrar. Confira suas credenciais e tente novamente.",
      );
    if (response.status === 429)
      throw new Error(
        "Muitas tentativas. Aguarde um pouco antes de tentar novamente.",
      );
    if (response.status === 503 && path === "request-password-reset")
      throw new Error(
        "A recuperação por e-mail ainda não está habilitada neste ambiente. Tente novamente mais tarde.",
      );
    if (path === "request-password-reset")
      throw new Error(
        "Não foi possível enviar a mensagem agora. Tente novamente mais tarde.",
      );
    if (path === "reset-password")
      throw new Error(
        "Este link não é mais válido. Peça uma nova mensagem de recuperação.",
      );
    throw new Error(
      "O serviço de sessão está indisponível. Tente novamente mais tarde.",
    );
  }
  return response.json() as Promise<unknown>;
}
export function hasSession(value: unknown): boolean {
  if (
    !value ||
    typeof value !== "object" ||
    !("session" in value) ||
    !("user" in value)
  )
    return false;
  const session = value.session;
  const user = value.user;
  return (
    !!session &&
    typeof session === "object" &&
    "id" in session &&
    typeof session.id === "string" &&
    !!user &&
    typeof user === "object" &&
    "id" in user &&
    typeof user.id === "string"
  );
}
