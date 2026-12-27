# Festi — instruções do projeto

- Leia README, docs/DISCOVERY.md, docs/EXECUTION.md e docs/adr antes de mudanças.
- O titular é Juliano Zilli. Aplique a metodologia vigente de Satortenet: produto → operação → tarefa; hipóteses e fatos separados, fontes e limites, público, JTBD, histórias, aceites, benchmark e validação.
- GitHub é fonte de verdade. Manter documentos e evidências atualizados; usar branches/PR para mudanças de implementação; não sobrescrever mudanças de outros agentes.
- Em 27/12/2026 o titular aprovou o protótipo R08 e solicitou continuidade profissional e integração Satortenet. Leia [handoff de engenharia](docs/engineering/GEMINI_HANDOFF_FESTI_R08.md), [addendum de produto](docs/product/PRD_R08_ADDENDUM.md) e [referência aprovada](docs/design/prototypes/APPROVED.md). Implementação local incremental está autorizada neste escopo; produção, DNS, migrações remotas, despesas, anúncios e publicação exigem autorização específica. Documentos R01–R03 permanecem históricos; decisões R08 prevalecem nos pontos atualizados.
- Não criar autenticação paralela nem duplicar recursos existentes. Reaproveite o contrato central Satortenet e padrões de UX aprovados. Não copie interfaces proprietárias.
- Não publicar credenciais, IDs de sessão, dados pessoais de convidados ou fixtures reais; segredos em mecanismos próprios do ambiente; dados fictícios nos testes.
- Não inventar resultados, entrevistas, volumes, receita, aprovação AdSense ou URLs ativas. Distinguir resultados simulados de aplicação real.
- Referências do hub: https://github.com/jukazilli/7venbox/tree/main/docs.

