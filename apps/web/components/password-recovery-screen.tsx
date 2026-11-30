"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { authRequest } from "../lib/auth-client";
import { AuthIntro } from "./auth-intro";
import { Icon } from "./icons";

function AuthFrame({ children }: { children: React.ReactNode }) {
  return <>
    <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
    <main className="login-shell registration-shell">
      <AuthIntro />
      {children}
    </main>
  </>;
}

export function PasswordRecoveryRequestScreen() {
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [emailError, setEmailError] = useState("");
  const errorRef = useRef<HTMLDivElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
  return <AuthFrame>
    <section className="login-form registration-form" id="conteudo" tabIndex={-1}>
      <p className="eyebrow">RECUPERAR ACESSO</p>
      <h1>Esqueceu sua senha?</h1>
      <p>Informe o e-mail da sua conta. Enviaremos um link para criar uma nova senha.</p>
      <form className="form-stack" noValidate aria-busy={pending} onSubmit={async event => {
        event.preventDefault();
        if (pending || sent) return;
        const input = emailRef.current;
        if (!input?.checkValidity()) {
          setEmailError("Digite um endereço de e-mail válido.");
          input?.focus();
          return;
        }
        setEmailError(""); setError(""); setPending(true);
        try {
          await authRequest("request-password-reset", {
            email: input.value.trim(),
            redirectTo: `${window.location.origin}/redefinir-senha`,
          });
          setSent(true);
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : "Não foi possível enviar a mensagem. Tente novamente.");
        } finally { setPending(false); }
      }}>
        {error && <div className="form-error" role="alert" tabIndex={-1} ref={errorRef}>
          <strong>Não foi possível enviar a mensagem</strong><p>{error}</p>
        </div>}
        {sent && <p className="auth-feedback" role="status" aria-live="polite">
          Se houver uma conta com esse e-mail, enviaremos as instruções para redefinir a senha. Confira também a pasta de spam.
        </p>}
        <label htmlFor="recovery-email">E-mail da sua conta
          <input ref={emailRef} id="recovery-email" name="email" type="email" autoComplete="email" required maxLength={254}
            disabled={pending || sent} aria-invalid={Boolean(emailError) || undefined}
            aria-describedby={emailError ? "recovery-email-error" : undefined} onChange={() => setEmailError("")} />
        </label>
        {emailError && <p className="field-error" id="recovery-email-error">{emailError}</p>}
        <button className="button" disabled={pending || sent}>{pending ? "Enviando…" : sent ? "Mensagem solicitada" : "Enviar link de recuperação"}</button>
        <p className="sr-only" role="status">{pending ? "Enviando a solicitação." : ""}</p>
      </form>
      <p className="registration-login"><Link className="text-link" href="/login">Voltar para entrar</Link></p>
    </section>
  </AuthFrame>;
}

export function PasswordResetScreen() {
  const [token, setToken] = useState("");
  const [pending, setPending] = useState(false);
  const [complete, setComplete] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [confirmationError, setConfirmationError] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setToken(params.get("token") ?? "");
    if (params.get("error")) setError("Este link não é mais válido. Peça uma nova mensagem de recuperação.");
  }, []);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
  return <AuthFrame>
    <section className="login-form registration-form" id="conteudo" tabIndex={-1}>
      <p className="eyebrow">NOVA SENHA</p>
      <h1>Crie uma nova senha</h1>
      <p>Escolha uma senha com 8 a 128 caracteres. Você poderá entrar com ela depois de salvar.</p>
      {!token && !complete && <p className="auth-feedback" role="status">
        Para continuar, abra o link enviado ao seu e-mail. Se ele expirou, <Link className="text-link" href="/recuperar-senha">peça uma nova mensagem</Link>.
      </p>}
      {error && <div className="form-error" role="alert" tabIndex={-1} ref={errorRef}>
        <strong>Não foi possível redefinir a senha</strong><p>{error}</p>
        <Link className="text-link" href="/recuperar-senha">Pedir outro link</Link>
      </div>}
      {complete ? <div className="auth-feedback" role="status" aria-live="polite">
        <strong>Senha atualizada.</strong><p>Agora entre usando sua nova senha.</p>
        <Link className="text-link" href="/login">Ir para entrar</Link>
      </div> : <form className="form-stack" noValidate ref={formRef} aria-busy={pending} onSubmit={async event => {
        event.preventDefault();
        if (pending || !token) return;
        const form = new FormData(event.currentTarget);
        const password = String(form.get("password") ?? "");
        const confirmation = String(form.get("confirmation") ?? "");
        setError(""); setConfirmationError(false);
        if (password.length < 8 || password.length > 128) {
          setError("A senha precisa ter de 8 a 128 caracteres.");
          formRef.current?.querySelector<HTMLInputElement>('[name="password"]')?.focus();
          return;
        }
        if (password !== confirmation) {
          setConfirmationError(true); setError("As senhas não coincidem. Confira a confirmação.");
          formRef.current?.querySelector<HTMLInputElement>('[name="confirmation"]')?.focus();
          return;
        }
        setPending(true);
        try {
          await authRequest("reset-password", { token, newPassword: password });
          setComplete(true); setToken("");
          window.history.replaceState(null, "", "/redefinir-senha");
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : "Este link não é mais válido. Peça uma nova mensagem de recuperação.");
        } finally { setPending(false); }
      }}>
        <label htmlFor="new-password">Nova senha
          <span className="password-control">
            <input id="new-password" name="password" type={showPassword ? "text" : "password"} autoComplete="new-password" required minLength={8} maxLength={128}
              disabled={!token || pending} aria-describedby="new-password-hint" />
            <button className="password-toggle" type="button" disabled={!token || pending} aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
              aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}><Icon name="eye" /></button>
          </span>
        </label>
        <p className="small" id="new-password-hint">Use entre 8 e 128 caracteres. Gerenciadores de senha podem preencher este campo.</p>
        <label htmlFor="confirm-new-password">Confirme a nova senha
          <input id="confirm-new-password" name="confirmation" type={showPassword ? "text" : "password"} autoComplete="new-password" required minLength={8} maxLength={128}
            disabled={!token || pending} aria-invalid={confirmationError || undefined} aria-describedby={confirmationError ? "password-confirmation-error" : undefined}
            onChange={() => setConfirmationError(false)} />
        </label>
        {confirmationError && <p className="field-error" id="password-confirmation-error">Digite a mesma senha nos dois campos.</p>}
        <button className="button" disabled={!token || pending}>{pending ? "Salvando…" : "Salvar nova senha"}</button>
        <p className="sr-only" role="status">{pending ? "Atualizando sua senha." : ""}</p>
      </form>}
      <p className="registration-login"><Link className="text-link" href="/login">Voltar para entrar</Link></p>
    </section>
  </AuthFrame>;
}
