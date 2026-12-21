# Jarvis como servidor MCP: conectar ao Claude, ChatGPT e Gemini

Data: 2026-12-20 | Versão: 1.2.0 → 1.3.0

## Contexto

Até aqui, o único jeito de conversar com o Jarvis era o WhatsApp. O dono do projeto queria usar as mesmas ferramentas (lembretes, finanças, bases de conhecimento) de dentro do Claude, do ChatGPT e do Gemini. Esses três apps aceitam **conectores MCP**.

Três palavras aparecem o tempo todo neste documento:

- **MCP (Model Context Protocol)**: um padrão aberto para um app de IA descobrir e usar ferramentas de outro sistema. O app chama uma URL HTTPS (aqui, `https://<API_DOMAIN>/mcp`) com mensagens JSON-RPC: `tools/list` pergunta "quais ferramentas existem?" e `tools/call` diz "execute esta, com estes argumentos". Quem raciocina é o modelo do app; o Jarvis só executa.
- **OAuth**: o padrão de "Entrar com Google", só que aqui o Jarvis faz o papel do Google. O app de IA nunca recebe a senha do usuário. Ele recebe uma **chave de acesso** (access token) emitida pelo Jarvis depois que o usuário faz login e clica em Autorizar.
- **Token de renovação** (refresh token): a chave de acesso vale 1 hora. Quando ela vence, o app troca o token de renovação por uma chave nova, sem incomodar o usuário.

O pedido foi expor as mesmas tools do n8n, **sem** o `browser_search` (os três apps já têm busca na web própria). A tool de envio de mensagem passou a se chamar `send_whatsapp_message`, porque fora do WhatsApp a resposta normal vai para o chat do app, e mandar algo para o WhatsApp vira uma ação explícita.

Decisões do dono: inatividade de **30 dias** antes de pedir reconexão; MCP **liberado em todos os planos**, com um plano mínimo configurável para o futuro; e permissões por app resolvidas da forma mais segura (detalhes em *Decisões importantes*).

## O que foi feito

O backend ganhou o módulo `mcp/`. Ele publica o endpoint `/mcp`, que fala o protocolo MCP e entrega as tools do catálogo do assistente, filtradas pelo plano do usuário e pelas permissões daquele app. O login dos apps usa o plugin `mcp` do better-auth, que transforma o Jarvis num servidor OAuth. Por cima do plugin entraram um **portão** (para sempre exigir login e confirmação na ordem certa) e dois reforços de segurança. O banco ganhou as tabelas do plugin e uma tabela de conexões com as permissões. No web entraram a página **Conectar** (login + tela de autorização) e a tela **Apps conectados** (editar permissões e desconectar). O n8n e o fluxo do WhatsApp não mudaram.

### Os fluxos novos, passo a passo

**Fluxo 1: conectar um app (uma vez por app).** Exemplo com o Claude:

```
Usuário no Claude          Claude (servidores)              API do Jarvis                     Web do Jarvis
──────────────────         ───────────────────              ─────────────                     ─────────────
cola a URL /mcp ─────────► POST /mcp (sem chave) ─────────► 401 + "as regras estão em
                                                            /.well-known/oauth-protected-resource/mcp"
                           GET /.well-known/... ──────────► "quem autoriza sou eu: authorize,
                                                            token e register ficam em /api/auth/mcp/*"
                           POST /api/auth/mcp/register ───► cadastra o app, devolve client_id
                           abre o navegador em
                           /api/auth/mcp/authorize ───────► PORTÃO: sem login? ─────────────► /conectar → /login?next=...
                                                                                              usuário entra
                                                            ◄──────────────────────────────── volta para o authorize
                                                            PORTÃO: força prompt=consent
                                                            plugin guarda um "pedido pendente"
                                                            e manda o navegador para ───────► /conectar?consent_code=...
                                                                                              TELA DE AUTORIZAÇÃO
                                                                                              (app, "Volta para", conta,
                                                                                               4 permissões)
                                                            POST /mcp-connections/me/consent ◄ clica Autorizar
                                                            salva as permissões e devolve
                                                            o endereço de volta com um código
volta ao Claude ◄───────── recebe ?code=... ◄──────────────────────────────────────────────── navegador vai para claude.ai
                           POST /api/auth/mcp/token
                           (código + prova PKCE) ─────────► access token (1 h) + refresh token (30 dias)
"Conectado"
```

