import { createTransport } from 'nodemailer';
import type { Config } from './config.js';

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

export function createPasswordResetEmailSender(config: Config) {
  if (!config.smtp) return undefined;
  const smtp = config.smtp;
  const transporter = createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    requireTLS: !smtp.secure,
    auth: smtp.user ? { user: smtp.user, pass: smtp.password } : undefined,
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 12_000,
    tls: { minVersion: 'TLSv1.2' },
  });

  return async (recipient: string, url: string) => {
    const resetLink = new URL(url);
    if (resetLink.origin !== config.origin) throw new Error('URL de recuperação fora da origem confiável.');
    const safeUrl = escapeHtml(resetLink.href);
    await transporter.sendMail({
      from: smtp.from,
      to: recipient,
      subject: 'Redefina sua senha do Travessia',
      text: `Recebemos um pedido para redefinir a senha da sua conta Travessia. Acesse este link em até uma hora: ${resetLink.href}\n\nSe você não pediu a redefinição, ignore esta mensagem.`,
      html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#173651;max-width:560px;margin:auto;padding:24px"><p style="color:#075A9C;font-weight:700;letter-spacing:.08em">TRAVESSIA</p><h1 style="font-size:24px">Redefina sua senha</h1><p>Recebemos um pedido para trocar a senha da sua conta. Use o botão abaixo em até uma hora.</p><p style="margin:28px 0"><a href="${safeUrl}" style="display:inline-block;background:#075A9C;color:#fff;padding:14px 22px;border-radius:999px;text-decoration:none;font-weight:700">Criar uma nova senha</a></p><p>Se o botão não abrir, copie este endereço para o navegador:</p><p style="overflow-wrap:anywhere"><a href="${safeUrl}">${safeUrl}</a></p><p>Se você não pediu a redefinição, ignore esta mensagem. Sua senha atual continuará funcionando.</p><p style="font-size:13px;color:#50657A">Travessia · Aprendizagem por atividades</p></div>`,
    });
  };
}
