# Veltrix — site

Versão do Veltrix com login e dados na nuvem, para hospedar no GitHub Pages.

## O que tem aqui

- `index.html`: o app (o mesmo da versão no Claude).
- `site.js`: tela de login, salvamento na nuvem (Supabase) e leitura dos índices.
- `config.js`: endereço e chave pública do seu projeto Supabase.
- `app.js`: jeito de app no celular (instalação, barra inferior), tela **Mercado** com notícias e cotações, e alertas de alta e baixa.
- `fatura-pdf.js`: lê a fatura do cartão em PDF no próprio aparelho (usa o PDF.js, em `vendor/`, baixado só na hora de importar).
- `sw.js`, `manifest.webmanifest`, `icons/`: o que faz o site virar app instalável e receber notificações.
- `supabase/functions/mercado/index.ts`: busca notícias e cotações e envia as notificações.
- `supabase/mercado.sql`: tabelas dos alertas e a checagem automática a cada 15 minutos.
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

## Ligar a tela Mercado e as notificações (uma vez)

1. **Tabelas e checagem automática:** no Supabase, **SQL Editor > New query**, cole o conteúdo de `supabase/mercado.sql` e clique em **Run**.
2. **Função:** em **Edge Functions > Deploy a new function > Via Editor**, dê o nome `Mercado` (o endereço deve terminar em `/functions/v1/Mercado`; se usar outro nome, coloque `funcaoMercado: "nome"` em `config.js`), cole o conteúdo de `supabase/functions/mercado/index.ts` e clique em **Deploy**.
3. Ainda na função `mercado`, abra **Details** e **desligue** a opção **Verify JWT** (ou "Enforce JWT verification"). Clique em **Save**. Sem isso a checagem automática não consegue chamar a função.

As chaves das notificações são criadas sozinhas na primeira vez. Não precisa configurar nada além disso.

## Instalar no celular

- **iPhone (iOS 16.4 ou mais novo):** abra o site no **Safari**, toque em **Compartilhar** > **Adicionar à Tela de Início**. Abra pelo ícone novo, vá em **Mercado > Cotações e alertas > Ativar notificações**.
- **Android:** abra no **Chrome** e toque em **Instalar** (no aviso do site ou no menu ⋮). Depois **Mercado > Cotações e alertas > Ativar notificações**.

## Como funcionam os alertas

A cada 15 minutos o Supabase confere o Ibovespa, o dólar, o bitcoin e os ativos da sua carteira (ações, FIIs e cripto cadastrados em Investimentos, mais os que você escolher acompanhar). Se a variação do dia passar do limite escolhido (padrão: Ibovespa 2%, dólar 1%, bitcoin 5%, seus ativos 3%) ou o preço passar de um valor que você definiu, chega uma notificação como "📉 Ibovespa cai 3,0% hoje". Cada aviso vem uma vez por dia por ativo. Cotações do Yahoo Finance (podem ter atraso de até 15 minutos); notícias do InfoMoney e do Google Notícias.

## Segurança: saída automática

Ao **fechar a aba do navegador ou o app** no celular, o login é esquecido e o Veltrix pede para entrar de novo. Atualizar a página (F5) não pede login.


Depois de **60 minutos sem usar** o Veltrix (sem tocar, digitar ou rolar a tela), a conta sai sozinha e pede o login de novo. Vale também ao reabrir o app ou o site depois desse tempo. O que estava pendente é salvo antes de sair.

## Usar sem internet

- Entre **uma vez com internet** no aparelho. Depois disso, sem internet, o Veltrix abre e aceita a **mesma senha** (ela é conferida no aparelho por um resumo seguro; a senha em si não fica guardada).
- Tudo o que você lançar sem internet fica guardado no aparelho, mesmo se fechar o app.
- Quando a internet voltar (com o app aberto ou na próxima vez que abrir), ele envia tudo sozinho para a nuvem.
- Se trocar a senha em outro aparelho, entre uma vez com internet para atualizar a cópia offline.

## Lembretes de contas a pagar

Com as notificações ligadas, o Veltrix avisa **5 dias antes, 3 dias antes e no dia** do vencimento de cada conta a pagar em aberto da aba Contas (inclusive as que se repetem todo mês), em todos os perfis. O aviso chega a partir das 8h (horário de Brasília). Dá para desligar em **Mercado > Cotações e alertas > Contas a pagar**.

