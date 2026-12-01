# Ninho: Secretaria Águia

Portal da Secretaria do Clube de Desbravadores Águia. A interface usa Vite e JavaScript; o servidor Node atende as rotas da aplicação e o banco MySQL gerenciado guarda os dados. As operações de dados e autenticação são atendidas pelo próprio backend; o navegador não depende de um serviço de banco externo.

## Execução e configuração

O ambiente de hospedagem injeta as credenciais privadas do runtime. `DATABASE_URL`, a chave de assinatura da sessão e os valores do provedor de identidade devem ser lidos apenas pelo processo Node; nunca crie variáveis `VITE_` com credenciais privadas nem comite `.env`. O `.env.example` documenta somente a configuração opcional do primeiro Administrador Principal.

Para desenvolvimento com o ambiente do projeto, use `pnpm install --frozen-lockfile` e `pnpm dev`. O script sobe o backend local na porta 3001, o Vite na porta 3000 e encaminha `/api` ao servidor. `pnpm db:migrate` aplica as migrações versionadas ao banco configurado. O servidor também garante que as migrações pendentes sejam aplicadas ao iniciar.

Configure no ambiente do servidor `NINHO_PRINCIPAL_EMAIL` com o e-mail da conta que será usada no primeiro acesso administrativo. A correspondência é feita com o e-mail devolvido pelo login; apenas o primeiro perfil ativo correspondente será promovido. Sem essa configuração, novos perfis entram como utilizadores normais e nenhum visitante pode reivindicar o papel principal.

## Contas, dados e permissões

O acesso utiliza a identidade autenticada pelo provedor configurado no projeto e guarda os papéis no banco da aplicação. A pessoa precisa autenticar-se no portal uma primeira vez antes de o Administrador Principal lhe atribuir um papel. Não existe senha padrão, cadastro por e-mail/senha local nem envio automático de convites. A aplicação valida o papel e as permissões no servidor em cada operação; os botões da interface não são uma barreira de segurança.

As migrations criam perfis, categorias, documentos, agendamentos, notificações, histórico e contatos públicos. O Administrador Principal não pode ser removido nem rebaixado. Os usuários normais veem apenas documentos públicos ativos e podem enviar pedidos/documentos à secretaria.

Esta sessão não contém uma ligação nem um export dos dados anteriores; nenhuma tabela ou conta foi copiada. As contas e senhas do sistema anterior não são transferidas automaticamente. Se houver dados a importar, faça um export validado, confirme a correspondência entre identidades e revise as regras de acesso antes de importar.

O banco usado no desenvolvimento é o mesmo que será usado pela publicação. Antes de inserir dados reais, valide o Administrador Principal e as permissões. Os modelos de documentos podem conter dados de crianças, endereço e informação de saúde; não use dados reais sensíveis sem aprovação do responsável pelo clube e regras de proteção e retenção.

## Build e hospedagem

`pnpm build` cria `dist/`; o `Dockerfile` compila a interface e inicia o servidor, que serve a aplicação e a API na porta fornecida por `PORT`. `/api/health` verifica o serviço e o banco. O domínio padrão da hospedagem pertence à plataforma; use um domínio próprio para não expor o fornecedor no endereço público. A aplicação só deve ser publicada depois de configurar o primeiro administrador e testar os fluxos com contas de cada papel.