**Fluxo 2: usar uma tool.** O usuário pede no chat "me lembra amanhã às 9h de pagar o boleto":

```
Claude ── POST /mcp  tools/call create_event  (Authorization: Bearer <access token>)
      └─► McpAuthGuard: o token existe, não venceu e o app tem conexão? → Profile, plano e permissões
          → McpServerService: limite de requisições, protocolo MCP
          → McpToolsService: a tool está no plano E nas permissões?
          → AssistantToolDispatcherService.executeForProfile (o MESMO dispatcher do n8n)
          → EventsToolService (o MESMO handler do n8n)
      ◄── resultado em JSON; o Claude responde no chat
No dia seguinte, às 9h, o cron de eventos manda o lembrete no WhatsApp, como sempre.
```

**Fluxo 3: renovar a chave (automático).** Depois de 1 hora, o `/mcp` responde 401. O app chama `POST /api/auth/mcp/token` com o refresh token e recebe um par novo. O par antigo ainda vale por 60 segundos e depois morre (rotação). Essa folga existe para o caso de o app renovar duas vezes em paralelo ou perder a resposta e tentar de novo. Se o app ficar 30 dias sem renovar, o refresh token vence e o usuário conecta de novo (2 cliques, porque já está logado).

**Fluxo 4: mudar o que o app pode usar, ou desconectar.** Em Configurações › Apps conectados, editar as permissões vale na próxima chamada do app, sem reconectar. Desconectar apaga as chaves daquele app para aquele usuário: a próxima chamada recebe 401.

**Fluxo 5: terminal e código.** Claude Code, Gemini CLI, Cursor e a API da OpenAI aceitam cabeçalho HTTP. Para eles não há OAuth: usam a chave pessoal `jrv_...` (Configurações › Chaves de API) em `Authorization: Bearer`. A chave libera todas as ferramentas.

## Explicação por partes

### 1. Banco: onde ficam apps, chaves e permissões

**Necessidade.** O plugin de OAuth precisa guardar os apps cadastrados, as chaves emitidas e o histórico de autorizações. E o Jarvis precisa guardar o que cada app pode usar, por usuário.

**Como resolve.**

- `server/prisma/schema.prisma` ganhou quatro modelos. `OauthApplication`, `OauthAccessToken` e `OauthConsent` pertencem ao plugin: os nomes de campo seguem o schema dele, e só os nomes das tabelas (`oauth_application`, `oauth_access_token`, `oauth_consent`) são nossos. `McpConnection` (`mcp_connections`) é nossa: uma linha por par (perfil, app), com a lista `permissions`, o `lastUsedAt` e a regra de unicidade `[profileId, clientId]`. **Sem essa linha, o token do app é recusado**, mesmo que seja válido.
- `server/prisma/migrations/20261220120000_add_mcp_oauth/` cria as tabelas, índices e chaves estrangeiras (tudo com `ON DELETE CASCADE`: apagar o usuário ou o perfil limpa o resto).

### 2. Ajustes no que já existia, para servir a dois "clientes"

**Necessidade.** Todo o caminho das tools assumia uma *run* do WhatsApp (`runId`). Pelo MCP não existe run: o usuário vem do token.

**Como resolve.**

- `assistant/services/assistant-tool-dispatcher.service.ts` foi dividido em dois. `execute(runId, ...)` continua sendo o caminho do n8n e só descobre o perfil pela run. `executeForProfile(profile, ...)` é o caminho comum: confere o plano de novo e chama o handler. O MCP usa só o segundo.
- `assistant/tools/tool-handler.ts`: o `runId` do contexto ficou opcional. O único handler que o usa (busca nas bases, para o log) já lidava com isso.
- `assistant/assistant.module.ts` passou a exportar o serviço de tools e o dispatcher, para o módulo `mcp` usar.
- `core/utils/translate-m2m-error.util.ts`: a tradução de erros para o formato `{ error: { code, message, fields? } }` saiu de dentro do `M2mExceptionFilter`. Assim o n8n e o MCP mostram ao modelo exatamente os mesmos códigos (`validation_error`, `not_found`...). O filtro agora só chama essa função.
- `redis/services/rate-limit.service.ts` ganhou `consume`, um limite de N requisições por janela. O `check` antigo (uma por minuto) continua igual.

