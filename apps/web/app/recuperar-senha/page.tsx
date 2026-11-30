import type { Metadata } from "next";
import { PasswordRecoveryRequestScreen } from "../../components/password-recovery-screen";

export const metadata: Metadata = {
  title: "Recuperar senha · Travessia",
  description: "Solicite por e-mail um link para criar uma nova senha.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function RecoverPasswordPage() {
  return <PasswordRecoveryRequestScreen />;
}
