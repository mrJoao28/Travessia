import Link from "next/link";

export const metadata = { title: "Aviso de Privacidade · Travessia" };

export default function PrivacyPage() {
  return <main className="document-page" id="conteudo">
    <p className="eyebrow">TRAVESSIA</p><h1>Aviso de Privacidade</h1><p>Versão de 6 de dezembro de 2026.</p>
    <h2>Dados utilizados</h2><p>O Travessia trata dados de conta, vínculos com turmas, atividades, produções, entregas, feedback, preferências de leitura e apoios escolhidos para prestar o serviço educacional.</p>
    <h2>Produções e recursos de IA</h2><p>O uso de IA é opcional. O provedor técnico atualmente integrado é a Together AI. Quando a pessoa autoriza no cadastro, o texto de uma produção pode ser enviado ao provedor somente por solicitação de um docente para preparar um rascunho privado de feedback. Identidade, perfil, deficiência, áudio e anexos não são enviados nesse fluxo. A IA não publica feedback nem atribui a avaliação final.</p>
    <p>Sem essa autorização, a produção não pode ser enviada à IA. A recusa não impede a realização da atividade ou a avaliação humana.</p>
    <p>Consulte também a <a href="https://www.together.ai/privacy" target="_blank" rel="noreferrer">política de privacidade da Together AI</a> e os <a href="https://www.together.ai/terms-of-service" target="_blank" rel="noreferrer">termos do fornecedor</a>.</p>
    <h2>Apoios e dados sensíveis</h2><p>Pedidos de apoio e deficiência autodeclarada permanecem privados por padrão. O estudante escolhe, por turma, se deseja compartilhá-los com docentes e pode revogar o compartilhamento.</p>
    <h2>Seus controles</h2><p>Você pode corrigir informações do perfil, revogar compartilhamentos de apoios e solicitar revisão humana de resultados apoiados por IA. Os canais institucionais, prazos de retenção, exportação e exclusão devem ser informados pela instituição responsável pela implantação.</p>
    <p><Link href="/cadastro">Voltar ao cadastro</Link></p>
  </main>;
}