### 3. O Jarvis como servidor de login (OAuth)

**Necessidade.** Os apps de chat só aceitam uma URL. A identificação do usuário tem que ser por OAuth, com o Jarvis emitindo as chaves.

**Como resolve.** O better-auth, que já cuida do login do site, tem um plugin `mcp` que cria os endpoints de OAuth: cadastro automático de apps, autorização, troca de código por chave e renovação.

- `auth/services/better-auth.service.ts` liga o plugin. A página de login e a de confirmação são a mesma página `/conectar` do web; PKCE é obrigatório; o escopo padrão inclui `offline_access` (sem ele o plugin recusa a renovação); a chave vale 1 hora e a renovação, 30 dias. O serviço também ganhou métodos que o resto do código usa: os dois documentos de descoberta, a leitura de um pedido pendente pelo `consent_code` e o registro da decisão (aceitar ou negar).
- `auth/constants/mcp-oauth.constant.ts` reúne os valores que ligam plugin, portão e web: caminhos, validade das chaves e escopos.
- `auth/types/mcp-oauth.types.ts` descreve o pedido pendente e os poucos endpoints do plugin que chamamos direto do servidor.
- `auth/utils/mcp-oauth-hooks.util.ts` traz **dois reforços** que o plugin não faz sozinho. Lendo o código dele, vimos que (a) um código ainda esperando confirmação podia ser trocado por chave direto no endpoint de token, e (b) ao renovar, o par antigo continuava válido até vencer. O primeiro hook recusa a troca enquanto o pedido espera confirmação. O segundo, depois de uma renovação bem-sucedida, encurta a validade do par antigo para 60 segundos (`MCP_REFRESH_REUSE_GRACE_SECONDS`) e nunca prorroga esse prazo, mesmo que o token antigo seja reusado dentro da janela.

### 4. O portão e os documentos de descoberta

**Necessidade.** Sozinho, o plugin tem dois comportamentos que não servem ao Jarvis:

1. Depois do login, ele tenta continuar o fluxo **dentro da chamada de login**, redirecionando direto para o app. No Jarvis o site e a API ficam em endereços diferentes e o login é uma chamada em segundo plano, então isso quebraria.
2. Ele só mostra a tela de confirmação se o app pedir (`prompt=consent`). Como qualquer um pode cadastrar um app, um app falso poderia mandar um usuário já logado direto de volta para si, com o código, sem tela nenhuma.

**Como resolve.**

- `mcp/services/mcp-authorize-gate.service.ts` é um middleware que roda **antes** do better-auth no `GET /api/auth/mcp/authorize`. Sem sessão, manda para `/conectar` com a mesma query, e a página cuida do login. Com sessão mas sem a query ajustada, redireciona para a mesma URL com `prompt=consent` e o escopo `offline_access`. Com tudo certo, deixa passar para o plugin.
- `mcp/utils/normalize-authorize-query.util.ts` é a regra pura do ajuste: força a confirmação, garante `offline_access` e descarta escopos desconhecidos. O Jarvis autoriza pelas permissões da tela, não por escopos OAuth.
- `server/src/main.ts` monta o portão antes do `/api/auth`.
- `mcp/controllers/mcp-well-known.controller.ts` serve os "cartões de visita" na raiz do domínio, onde os apps procuram: `/.well-known/oauth-protected-resource` (com e sem o sufixo `/mcp`) diz que o `/mcp` é protegido pelo próprio Jarvis; `/.well-known/oauth-authorization-server` lista os endpoints de OAuth.

### 5. O endpoint `/mcp`: quem é você, que tools vê, como executa

**Necessidade.** Receber as mensagens MCP, identificar o usuário, montar a lista de tools daquele usuário e executar.

**Como resolve.**

