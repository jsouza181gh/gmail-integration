# Paginação em todas as listas — plano

Design aprovado no Figma (componente `Pagination` 29:192, Full/Compact; 10 por página em tudo).

## Regra

- Lista que pode crescer pagina com 10 por página; o paginador some quando tudo cabe numa página.
- Desktop: paginador completo (`1–10 de 377` + `‹ 1 2 3 … 38 ›`). Mobile (≤639px) e colunas estreitas (lista da Caixa): compacto (`‹ Página 1 de 38 ›`).
- Trocar filtro/busca volta para a página 1.
- Fixas: Categorias, Políticas, Fila.

## Backend (total + offset)

Listas sem teto passam a devolver `{items, total}` e aceitam `offset` + `limit` (padrão 10):

| Rota | Antes | Depois |
|---|---|---|
| `GET /api/emails` | cursor `before`, `next_before` | `offset/limit`, `total` |
| `GET /api/emails/relevant` | lista (até 200) | `filter=all|deadline|document`, `offset/limit`, `total` + contagens `all`, `due_soon` |
| `GET /api/documents` | lista (até 500), `before_id` | `offset/limit`, `total`, contagens por classe; filtro `skip_reason` |
| `GET /api/runs` | lista | `offset/limit`, `total` |
| `GET /api/agent/audit` | lista | `offset/limit`, `total` |
| `GET /api/security/events` | lista | `offset/limit`, `total` |
| `GET /api/admin/security/events` | lista | `offset/limit`, `total` |

`src/api/paging.py`: `Page[T]` genérico (Pydantic) + `fetch_page(session, stmt, offset, limit)`.

## Front

- `ui/Pagination.tsx` (Full + Compact; `compact` força o compacto) e `lib/paging.ts` (`pageList`, `usePaged` para paginar no cliente).
- Servidor: Relevantes, Caixa (troca o "Carregar mais"), Documentos, Execuções, histórico do Agente, eventos da Segurança e do Admin.
- Cliente (dados já carregados e pequenos): itens de cada grupo de Aprovações, Regras, Conhecimento, Sessões, Alertas, Contas, Convites, itens dos cards do Chat.

## Verificação

pytest + mypy, web typecheck/lint/test (vitest em série), build; olhar na produção só depois do deploy.
