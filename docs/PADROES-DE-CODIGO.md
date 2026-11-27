# Padrões de código e protocolo de desenvolvimento

## Protocolo: como desenvolver uma feature

Siga a ordem de dentro para fora. Cada passo só começa com o anterior verde (`npm run check`).

1. **Regra:** identifique as RNs afetadas no documento de regras. Se houver dúvida, registre em "Pontos em aberto" antes de codar.
2. **Domínio:** escreva ou ajuste funções puras em `src/domain/`, com teste em `*.test.ts` citando a RN.
3. **Banco:** se a regra precisa ser garantida, crie uma **nova** migração em `supabase/migrations/` (nunca edite uma já aplicada em produção) e cubra em `supabase/tests/`.
4. **Dados:** se precisar de dado novo, amplie o contrato `AgendaRepository` e implemente nas **duas** versões (mock e Supabase).
5. **Hook:** exponha via `src/queries/` (React Query).
6. **Tela:** componente em `src/features/<feature>/`, com CSS ao lado.
7. **Verificação:** `npm run check` e teste manual no celular (ou DevTools em 390px).
8. **Documentação:** atualize `CHANGELOG.md` e, se for o caso, `docs/REGRAS-DE-NEGOCIO.md` e `docs/ARQUITETURA.md`.

## Convenções

**Organização**
- Dependências só para dentro: `features → queries → data → domain`. O `domain/` não importa React nem Supabase.
- Telas não chamam o repositório diretamente. Usam hooks de `queries/`.
- Um componente por arquivo, com o CSS ao lado (`ClassCard.tsx` + `ClassCard.css`).
- Contextos ficam em arquivos `.ts` separados do componente provedor, para o hot reload funcionar.

**TypeScript**
- Modo estrito, sem `any`. Conversões de tipo (`as`) só na fronteira com dados externos (`data/supabase/rows.ts`).
- Tipos de domínio em `domain/types.ts`. As linhas do banco (snake_case) são convertidas para camelCase em `rows.ts`.

**Nomes**
- Código em inglês. Textos de tela, comentários e documentação em português.
- Componentes em `PascalCase`, hooks com prefixo `useX`, constantes em `UPPER_SNAKE_CASE`.
- Comentários explicam o **porquê** e citam a RN (`// RN-14`).

**Regras de negócio**
- Parâmetros (prazos e limites) ficam só em `domain/policy.ts` no front e espelhados no SQL. Mudou um, mude o outro.
- Mensagens ao usuário ficam só em `domain/messages.ts`.
- Erros de negócio são `BookingError` com código. O banco lança os mesmos códigos.

**Estilo e visual**
- Cores e medidas vêm de `styles/tokens.css`. Não invente cores fora da paleta verde e preto.
- Os nomes de classe CSS seguem os do mock, para facilitar a comparação.
- Mobile first: o CSS base é o do celular, e o layout de site entra em `@media (min-width: 900px)` no fim de cada arquivo CSS. Teste em 390px e em 1280px.
- Use `--safe-top` e `--safe-bottom` em elementos colados nas bordas.
- Evite seletores de tag globais (`header`, `nav`): use classes, para um componente não vazar estilo em outro.

**Segurança**
- Nenhuma chave secreta no front nem no git. Só `.env.example` é versionado.
- Toda tabela nova precisa de RLS. Escrita sensível só por função `security definer` com `set search_path = ''`.

## Checklist de PR

- [ ] `npm run check` passou (tipos, lint, testes do front e do banco)
- [ ] `npm run build` passou
- [ ] Regras novas com teste citando a RN
- [ ] Mock e Supabase implementam o mesmo contrato
- [ ] Testado em 390px (celular) e em 1280px (site)
- [ ] Sem segredo, `console.log` ou código comentado
- [ ] `CHANGELOG.md` atualizado

## Commits

Mensagens curtas no imperativo, com prefixo do tipo:
`feat:` funcionalidade · `fix:` correção · `refactor:` · `test:` · `docs:` · `chore:` (config/deps)

Exemplo: `feat(agenda): destacar aulas com poucas vagas (RN-12)`
