# TODO — Ninho: Secretaria Águia

- [x] Identidade visual. Usar a fotografia recebida como fundo local com sobreposição escura e como logomarca circular; manter contraste, favicon e layout responsivo.
- [x] Login e adaptadores. Remover o SDK externo do browser; disponibilizar autenticação OAuth integrada, sessão protegida por cookie e adaptadores HTTP same-origin. Fluxo de login redireciona à identidade configurada e retorna para o site.
- [x] API e autorização. Implementar servidor de aplicação, sessão autenticada, validação de papel/permissão por operação, allowlist de tabelas, queries parametrizadas e proteção da conta principal.
- [x] Banco e migrações. Criar migração MySQL versionada para perfis, categorias, documentos, agendamentos, notificações, histórico e configurações. Migração inicial aplicada ao banco vazio, sem apagar dados existentes.
- [x] Gestão de contas. Usuários precisam autenticar-se primeiro; o principal pode atribuir papel/permissões ou desativar perfil. Desativação não elimina a identidade externa nem dados históricos.
- [x] Funcionalidades da secretaria. Manter documentos/categorias, publicação/arquivo, busca/ordenação, modelos, agendas, pedidos/notificações, histórico, contatos e regras por papel no servidor.
- [x] Execução integrada. Iniciar Vite e API no Preview, servir build e API no contêiner, fornecer `/api/health` e configurar proxy same-origin.
- [x] Apresentação sem créditos visíveis. Ocultar o selo visual, manter interface sem texto de autoria e remover o nome dos provedores das instruções voltadas a usuários. Referências técnicas de integração permanecem apenas onde são necessárias ao runtime.
- [ ] Bootstrap do Administrador Principal. Configurar o e-mail exato da primeira conta no ambiente protegido e concluir um login real para validar o perfil principal. Sem essa configuração os logins novos recebem papel normal.
- [ ] Teste funcional de ponta a ponta com contas de cada papel. O fluxo OAuth foi verificado até o redirecionamento; não foi concluída uma sessão real do usuário.
- [ ] Migração de conteúdo legado. Não há export disponível nesta sessão; dados e senhas antigos não foram copiados. Qualquer importação requer export validado, mapeamento de identidades e revisão do responsável.
- [ ] Publicação. Build de contêiner e health path estão configurados, mas não publicar até pedido explícito e conclusão do bootstrap/testes. Para ocultar a plataforma do endereço público, será necessário domínio próprio.
- [x] Verificação técnica. `pnpm check` e `pnpm build` passaram. Endpoints de saúde e sessão respondem corretamente no Preview; a base de dados contém apenas tabelas da migração inicial.

## Pendências para uso real

Falta fornecer o endereço de e-mail exato da conta usada como primeiro Administrador Principal, concluir autenticação real e testar os fluxos. O banco do Preview e o publicado são compartilhados. Não inserir dados reais de menores ou dados sensíveis sem validação de acesso, proteção e retenção.
