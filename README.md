# Ninho: Secretaria Águia

Portal da secretaria do Clube de Desbravadores Águia, com interface em módulos (Vite/JavaScript) e Supabase Auth/Postgres. A hospedagem do frontend é estática; o Vercel não recebe nem precisa de uma chave de serviço do Supabase.

## Pré-requisitos

Crie projetos nas contas do Supabase, GitHub e Vercel. O arquivo da imagem está em `public/images/clube-aguia-background.jfif`; ela é servida pelo próprio site. Nunca publique `.env` ou a chave `service_role`/secret no GitHub. O `.env.example` contém apenas nomes de variáveis.

## Configurar o Supabase

1. Crie um projeto Postgres e aplique todo o SQL de `supabase/migrations/20261130000000_ninho.sql` no SQL Editor. O SQL ativa RLS e concede apenas as operações cobertas por políticas explícitas. Não substitua as políticas por acesso público total.
2. Em Authentication, habilite login por e-mail/senha, desabilite cadastro público e configure o URL Site/Redirect para a origem Vercel. A função de convite usa e-mail; configure um SMTP confiável para as mensagens de convite.
3. Crie a conta do primeiro responsável em Authentication → Users e confirme o e-mail. No SQL Editor, promova essa conta usando o e-mail exato:

```sql
update public.profiles p
set role = 'principal',
    full_name = 'NOME DO ADMINISTRADOR PRINCIPAL',
    permissions = '{"addCategory":true,"addDoc":true,"editDoc":true,"deleteDoc":true,"downloadDoc":true,"useTemplate":true,"printDoc":true,"addArchive":true,"removeArchive":true,"scheduleDoc":true,"viewNotifs":true,"publishDoc":true}'::jsonb
from auth.users u
where p.id = u.id and lower(u.email) = lower('EMAIL_DO_PRINCIPAL');
```

A migração não cria usuários nem senhas padrão. Confirme que exatamente uma linha foi atualizada antes de sair do SQL Editor.

4. Publique `supabase/functions/manage-users` com a Supabase CLI. Mantenha a verificação JWT habilitada. A função valida o usuário chamador e exige o papel `principal`; os secrets administrativos permanecem no Supabase. Convites dependem da configuração de SMTP. A criação de convite, alteração de permissões e remoção não podem ser feitas por usuários normais nem por outros administradores.
5. No Authentication → URL Configuration, inclua URLs de redirecionamento necessárias para domínio Vercel de produção e Preview.

## Desenvolvimento local

```bash
corepack pnpm install
cp .env.example .env.local
# preencher VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY com os valores públicos do projeto
corepack pnpm dev
```

A URL pública e a chave anon/publishable são valores de frontend. A proteção dos dados depende das políticas RLS. A chave `service_role` jamais deve receber prefixo `VITE_` nem ser configurada no navegador.

## GitHub e Vercel

Suba o conteúdo do projeto para um repositório GitHub próprio. Importe esse repositório no Vercel. A configuração `vercel.json` usa `pnpm install --frozen-lockfile`, `pnpm build` e publica `dist`. Configure no Vercel, em Environment Variables, `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` para Production e para Preview; depois faça novo deploy. Nunca comite o `.env.local`.

## Uso e limites

A página inicial só mostra o WhatsApp e Facebook depois que o Administrador Principal preencher os contatos nas Configurações. Usuários normais podem ler/baixar somente documentos públicos não arquivados e enviar conteúdo/pedidos. Os dados permanecem no Supabase; backups devem ser feitos pelo painel/rotina do Supabase antes de operar documentos reais.

O HTML recebido incluía credenciais demonstrativas, persistência local e uma política Supabase permissiva. Esses elementos não são reutilizados. Os modelos podem conter campos de endereço, tipo sanguíneo e alergias de menores: evite inserir dados reais sensíveis até o responsável do clube confirmar as regras de acesso, retenção e proteção aplicáveis.