## Segurança

Reforços aplicados (dezembro/2026):

- **Função `Mercado`**: a verificação automática (`acao: "verificar"`) só aceita chamadas com o segredo do agendador (`x-vx-cron`), guardado na tabela `vx_sistema`. Inscrições de notificação só aceitam endereços dos serviços oficiais (Google, Apple, Mozilla, Microsoft), no máximo 10 aparelhos por conta; o teste de notificação tem limite de 1 a cada 30 s; mensagens de erro não expõem detalhes internos.
- **Banco**: rode `supabase/seguranca.sql` uma vez no SQL Editor. Ele cria o segredo do agendador, refaz o agendamento com o segredo, impede que o usuário altere o histórico de alertas, limita o tamanho dos dados e confirma que todas as tabelas estão com RLS.
- **App**: política de conteúdo (CSP) que só deixa o app falar com o próprio site, o Supabase do projeto e o Banco Central; bloqueio de abertura dentro de outro site (iframe); cores e números de backups importados são validados; exportação CSV protegida contra fórmulas; links de notícias só `http(s)`; resumo da senha offline com 600 mil rodadas (atualiza sozinho no próximo login com internet); senha nova com no mínimo 8 caracteres.

Recomendado no painel do Supabase (Authentication): manter **Confirm email** ligado, **Minimum password length = 8** e, se aparecerem cadastros falsos, ligar o **CAPTCHA**.

## Proventos da carteira (dividendos, JCP e rendimentos)

Na tela **Mercado > Proventos** aparecem as datas com, os pagamentos e quanto você deve receber das ações e FIIs cadastrados em Carteira (dados do Status Invest, guardados por 12 horas). Uma vez por dia, a partir das 9h, chega um resumo no celular quando um ativo da carteira anuncia proventos, tem data com ou paga. Dá para desligar na própria tela. Basta atualizar o código da função `Mercado`; não precisa rodar SQL novo.

## Lançar pelo Telegram

Mande mensagens como "gastei 85 no mercado", "farmácia 120 no cartão Nubank", "tênis 600 em 3x no cartão", "recebi 3.500 de salário" ou "comprei 100 PETR4 a 38,50 dia 10/12" para o bot (a data é opcional: ontem, dia 10, 10/12, 10 de dezembro, na segunda). Ele entende a frase, escolhe a categoria (aprende com os seus lançamentos anteriores) e o lançamento entra no Veltrix quando o app abre.

Configuração (uma vez):
1. No Telegram, fale com **@BotFather**, mande `/newbot`, escolha um nome e um usuário terminado em `bot`. Ele responde com um **token**.
2. No Supabase: **Edge Functions > Secrets > Add new secret**, nome `TELEGRAM_BOT_TOKEN`, valor = o token.
3. **SQL Editor**: rode `supabase/telegram.sql`.
4. Atualize o código da função `Mercado` com `supabase/functions/mercado/index.ts` e clique em Deploy.
5. No Veltrix: **Menu > Lançar pelo Telegram > Conectar Telegram** e toque em Iniciar no Telegram.

Comandos do bot: `/ajuda` (exemplos) e `/desfazer` (apaga o último lançamento que o app ainda não juntou).

## Privacidade, termos e cookies (LGPD)

- `privacidade.html` e `termos.html`: Política de Privacidade e Termos de Uso, linkados no login, no Menu e em Importar e backup > Sua conta. Ao mudar o texto de forma importante, troque `TERMOS_VER` em `site.js`: todos precisam aceitar de novo.
- Cadastro só com o aceite marcado; contas antigas aceitam uma vez ao entrar (data e versão ficam no `user_metadata`).
- Aviso de cookies: o app não usa cookies, só armazenamento essencial; a escolha fica em `vx_cookies` e pode ser mudada em Menu > Cookies.
- Fontes servidas pelo próprio site (`fonts/`), sem chamar o Google.
- **Excluir minha conta** (Importar e backup > Sua conta): a função `Mercado` apaga `vx_kv`, `vx_alertas`, `vx_push`, a ligação do Telegram e o login.