- `mcp/guards/mcp-auth.guard.ts` + `mcp/services/mcp-auth.service.ts` respondem "quem é você?". Um Bearer que começa com `jrv_` é a chave pessoal: todas as permissões. Qualquer outro é procurado como token OAuth. Para valer, ele precisa existir, não ter vencido, pertencer a um app ativo, a um perfil ativo e a uma `McpConnection`. Sem token válido, a resposta é 401 com o cabeçalho `WWW-Authenticate`, que dispara o Fluxo 1 nos apps. O guard também confere o plano mínimo (`MCP_MIN_PLAN`, hoje o gratuito).
- `mcp/services/mcp-server.service.ts` fala o protocolo, usando o SDK oficial `@modelcontextprotocol/sdk` (Streamable HTTP). Ele é *stateless*: cada requisição cria seu próprio servidor MCP, sem sessão. O Jarvis nunca empurra nada para o app, então não há conexão para manter aberta. Antes de tudo aplica o limite de 120 requisições por minuto por perfil. GET e DELETE em `/mcp` respondem 405.
- `mcp/services/mcp-tools.service.ts` monta a lista de tools: o catálogo do plano (o mesmo filtro que o n8n recebe), cortado pelas permissões da conexão, mais as tools que só existem no MCP. Cada operação do catálogo vira **uma tool MCP com nome próprio** (`create_event`, `list_transactions`...). Executar passa pelo dispatcher comum. Erro de handler volta como resultado com `isError`, para o modelo ler o código e corrigir; tool inexistente ou fora da permissão é erro de protocolo.
- `mcp/utils/mcp-tool-definition.util.ts` converte um descritor do catálogo em definição MCP: JSON Schema a partir dos `fields`, dicas de leitura e exclusão (`list_*` = só leitura, `delete_*` = destrutiva, para os apps pedirem confirmação) e a troca dos blocos que só existem no prompt do n8n (`<perfil_do_usuario>`, `<bases_de_conhecimento>`, `<eventos_em_cache>`) pelo equivalente no MCP.
- `mcp/services/mcp-helper-tools.service.ts` + `mcp/constants/mcp-helper-tools.constant.ts` criam as três tools só do MCP. `get_context` traz nome, fuso e hora atual, que o n8n põe no prompt. `list_knowledge_bases` traz o índice das bases. `send_whatsapp_message` manda uma mensagem para o próprio WhatsApp, com limite de 10 por minuto, e a grava como mensagem do Jarvis no histórico, para o assistente do WhatsApp ter contexto se o usuário responder.

### 6. Conexões e permissões (backend da tela de autorização)

**Necessidade.** A tela de autorização precisa saber quem está pedindo, e a decisão do usuário precisa virar permissões gravadas.

**Como resolve.**

- `mcp/services/mcp-connections.service.ts` é o coração dessa parte. `getConsentRequest` lê o pedido pendente pelo `consent_code`. Ele só vale para o usuário a quem foi emitido e só enquanto espera decisão; qualquer outra coisa responde 404. `decideConsent` registra a decisão no plugin e, **só depois** que o código foi emitido, grava as permissões. No "Cancelar", a URL de volta ao app é montada pelo Jarvis (`mcp/utils/build-access-denied-redirect.util.ts`), porque a do plugin perde o `state` que o app mandou (a RFC 6749 exige devolvê-lo) e quebra quando o endereço de volta já tem query string. Também lista, edita e revoga conexões e faz a limpeza diária.
- `mcp/controllers/mcp-connections.controller.ts` expõe isso com sessão: `GET /mcp-connections/me`, `GET|POST /mcp-connections/me/consent`, `PATCH|DELETE /mcp-connections/me/:id`.
- `mcp/constants/mcp-permissions.constant.ts` define os quatro grupos (`events`, `finance`, `knowledge`, `whatsapp`), os que vêm marcados por padrão e qual permissão libera cada tool do catálogo. Uma tool nova no catálogo sem entrada aqui **fica escondida no MCP** até alguém decidir, e um teste acusa a falta.
- `mcp/dto/*`, `mcp/entities/mcp-connection.view.ts`: entrada validada e formato de resposta. A view mostra o **host de retorno** (`claude.ai`), que é a parte confiável; o nome do app é declarado pelo próprio app.
- `mcp/schedules/mcp-oauth-cleanup.schedule.ts` roda todo dia às 4h: apaga tokens com a renovação vencida e apps cadastrados há mais de um dia que ninguém nunca autorizou.
- `mcp/mcp.module.ts` junta tudo e está registrado no `app.module.ts`.

### 7. Web: página Conectar e tela Apps conectados

