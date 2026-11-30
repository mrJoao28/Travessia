import type { Metadata } from "next";
import { PasswordResetScreen } from "../../components/password-recovery-screen";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: "Criar nova senha · Travessia",
  description: "Defina uma nova senha para sua conta Travessia.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ResetPasswordPage() {
  return <PasswordResetScreen />;
}
