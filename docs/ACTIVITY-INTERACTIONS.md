# Interações entre estudante e professor

Este documento descreve os formatos de resposta disponíveis no editor e ideias para evoluir o diálogo pedagógico no Travessia. As sugestões ampliam formas de participação; não substituem a revisão humana nem mudam os critérios de aprendizagem.

## Disponível nesta implementação

O professor pode escolher um formato por etapa. Nas perguntas de escolha única ou múltipla, cada alternativa tem seu próprio campo. Os botões permitem adicionar ou remover opções, mostram o total (limite de duas a oito) e mantêm as respostas esperadas junto da opção correspondente:

- **Resposta descritiva:** texto livre para explicar, argumentar ou refletir.
- **Resposta curta:** texto com limite de caracteres.
- **Escolha única ou múltipla:** opções definidas pelo professor.
- **Verdadeiro ou falso.**
- **Preencher espaços:** texto com até cinco lacunas numeradas.
- **Escala de confiança:** estudante sinaliza se precisa de orientação ou se consegue continuar.
- **Código:** estudante escolhe ou informa a linguagem e escreve em uma área monoespaçada. O professor pode limitar a linguagens selecionadas ou liberar qualquer linguagem; também pode permitir que a pessoa escreva outra linguagem. O código é guardado como texto para revisão humana, sem execução ou nota automática.

O editor mostra um resumo do formato escolhido, e esse mesmo resumo aparece em destaque na atividade do estudante. Assim, a pessoa sabe o que fazer antes de responder. A API valida linguagem e conteúdo no envio final.

As respostas esperadas são referências privadas de quem revisa a atividade. A plataforma não corrige automaticamente nem atribui nota. O professor consulta as respostas por etapa e fornece o feedback. Em atividades em grupo, os formatos seguem as regras atuais de rascunho compartilhado e validação da equipe.

## Princípios de interação

1. **Explicar a ação e o próximo passo:** cada pergunta deve dizer o que fazer, em linguagem direta, e indicar se a resposta é obrigatória.
2. **Oferecer alternativas de expressão:** usar formatos adequados ao objetivo da etapa e às tecnologias assistivas, sem obrigar uma única forma de demonstrar aprendizagem.
3. **Dar retorno humano e acionável:** feedback deve apontar evidências do trabalho e um próximo passo possível. A resposta de confiança pode ajudar o professor a priorizar apoio, sem virar nota ou rótulo.
4. **Manter segurança e privacidade:** gabaritos ficam ocultos para estudantes; relatos sensíveis não devem ser solicitados em perguntas comuns.
5. **Manter previsibilidade:** salvamento, avanço, envio final e validação em grupo devem continuar claramente distintos.

## Ideias para próximas etapas

| Interação | Como pode funcionar | Cuidados de acessibilidade e implementação |
|---|---|---|
| Pedido de ajuda por etapa | O estudante escolhe “preciso de orientação”, escreve uma dúvida opcional e define se pode ser compartilhada com o docente | Consentimento explícito, estado de resposta do professor e controle de quem pode ver |
| Revisão por pares guiada | Colegas respondem a critérios curtos, como “um ponto forte” e “uma pergunta” | Participação voluntária, critérios ensinados antes, opção de mediação docente e sem ranking |
| Cenário com caminhos | Uma decisão leva a uma situação seguinte e pode ser tentada novamente | Caminhos compreensíveis por teclado/leitor de tela, retorno formativo e sem penalidade automática |
| Anotações em vídeo ou material | O estudante registra uma pergunta ou comentário associado a um trecho | Alternativa em texto, transcrição, controles acessíveis e sem exigir reprodução automática |
| Comentário de voz | Estudante ou professor grava uma devolutiva curta | Sempre oferecer equivalente textual, controles de gravação acessíveis e consentimento antes do envio |
| Verificação de saída | Ao terminar, o estudante indica o que aprendeu, o que ainda está incerto e qual será o próximo passo | Respostas privadas por padrão, sem transformar autorrelato em nota ou diagnóstico |

Essas ideias são propostas para descoberta e validação com professores e estudantes; não fazem parte do escopo entregue nesta alteração.

## Referências consultadas

- [CAST UDL Guidelines — Action & Expression](https://udlguidelines.cast.org/action-expression/): recomenda variar formas de interação e comunicação e oferecer opções de expressão.
- [MoodleDocs — Questions](https://docs.moodle.org/39/en/Questions): catálogo de formatos, incluindo ensaio, correspondência, resposta curta, múltipla escolha e verdadeiro/falso.
- [H5P — Examples and Downloads](https://h5p.org/content-types-and-applications): exemplos de vídeo interativo, cenários ramificados, questionários e respostas por voz.
- [H5P — Interactive Video tutorial](https://h5p.org/tutorial-interactive-video): demonstra interações contextualizadas ao longo de um vídeo.

As referências inspiram possibilidades; não demonstram por si só que cada formato é apropriado para toda atividade. O professor mantém a decisão pedagógica e os alunos devem poder concluir as tarefas com tecnologias assistivas.