**Necessidade.** O usuário precisa de um lugar para entrar e autorizar durante a conexão, e de um lugar para ver e controlar os apps conectados.

**Como resolve.**

- `web/src/features/connections/connect-page.tsx` (rota pública `/conectar`) decide o que mostrar pela URL. Com `client_id` e `redirect_uri`: se não há sessão, manda para `/login?next=...`; se há, volta o navegador para o authorize da API. Com `consent_code`: mostra a tela de autorização. Sem nada disso: "Link de conexão incompleto".
- `web/src/features/auth/login-page.tsx` aceita `?next=` (só caminhos internos, para um link forjado não mandar ninguém para outro site) e troca o subtítulo quando o login é para conectar um app. `auth-layout.tsx` ganhou um rodapé configurável e uma coluna um pouco mais larga.
- `web/src/features/connections/components/mcp-permission-list.tsx` + `mcp-permissions.ts`: a lista de interruptores, usada na tela de autorização e no modal de edição. "Bases de conhecimento" mostra um aviso quando ligada.
- `web/src/features/settings/pages/connected-apps-page.tsx` (rota `/configuracoes/apps-conectados`, aba nova em Configurações): a lista de apps (`mcp-connection-row.tsx`), o modal de permissões (`mcp-permissions-modal.tsx`) e o cartão "Como conectar", com a URL e o passo a passo por app.
- `services/mcp-connections.service.ts`, `hooks/use-my-mcp-connections.ts`, `hooks/use-mcp-consent-request.ts` e os tipos em `types/api.ts` seguem o padrão de serviço, hook e tipo do web. `index.css` ganhou as classes das telas novas, e `icons.tsx` ganhou o ícone `IconPlug`.

### 8. Testes

- Backend, em `server/src/mcp/tests/`: conversão do catálogo (nomes únicos e válidos, nenhum bloco do n8n vazando, schema e dicas), ajuste da query do authorize, permissões (toda tool do catálogo mapeada; bases desligadas por padrão), autenticação (chave pessoal, token OAuth, token vencido, app desativado, conexão inexistente, perfil inativo), lista e execução das tools por plano e permissão, tools auxiliares, conexões (pedido de outro usuário, aceitar só grava depois do plugin, negar não cria nada, revogar) e o portão.
- `mcp-server.service.spec.ts` sobe um Express de verdade com o SDK e faz `initialize`, `tools/list` e `tools/call` por HTTP.
- Fora do módulo: os hooks de OAuth (`auth/utils/mcp-oauth-hooks.util.spec.ts`), a tradução de erros e o `consume` do limite de requisições. O spec do dispatcher cobre o caminho sem run.

## Decisões importantes

- **Uma tool MCP por operação**, em vez do `executar_ferramenta` genérico do n8n. Os apps de chat escolhem melhor com nome e JSON Schema próprios. São 37 tools com tudo liberado: 34 do catálogo e 3 auxiliares.
- **Permissões na nossa tela, não em escopos OAuth.** Os apps pedem escopos fixos e não deixam o usuário escolher. A escolha precisava estar na tela do Jarvis, e é gravada em `mcp_connections`.
- **Bases de conhecimento desligadas por padrão.** Elas podem ter senhas e documentos, e o que o app lê vai para os servidores da Anthropic, da OpenAI ou do Google. Lembretes, finanças e WhatsApp vêm ligados.
- **Confirmação sempre, mesmo se o app não pedir.** O cadastro de apps é aberto (é assim que Claude e ChatGPT funcionam), então o clique em Autorizar é a proteção real. A tela mostra o host de retorno porque o nome do app é declarado por ele.
- **PKCE obrigatório.** É o que impede um código roubado no caminho de virar chave. Os conectores do Claude, do ChatGPT e do Gemini usam PKCE. Um cliente configurado à mão que não use PKCE (é o que pode acontecer no painel admin do Gemini Enterprise) não vai conseguir conectar.
- **Renovação de 30 dias, com rotação e 60 s de folga.** Cada renovação gera um par novo com mais 30 dias, e o anterior morre 60 segundos depois. Apagar na hora derrubaria a conexão quando o app renova em paralelo ou repete uma renovação cuja resposta se perdeu. A folga nunca é prorrogada. Na prática, o app fica conectado enquanto é usado.
- **Plano mínimo do MCP é o gratuito** (`MCP_MIN_PLAN` em `mcp/constants/mcp.constant.ts`). Para virar recurso pago, basta subir esse número; as tools já são filtradas por plano.
- **Servidor MCP stateless e `Server` de baixo nível do SDK.** O `McpServer` de alto nível só aceita schemas Zod, e o catálogo do Jarvis já é JSON Schema montado por usuário.
- **Textos do catálogo adaptados por substituição**, não reescritos. Os textos foram afinados para o agente do WhatsApp. Mexer neles mudaria o comportamento lá; trocar só as referências aos blocos do prompt mantém o n8n intacto.
- **O cache de eventos é compartilhado.** Criar, listar ou apagar lembretes pelo MCP atualiza o mesmo cache que o WhatsApp usa como `<eventos_em_cache>`. É de propósito: pular o cache no MCP deixaria o WhatsApp com lembretes apagados no cache.
- **A regra das bases agora está escrita em quatro lugares**: diretiva, descritor da tool, nó *Build prompt* do n8n e instruções do MCP (`MCP_INSTRUCTIONS`). Os quatro precisam ficar em sincronia.
- **Limitação conhecida:** o plugin guarda as chaves de acesso em texto no banco, como já faz com as sessões do site. Isso não se altera sem trocar de plugin.

