# Reestruturação do Blink Retornos

## O que existe hoje (conferido)
- Uma tela só (`painel`): abas por transportadora, bipagem com 4 categorias, lista com status `pendente`/`devolvido`, botão "Gerar folha" que cria um lote e marca os pacotes como `devolvido`, histórico de folhas.
- Tabelas: `packages` (código, transportadora, categoria, status, lote, arquivado), `return_batches` (lotes, sem edição/exclusão), `package_events` (auditoria gravada por gatilho, só leitura). Equipe logada lê e edita tudo; ninguém apaga.
- A folha exclui avarias. Isso está errado e vai mudar.
- Dados atuais: **10 pacotes, todos categoria Devolução, status `devolvido`, todos ligados a um lote** (4 Shopee, 6 Total Express). **6 lotes** (18/11/2026, com 1, 1, 5, 1, 2 e 1 pacotes). 22 eventos de auditoria.

## Fluxo operacional novo

```text
DEVOLUÇÃO / DUPLICADO / AVARIA      PUDO                       PNR
Entregador devolve -> bipa          Ponto envia -> bipa        Módulo isolado
"Recebido na base"                  "Recebido na base (PUDO)"  (regras a definir)
        |                                  |
        +---- Folha de envio ao SOC (lote) +
                      |
          "Enviado p/ Simões Filho (SOC)"
                      |
        Importar folha -> Conferência
```

Etapas de um pacote: **Na base** -> **Enviado ao SOC**. Mais o estado **Em conferência (legado)** só para os dados antigos.

## Telas (menu lateral, cada módulo separado)
1. **Visão geral** – cartões separados: Devoluções (na base / enviados hoje), PUDO (na base / enviados hoje), PNR (só total). Nada somado entre módulos.
2. **Devoluções** – abas Shopee / iMile / Total Express. Bipagem com Devolução, Duplicado e Avaria. Duas áreas: "Na base" e "Enviados ao SOC".
3. **PUDO** – tela própria com a mesma bipagem de recebimento, mas com seus próprios contadores e listas "Na base" e "Enviados ao SOC".
4. **Envio ao SOC** – escolhe a transportadora e os pacotes que estão na base (Devolução, PUDO, Duplicado e Avaria), gera o lote e baixa a folha. Ordem: Forward, Return, DUPLICADA, AVARIAS. Antes de confirmar, aparece um resumo.
5. **Conferência de folha** – envia um XLSX/CSV. O app mostra:
   - Já enviado ao SOC (com o lote)
   - Ainda na base
   - Não encontrado / não bipado
   - Divergências (outra transportadora, outro Journey Type, linha repetida, código inválido, registro legado)
   Cada grupo abre com os detalhes. Nenhuma linha é descartada. Nada muda de etapa automaticamente: o analista pode marcar como enviados os itens "na base" que escolher, e isso fica registrado. A conferência é salva no histórico.
6. **PNR** – área isolada: bipar código + transportadora + observação, lista própria e exportação própria. Sem etapas e sem entrar na folha do SOC até as regras serem definidas.
7. **Histórico** – lotes de envio, conferências importadas e uma linha do tempo por pacote, com quem fez e quando.

## Exportações
- Folha SOC por lote (formato da referência: No, Tracking Number, District, Scan Time, Weight(kg), Journey Type), que pode ser baixada de novo.
- Planilha completa por módulo (Devoluções, PUDO, PNR) com as etapas e datas.
- Relatório de cada conferência (uma aba por grupo).

## Dados atuais: como serão preservados
- Nenhum registro é apagado ou sobrescrito. A coluna `status` antiga continua como está, marcada como legado.
- Os 10 pacotes vão para a etapa nova **"Em conferência (legado)"**. Não serão considerados enviados ao SOC nem recebidos na base. Uma faixa na tela pede a conferência manual, e para cada um o analista escolhe "Na base" ou "Enviado ao SOC", com registro na auditoria.
- Os 6 lotes continuam visíveis no Histórico como **"Folha antiga (antes da reestruturação)"**, com o vínculo aos pacotes mantido. Não viram automaticamente lotes de envio ao SOC.
- A data de "devolvido" antiga (`returned_at`) é mantida só como informação. Ela não vira data de envio.
- Os 22 eventos ficam intactos, e a auditoria passa a registrar também a mudança de etapa.

## Detalhes técnicos
Migração aditiva (nada é removido nem renomeado):
- Novo tipo `pkg_stage`: `na_base`, `enviado_soc`, `conferencia_legado`. Coluna `packages.stage` com padrão `na_base`. Para as linhas atuais (`status='devolvido'`), o preenchimento será `conferencia_legado`.
- Em `packages`: `received_at`, `received_by_email` (preenchidos com created_at/e-mail em linhas novas), `sent_at`, `sent_by_email`, `shipment_id`. COMMENT marcando `status`, `returned_at`, `returned_by_email` e `batch_id` como DEPRECATED (legado).
- Em `return_batches`: `kind` (`legado` / `envio_soc`, padrão `envio_soc`). Linhas atuais preenchidas com `legado`. Novos envios usam a mesma tabela com `kind='envio_soc'`, e `packages.shipment_id` aponta para ela.
- Novas tabelas `sheet_imports` (arquivo, transportadora, totais, autor) e `sheet_import_rows` (linha original em jsonb, código, Journey Type, resultado, package_id). Leitura e inclusão pela equipe logada, sem edição nem exclusão.
- Nova tabela `pnr_items` (código, transportadora, observação, autor, archived_at) com gatilho de auditoria próprio. Separada de `packages`.
- Tudo com GRANT, RLS e Realtime, como hoje. Sem DELETE para ninguém.
- `returns.ts`: avaria -> "AVARIAS", ordem Forward/Return/DUPLICADA/AVARIAS, parser da folha importada e classificação da conferência. Os testes de "avaria excluída" serão trocados por testes das novas regras (avaria entra como AVARIAS, um teste para cada grupo da conferência).
- Atualizar a memória do projeto, porque a regra antiga de excluir avarias está errada.
- Painel dividido em rotas: `/painel`, `/devolucoes`, `/pudo`, `/envio`, `/conferencia`, `/pnr`, `/historico`.

## Dúvidas antes de implementar
**Planilha**
1. Os cabeçalhos da folha importada são sempre os da referência (No, Tracking Number, District, Scan Time, Weight(kg), Journey Type)? A folha vem do SOC ou é a nossa própria folha de volta?
2. Uma folha mistura transportadoras, ou é sempre uma por transportadora?
3. Na conferência, um item "na base" que aparece na folha deve ser marcado como enviado (com confirmação), ou a conferência só deve informar?
4. Um envio ao SOC deve juntar Devolução e PUDO na mesma folha, ou cada um terá sua folha?
5. Cidade e peso continuam opcionais?

**PNR**
6. O que significa PNR na operação de vocês (ex.: pacote não recebido)? Ele vem de qual transportadora?
7. Qual é o identificador: o mesmo código BR/AWB?
8. PNR tem etapas (aberto -> resolvido)? Vai para o SOC ou entra em alguma folha?
9. Quais campos são obrigatórios (motivo, entregador, data da ocorrência)?

**Geral**
10. Pode existir um botão "voltar etapa" (de enviado para na base) com justificativa obrigatória?
