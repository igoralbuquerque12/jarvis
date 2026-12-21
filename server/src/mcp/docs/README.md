# Módulo MCP

O Jarvis como servidor [MCP](https://modelcontextprotocol.io): as mesmas ferramentas que o assistente usa no WhatsApp (via n8n), acessíveis pelo Claude, ChatGPT, Gemini e qualquer cliente MCP. Explicação passo a passo da mudança: `docs/changes/2026-12-20-mcp-conectores-ia.md`.

## Endpoints

| Rota | Quem chama | Proteção |
|---|---|---|
| `POST /mcp` | apps de IA (JSON-RPC, Streamable HTTP, stateless) | Bearer: token OAuth ou chave `jrv_...` |
| `GET` / `DELETE /mcp` | — | sempre 405 (não há stream nem sessão) |
| `GET /.well-known/oauth-protected-resource[/mcp]` | apps de IA (descoberta, RFC 9728) | público |
| `GET /.well-known/oauth-authorization-server` | apps de IA (descoberta, RFC 8414) | público |
| `/api/auth/mcp/register`, `/authorize`, `/token` | apps de IA (OAuth do plugin `mcp` do better-auth) | OAuth; `authorize` passa antes pelo portão |
| `GET /mcp-connections/me` | web, tela Apps conectados | sessão |
| `PATCH` / `DELETE /mcp-connections/me/:id` | web, editar permissões e desconectar | sessão |
| `GET` / `POST /mcp-connections/me/consent` | web, tela de autorização (`/conectar`) | sessão |

A URL que o usuário cola no app é `https://<API_DOMAIN>/mcp`.

## Autenticação

- **Chave pessoal** (`Authorization: Bearer jrv_...`): para CLIs e SDKs que aceitam cabeçalho. Libera todos os grupos de ferramentas.
- **OAuth** (Claude, ChatGPT, Gemini): o app se cadastra sozinho (DCR), o usuário entra e autoriza em `/conectar`, e o app troca o código (com PKCE) por uma chave de acesso de 1 hora e um token de renovação de 30 dias. A cada renovação o par antigo ainda vale por 60 s e depois expira (rotação com folga para renovações em paralelo; a folga não é prorrogada).
- O token só vale com uma linha em `mcp_connections` para (perfil, app). Desconectar apaga as chaves e a linha; a próxima chamada recebe 401.
- Sem chave válida: 401 com `WWW-Authenticate: Bearer resource_metadata=".../.well-known/oauth-protected-resource/mcp"`, que é o que dispara o fluxo OAuth nos apps.

O **portão** (`McpAuthorizeGateService`, montado no `main.ts` antes do `/api/auth`) garante que o plugin só recebe usuários logados e que a tela de autorização aparece sempre (`prompt=consent`). Dois hooks do better-auth (`auth/utils/mcp-oauth-hooks.util.ts`) recusam a troca de um código que ainda espera confirmação e, na renovação, encurtam o par antigo para 60 s (`MCP_REFRESH_REUSE_GRACE_SECONDS`). No "Cancelar", a URL de volta é montada pelo Jarvis para devolver o `state` ao app.

## Permissões

Escolhidas pelo usuário na tela de autorização, por app, e editáveis em Configurações › Apps conectados:

| Permissão | Libera |
|---|---|
| `events` | ferramenta `events` (lembretes) |
| `finance` | ferramenta `finance` |
| `knowledge` | ferramenta `database_information` + `list_knowledge_bases` |
| `whatsapp` | `send_whatsapp_message` |

Por padrão vêm marcadas `events`, `finance` e `whatsapp`. `knowledge` é opt-in, porque as bases podem ter senhas e o app envia o que lê para o provedor dele. `get_context` está sempre disponível. O web repete os valores e os rótulos em `web/src/features/connections/mcp-permissions.ts`.

## Ferramentas

- **Catálogo** (`ASSISTANT_TOOLS`): uma tool MCP por operação (`create_event`, `list_transactions`, `search_knowledge`...), com JSON Schema gerado dos `fields`, filtrada pelo plano (mesmo filtro do n8n) e pelas permissões. A execução passa por `AssistantToolDispatcherService.executeForProfile` e pelos mesmos handlers do n8n.
- **Só no MCP:** `get_context` (nome, fuso, hora atual, WhatsApp vinculado, permissões), `list_knowledge_bases` (índice das bases) e `send_whatsapp_message` (mensagem para o próprio WhatsApp, gravada no histórico como mensagem do Jarvis).
- Sem `browser_search`: os apps têm busca própria.
- Erros dos handlers voltam como resultado `isError` com `{ "error": { "code", "message", "fields"? } }`, nos mesmos códigos do n8n. Tool inexistente ou fora da permissão é erro de protocolo (-32602).
- Os textos do catálogo citam blocos do prompt do n8n; no MCP eles são trocados pela tool equivalente (`MCP_PROMPT_TAG_REPLACEMENTS`).

## Limites e manutenção

- 120 requisições por minuto por perfil em `/mcp` (`MCP_RATE_LIMIT`) e 10 `send_whatsapp_message` por minuto (`MCP_WHATSAPP_RATE_LIMIT`).
- Plano mínimo do MCP: `MCP_MIN_PLAN` (hoje o gratuito). Subir esse número torna o MCP pago.
- Todo dia às 4h (`McpOauthCleanupSchedule`): apaga tokens com a renovação vencida e apps cadastrados há mais de 24 h que ninguém autorizou.

## Adicionar uma ferramenta

Uma ferramenta nova no catálogo do assistente aparece sozinha no MCP **depois** de ganhar uma permissão em `MCP_TOOL_PERMISSIONS` (`constants/mcp-permissions.constant.ts`). Sem isso ela fica escondida no MCP, e o `mcp-permissions.constant.spec.ts` falha. Se for um grupo novo, acrescente-o também em `MCP_PERMISSIONS` e no arquivo de permissões do web.
