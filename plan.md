# Plano — Ninho: Secretaria Águia

## Objetivo
Refatorar o HTML recebido em uma aplicação web modular para a secretaria do Clube de Desbravadores Águia. Preservar as telas e operações descritas pelo usuário, substituir autenticação/persistência inseguras e preparar o código para GitHub, Supabase e Vercel. Não conectar a contas externas nem publicar sem autorização posterior.

## Arquitetura
- Frontend estático com Vite e JavaScript em módulos, estilos separados e dependência oficial `@supabase/supabase-js`.
- Supabase Auth para sessão; Postgres para perfis, permissões, categorias, documentos, agendamentos, notificações, histórico e configurações.
- RLS habilitado em todas as tabelas acessíveis pela API. Regras de leitura/escrita validam papel e permissão no banco; esconder botões no cliente é apenas UX, não controle de segurança.
- Função Supabase Edge protegida por JWT para operações de gestão de contas que exigem privilégio de serviço. A chave `service_role` fica somente nos secrets da função; o navegador recebe apenas URL e chave pública anon/publishable.
- Primeiro Administrador Principal é configurado manualmente durante o setup, sem usuário/senha padrão no repositório. Essa conta não pode ser removida nem rebaixada pelos fluxos normais do app.
- Deploy Vercel como site estático, com build `pnpm build`, saída `dist` e variáveis públicas do Supabase configuradas no painel. SQL/migrações e função Edge acompanham o projeto para configuração no Supabase.

## Estrutura prevista
- `index.html`: ponto de entrada e metadados.
- `src/main.js`: arranque, navegação e composição da tela.
- `src/styles.css`: tema e estilos responsivos.
- `src/lib/supabase.js`: cliente e tratamento de configuração ausente.
- `src/auth/`: sessão e verificação de papel.
- `src/data/`: consultas e mutações agrupadas por domínio.
- `src/ui/`: componentes/diálogos e renderização segura de texto.
- `public/images/`: foto de fundo enviada pelo usuário, copiada localmente.
- `supabase/migrations/`: esquema, permissões, políticas RLS, triggers de auditoria e funções SQL.
- `supabase/functions/`: operação administrativa de contas, sem segredo no frontend.
- `public/manus-routes.json`: manifesto de rota requerido pelo Preview.
- `.env.example`, `.gitignore`, `vercel.json`, README de configuração/deploy, `package.json` e lockfile.

## Design
Reutilizar a linguagem já aprovada no HTML: painel institucional escuro, verde-esmeralda, tipografia sem serifa, fundo fotográfico do Clube com sobreposição escura para contraste. A tela pública permanece limpa, com nome do clube e ações de login/WhatsApp/Facebook; a secretaria logada é responsiva, com navegação e módulos administrativos.

## Segurança e limites
Remover as credenciais demonstrativas e a sessão/permissões falsas em `localStorage`; não criar política RLS aberta. Escapar/renderizar como texto todo conteúdo fornecido por usuários, validar formulários e impedir que o cliente atribua a si mesmo papel/permissões. Não guardar tokens de serviço nem senhas no GitHub. O HTML atual só armazena conteúdo textual e gera download/impressão; este plano não inventa upload/armazenamento de anexos. Os modelos incluem campos pessoais e potencialmente de saúde de menores; dados reais desse tipo só devem ser usados depois de o responsável validar acesso e proteção de dados.

## Verificação e entrega
Verificar diagnósticos JavaScript/HTML/CSS/JSON, build de produção, presença do manifesto e referências aos assets; rever a migração e as regras RLS. Entregar o diretório pronto para revisão/conexão ao GitHub e fornecer instruções de configuração do projeto Supabase e deploy Vercel. Não divulgar URL de Preview como URL publicada e não afirmar que houve deploy externo sem confirmação.