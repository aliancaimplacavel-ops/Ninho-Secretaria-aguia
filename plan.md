# Plano — Ninho: Secretaria Águia

## Objetivo
Manter a interface e a identidade visual aprovadas para a Secretaria do Clube de Desbravadores Águia. Autenticação e persistência são fornecidas pelo runtime integrado, sem serviço externo de banco ou SDK de terceiros no navegador. O site ainda não foi publicado.

## Arquitetura
- Frontend Vite/JavaScript e backend Node/Express servidos no mesmo domínio.
- Banco MySQL do ambiente, acessado apenas pelo servidor por meio de `DATABASE_URL`.
- OAuth integrado para identidade; perfil, papéis e permissões são mantidos no banco. Cada operação é validada no servidor.
- Migrações SQL idempotentes e versionadas criam perfis, categorias, documentos, agendamentos, notificações, histórico e contatos.
- Endpoint administrativo protegido substitui a antiga gestão de contas. Uma conta precisa autenticar-se primeiro; o Administrador Principal então lhe atribui o papel. Não há convite por e-mail nem migração de senhas.
- Não há cópia dos dados do sistema anterior nesta sessão. Importação futura requer export validado e mapeamento das identidades.
- A publicação é feita por contêiner com `Dockerfile`, build da interface, porta `PORT` e rota de saúde; publicar exige pedido posterior.

## Estrutura
- `index.html`, `src/main.js`, `src/styles.css`: interface do usuário.
- `src/auth.js`, `src/data.js`: adaptadores HTTP same-origin.
- `server/`: OAuth, sessões, autorização e acesso MySQL.
- `migrations/`: SQL MySQL versionado.
- `public/images/`: ativos enviados pelo usuário.
- `Dockerfile`, `package.json`, `pnpm-lock.yaml`, `README.md`: build e instruções de operação.

## Segurança e limites
O browser não recebe credenciais privadas. As consultas SQL são parametrizadas e nomes de recursos são limitados por allowlists. A conta principal não pode ser removida ou rebaixada; administradores atuam apenas com as permissões atribuídas e usuários normais leem documentos públicos ativos. O banco de desenvolvimento é partilhado com a publicação; não executar testes destrutivos. Os documentos podem conter dados de menores e dados sensíveis, que exigem validação do responsável antes de uso real.

## Verificação e entrega
Executar diagnósticos, `pnpm check` e `pnpm build`; revisar autorização no servidor, health endpoint e rotas. Salvar as alterações no repositório canônico. Não publicar sem autorização explícita e não afirmar que há dados reais migrados.
