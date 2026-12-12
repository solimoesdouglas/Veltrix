# Veltrix — site

Versão do Veltrix com login e dados na nuvem, para hospedar no GitHub Pages.

## O que tem aqui

- `index.html`: o app (o mesmo da versão no Claude).
- `site.js`: tela de login, salvamento na nuvem (Supabase) e leitura dos índices.
- `config.js`: endereço e chave pública do seu projeto Supabase.
- `supabase/setup.sql`: cria a tabela dos seus dados com acesso só do próprio usuário.
- Índices: o próprio navegador busca CDI, Selic e IPCA no Banco Central uma vez por dia e guarda uma cópia no aparelho. `scripts/indices.py` e o fluxo manual do GitHub Actions ficam como alternativa (hoje o Banco Central recusa os servidores do GitHub).

## Configurar o Supabase (uma vez)

1. Em supabase.com, abra o projeto e vá em **SQL Editor > New query**. Cole o conteúdo de `supabase/setup.sql` e clique em **Run**.
2. Em **Authentication > URL Configuration**, coloque o endereço do site em **Site URL** (ex.: `https://SEU-USUARIO.github.io/veltrix/`) e adicione o mesmo em **Redirect URLs**.
3. Em **Project Settings > API**, copie a **Project URL** e a chave **anon / publishable** para `config.js`.

## Como funciona o rendimento automático

Aplicações em "CDB e Renda Fixa" e "Tesouro Direto" com a rentabilidade preenchida (ex.: `110% do CDI`, `CDI + 2%`, `IPCA + 6%`, `12,5% a.a.`) e títulos "Tesouro Selic" têm o saldo recalculado sozinho com os índices do Banco Central. O valor é **bruto** (antes do IR). Se você atualizar o saldo à mão, o automático desliga para aquela aplicação; o botão "Atualizar pelo índice" religa.

## Levar dados da versão do Claude

Na versão do Claude, aba **Importar e backup > Baixar backup**. No site, entre na conta e use **Restaurar backup** com esse arquivo.