## Mudanças não previstas

- **Migration gerada por diff.** O `prisma migrate dev` falhou porque o Postgres local de dev não tem a extensão `vector`, e uma migration antiga (`add_knowledge_rag`) está marcada como falha nele desde 15/12. O SQL foi gerado comparando o schema antigo (git) com o novo, e validado num Postgres `pgvector` temporário: as 20 migrations aplicaram, sem diferença para o `schema.prisma`. **O banco local de dev continua com essa migration antiga falhada**; isso é anterior a esta mudança e não foi mexido.
- **Erro de tipo antigo** em `database-information/services/knowledge-indexer.service.spec.ts:105` (aparece no `tsc` com specs). Não foi corrigido, por estar fora do escopo.
- O login ganhou `?next=` e o `AuthLayout` ganhou duas opções; os dois foram necessários para a página Conectar reaproveitar o login existente.
- A varredura final (revisão de código + QA no navegador) gerou quatro ajustes: o limite de requisições passou a contar e definir o prazo numa transação única do Redis (antes, uma queda de conexão entre as duas chamadas podia deixar o perfil bloqueado para sempre); a rotação ganhou a folga de 60 s; o "Cancelar" passou a devolver o `state`; e a tela de autorização ficou mais compacta (marca menor, botões lado a lado) para o botão Autorizar caber na tela no desktop, com o e-mail quebrando linha no celular. A aba de Configurações também passou a rolar até a aba ativa no celular.

## Como verificar

1. **Testes:** em `server/`, `npm test` (todas as suítes) ou `npm test -- src/mcp`.
2. **Descoberta (qualquer ambiente):** `GET https://<API_DOMAIN>/.well-known/oauth-protected-resource/mcp` deve devolver `resource = https://<API_DOMAIN>/mcp`. Um `POST /mcp` sem chave deve dar 401 com o cabeçalho `WWW-Authenticate`.
3. **Com a chave pessoal:** crie uma chave em Configurações › Chaves de API e rode o MCP Inspector (`npx @modelcontextprotocol/inspector`), apontando para `https://<API_DOMAIN>/mcp` com o cabeçalho `Authorization: Bearer jrv_...`. Liste as tools e chame `get_context`.
4. **No Claude (produção):** Configurações › Conectores › Adicionar personalizado, URL `https://<API_DOMAIN>/mcp`. Clique em Conectar, entre, confira a tela de autorização e autorize. Peça no chat "quais lembretes eu tenho?". O app aparece em Configurações › Apps conectados.
5. **Desconectar:** em Apps conectados, a lixeira corta o acesso; a próxima pergunta no Claude pede para conectar de novo.

**Deploy:** a migration roda sozinha no serviço `migrate`. Não há variável de ambiente nova: usam-se `BETTER_AUTH_URL` (vira o emissor do OAuth e precisa ser `https://<API_DOMAIN>`) e `WEB_ORIGIN` (onde fica a página `/conectar`). O n8n não muda, e backend e web podem subir juntos como sempre.
