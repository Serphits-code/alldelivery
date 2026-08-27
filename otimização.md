# Plano de Otimização de Desempenho

## Status deste documento

Este arquivo serve como plano técnico para melhorias futuras de desempenho no sistema.

- Nenhuma das otimizações descritas aqui foi aplicada neste documento.
- O objetivo é registrar, com clareza, o que fazer, por que fazer, o ganho esperado e a ordem recomendada de execução.
- As sugestões abaixo foram levantadas a partir de auditoria estática do código, do comportamento atual do runtime e dos pontos que já mostraram pressão de CPU, RAM, rede e banco.

---

## Objetivo principal

Extrair o máximo desempenho possível do sistema, reduzindo:

- uso de CPU na VPS
- consumo de RAM do processo Node/Next
- carga desnecessária no PostgreSQL
- quantidade de requests repetitivas por polling
- tamanho de payloads enviados ao navegador
- tempo de resposta nas páginas e APIs mais acessadas

Também faz parte do objetivo preparar a base para escalar melhor no futuro, sem acumular gargalos estruturais.

---

## Visão geral do cenário atual

### Stack atual

- Next.js 15 com App Router
- React 19
- Prisma + PostgreSQL
- PM2 servindo `next start`
- Integrações em tempo real com WhatsApp, SSE e polling
- Parte relevante do painel administrativo depende de atualizações frequentes

### Características que hoje afetam desempenho

- páginas públicas importantes ainda são totalmente dinâmicas
- listagens administrativas carregam muita relação aninhada sem paginação
- existem vários loops de polling no admin, tracking e WhatsApp
- algumas rotas fazem consultas sequenciais dentro de loops
- existem buscas por telefone que impedem bom uso de índice no banco
- a integração com WhatsApp ainda executa muitos upserts e leituras por item
- parte da arquitetura em tempo real ainda depende de memória local do processo, o que limita escala horizontal

---

## Metas de resultado

Ao aplicar este plano, as metas esperadas são:

- reduzir tempo de resposta das páginas públicas principais
- reduzir número total de queries por request nas APIs de catálogo e pedidos
- reduzir volume de polling por usuário conectado
- reduzir picos de CPU durante sincronizações do WhatsApp
- reduzir payloads JSON entregues ao navegador
- reduzir risco de restart por memória no PM2
- deixar o sistema pronto para escalar com mais segurança

---

## Resumo executivo das prioridades

### Prioridade 1: ganhos grandes com baixo ou médio risco

1. Otimizar catálogo público e cardápio para usar cache curto e payload menor.
2. Paginar e “enxugar” APIs administrativas de produtos e pedidos.
3. Normalizar telefone no banco e parar de depender de buscas que quebram índice.
4. Reescrever criação de pedidos para evitar consultas seriais e remover `order.count()`.
5. Reduzir polling em várias telas, usando fallback mais inteligente.

### Prioridade 2: melhorias estruturais de banco e WhatsApp

6. Otimizar listagem de contatos do WhatsApp e reduzir custo de montagem da conversa.
7. Transformar sync do WhatsApp em processamento em lote e, idealmente, assíncrono.
8. Adicionar índices estratégicos nos modelos mais acessados.

### Prioridade 3: preparação para escala e experiência do cliente

9. Reduzir bundle client do catálogo público.
10. Melhorar estratégia de tracking do pedido e do entregador.
11. Otimizar imagens e mídia.
12. Preparar arquitetura para múltiplas instâncias.
13. Adicionar observabilidade para medir ganho real.

---

## 1. Catálogo público e cardápio com cache curto e payload enxuto

### Problema atual

As páginas públicas principais ainda executam consultas dinâmicas a cada request e entregam um conjunto grande de dados ao cliente.

Na prática, isso pesa em quatro pontos ao mesmo tempo:

- banco consultado com frequência alta
- resposta do servidor mais lenta
- payload maior indo para o navegador
- hidratação maior do React no cliente

### Evidências no código

- `src/app/page.tsx` usa `dynamic = 'force-dynamic'`
- `src/app/page.tsx` carrega categorias, produtos completos e configuração de delivery
- `src/app/cardapio/[slug]/page.tsx` também é dinâmico
- `src/components/public/product-grid.tsx` é client component e recebe lista completa de produtos
- `src/components/public/category-filter.tsx` e `src/components/public/featured-carousel.tsx` também trabalham no cliente

### O que fazer

1. Substituir `force-dynamic` por `revalidate` curto onde o negócio permitir.
2. Diminuir o volume de dados buscados na home pública.
3. Separar o que precisa ser entregue ao cliente do que pode ficar só no servidor.
4. Evitar mandar ingredientes, sabores e outras relações completas quando não forem necessárias para a tela inicial.
5. Manter apenas o mínimo interativo como client component.

### Ganho esperado

- melhora relevante de TTFB
- menor pressão no banco
- menos CPU no servidor por request
- menor custo de hidratação no navegador

### Risco e complexidade

Complexidade média.

O principal cuidado é não deixar o cardápio “stale” por tempo demais. O caminho recomendado é cache curto, não cache longo.

### Ordem sugerida

- primeiro a home pública
- depois a página de produto
- por fim os componentes client-side do catálogo

---

## 2. Paginação e payload leve nas APIs administrativas

### Problema atual

As APIs do admin retornam muita informação de uma vez, com várias relações aninhadas e sem paginação.

Isso aumenta:

- tempo de resposta
- consumo de memória no Node
- tamanho do JSON trafegado
- custo de renderização no front administrativo

### Evidências no código

- `src/app/api/admin/products/route.ts` faz `findMany` com categoria, ingredientes, extras, complementos e sabores
- `src/app/api/admin/orders/route.ts` faz `findMany` com itens e várias relações internas
- `src/app/api/print/orders/route.ts` também retorna pedidos completos
- `src/app/admin/pedidos/page.tsx` consulta pedidos e settings em loop
- `src/app/admin/whatsapp/page.tsx` consulta pedidos novos em loop

### O que fazer

1. Criar paginação nas listagens grandes.
2. Criar endpoint leve para listagem e endpoint completo para detalhe.
3. Usar `select` no lugar de `include` quando a tela não precisa do objeto inteiro.
4. Limitar quantidade máxima por página.
5. Reduzir o que o painel busca em cada refresh.

### Ganho esperado

- queda grande no payload das APIs administrativas
- menos uso de memória no processo
- menor travamento em telas com muita informação

### Risco e complexidade

Complexidade média.

Vai exigir ajuste de contrato entre frontend e backend do admin.

### Critério de sucesso

- listagem de pedidos não deve carregar todos os detalhes logo na primeira chamada
- listagem de produtos não deve retornar todas as relações quando a tela só precisa resumão

---

## 3. Telefone normalizado no banco com índice próprio

### Problema atual

Hoje algumas buscas por telefone usam comparação textual ou regex em cima do valor armazenado, o que dificulta ou impede o uso eficiente de índice.

### Evidências no código

- `src/app/api/admin/orders/route.ts` usa `REGEXP_REPLACE` em `customerPhone`
- `src/app/api/public/customer-lookup/route.ts` usa `contains` em telefone

### Por que isso é ruim

Quando a consulta precisa “limpar” o telefone na hora ou procurar por trecho arbitrário, o banco tende a fazer varreduras bem mais caras.

Quanto mais pedidos houver, pior isso fica.

### O que fazer

1. Criar uma coluna normalizada de telefone, contendo só dígitos.
2. Popular essa coluna para dados antigos.
3. Salvar sempre o telefone normalizado junto com o formatado.
4. Indexar a coluna normalizada.
5. Trocar buscas por `contains` e regex por igualdade, prefixo ou estratégia indexável.

### Ganho esperado

- redução forte de custo nas consultas por telefone
- menor CPU no Postgres
- resposta mais rápida em lookup de cliente e filtros de pedido

### Risco e complexidade

Complexidade média.

Precisa de ajuste de schema, backfill e troca dos pontos de escrita e leitura.

---

## 4. Reescrever criação de pedidos para evitar consultas seriais

### Problema atual

Os fluxos de criação de pedido fazem vários `await` dentro de loops, item por item.

Esse padrão cresce mal conforme o número de itens do carrinho aumenta.

### Evidências no código

- `src/app/api/public/orders/route.ts`
- `src/app/api/admin/orders/route.ts`
- `src/app/api/admin/orders/quick/route.ts`

Nos três fluxos aparecem padrões como:

- buscar produto por item
- buscar extra por item
- buscar complemento por item
- ao final consultar `order.count()` para definir número do pedido

### Problemas específicos

1. Muitas queries pequenas e sequenciais.
2. Latência cresce junto com o tamanho do carrinho.
3. `order.count()` é desperdício e ainda pode gerar concorrência ruim.
4. O schema já tem `orderNumber` autoincremental, então a contagem é desnecessária.

### O que fazer

1. Coletar todos os IDs de produtos, extras e complementos antes do loop.
2. Buscar tudo em lote.
3. Montar mapas em memória para validação.
4. Usar o autoincremento já existente do pedido.
5. Avaliar transação para criação do pedido completo.

### Ganho esperado

- menor latência em criação de pedido
- menos round-trips para o banco
- melhor comportamento sob concorrência

### Risco e complexidade

Complexidade média.

Requer cuidado para manter toda a lógica de validação já existente.

---

## 5. Reduzir polling e usar fallback mais inteligente

### Problema atual

Existem vários loops de polling em áreas críticas do sistema.

Mesmo quando fazem sentido, alguns estão frequentes demais ou são redundantes com fluxos em tempo real já existentes.

### Pontos atuais que merecem revisão

- `src/components/public/delivery-banner.tsx`
- `src/app/admin/pedidos/page.tsx`
- `src/components/admin/whatsapp/whatsapp-panel.tsx`
- `src/app/admin/whatsapp/page.tsx`
- `src/app/entregador/page.tsx`
- `src/app/pedido/[id]/page.tsx`

### O que fazer

1. Reduzir frequência onde não é estritamente necessário.
2. Pausar polling quando a aba estiver invisível.
3. Usar backoff quando não houver mudança.
4. Manter polling curto apenas em fluxos realmente críticos.
5. Priorizar push, SSE ou reconciliação seletiva quando já existir canal em tempo real.

### Casos que merecem atenção especial

#### WhatsApp admin

Hoje já existe SSE, mas ainda há polling de apoio. O ideal é deixar o fallback menos agressivo e mais contextual.

#### Tracking de pedido

Durante `em_rota` faz sentido consultar mais vezes. Fora disso, não.

#### Painéis administrativos

Muita tela do admin pode trabalhar com refresh mais espaçado ou sob demanda.

### Ganho esperado

- menos requests por usuário ativo
- menos CPU no servidor
- menos carga no banco e menos JSON trafegado

### Risco e complexidade

Baixo a médio.

O principal cuidado é não prejudicar a sensação de tempo real em telas críticas.

---

## 6. Otimizar a listagem de contatos do WhatsApp

### Problema atual

O módulo de WhatsApp é um dos candidatos mais fortes a consumo constante de CPU e I/O, porque combina:

- polling
- SSE
- sync com fonte externa
- muitas leituras e escritas no banco

### Evidências no código

- `src/app/api/whatsapp/contacts/route.ts` carrega contatos com tags e última mensagem
- depois ainda faz ordenação adicional em memória
- `src/app/api/whatsapp/messages/route.ts` também faz sync inline opcional e várias escritas

### O que melhorar

1. Evitar recalcular preview da conversa toda vez que lista contatos.
2. Manter preview, timestamp e indicadores principais denormalizados no próprio contato.
3. Indexar ordenação principal do contato.
4. Reduzir includes caros em listas.
5. Separar claramente “listar contatos” de “carregar histórico da conversa”.

### Ganho esperado

- menos custo por atualização da lista de chats
- menos trabalho por refresh no painel WhatsApp
- melhor escalabilidade com mais contatos e mensagens

### Risco e complexidade

Médio.

Esse módulo já foi parcialmente otimizado, então o ganho agora vem de refinamento estrutural.

---

## 7. Transformar sync do WhatsApp em processamento em lote e assíncrono

### Problema atual

O sync do WhatsApp ainda executa vários upserts e criações de mensagem em sequência, item por item.

### Evidências no código

- `src/app/api/whatsapp/contacts/route.ts` percorre chats e faz múltiplos upserts e gravações
- `src/app/api/whatsapp/messages/route.ts` percorre mensagens e grava uma a uma

### O que fazer

1. Processar em lote sempre que possível.
2. Reduzir leituras de deduplicação repetidas.
3. Avaliar `createMany`, mapas temporários e dedupe prévio em memória.
4. Se o volume crescer, mover sync pesado para worker/fila.

### Ganho esperado

- menos pico de CPU em sincronizações
- menor tempo de resposta da request que dispara sync
- menor volume de I/O no banco

### Risco e complexidade

Médio a alto.

É uma área sensível porque envolve integridade de mensagens, deduplicação e consistência do histórico.

---

## 8. Índices estratégicos no PostgreSQL

### Problema atual

Alguns modelos importantes têm filtros e ordenações quentes, mas sem índices explícitos suficientes.

### Áreas onde há espaço claro

#### Product

Campos como categoria, ativo, destaque e vendas participam do comportamento de catálogo e listagens.

#### ProductFlavor

`productId` participa de relação quente e não aparece com índice explícito no schema.

#### OrderItem

`orderId` e `productId` são chaves quentes para joins.

#### WhatsAppContact

`instanceId` e `lastMessageAt` são candidatos fortes para índice composto.

### O que fazer

1. Levantar plano de índices por consulta quente real.
2. Criar índices nos campos usados com mais frequência em filtro e ordenação.
3. Revisar índice composto onde houver ordenação por instância + última atividade.

### Ganho esperado

- consultas mais rápidas
- menos custo de ordenação
- menos varredura desnecessária no banco

### Risco e complexidade

Baixo a médio.

Índice ajuda leitura, mas aumenta custo de escrita. Por isso precisa ser guiado pelas consultas mais frequentes.

---

## 9. Reduzir bundle client e hidratação no catálogo público

### Problema atual

O catálogo público ainda transfere bastante responsabilidade para o cliente.

Isso pesa especialmente em celular mais fraco e conexões ruins.

### O que fazer

1. Manter o máximo possível como server component.
2. Deixar client-side apenas o que realmente precisa de estado interativo.
3. Reavaliar busca local no grid quando o catálogo crescer.
4. Considerar uma busca mais leve ou indexada.

### Ganho esperado

- menor JS enviado ao navegador
- melhor tempo de hidratação
- menor consumo de RAM no cliente

### Risco e complexidade

Médio.

O desafio é preservar a experiência atual sem aumentar complexidade demais.

---

## 10. Melhorar tracking do pedido e do entregador

### Problema atual

Tracking combina geolocalização, polling e atualização frequente de estado.

Isso é legítimo para a funcionalidade, mas precisa ser calibrado.

### O que fazer

1. Só consultar com alta frequência quando o pedido estiver realmente em rota.
2. Reduzir polling fora de estados críticos.
3. Pausar ou reduzir quando a aba estiver em segundo plano.
4. Reavaliar se parte do fluxo pode migrar para evento em vez de polling.

### Ganho esperado

- menos requests recorrentes
- menos uso de bateria no cliente móvel
- menos pressão no backend

### Risco e complexidade

Baixo a médio.

---

## 11. Otimização de imagens e mídia

### Problema atual

Ainda existem imagens renderizadas diretamente, sem estratégia mais forte de otimização.

### O que fazer

1. Avaliar migração de imagens públicas principais para solução otimizada.
2. Garantir formatos leves e tamanhos adequados.
3. Priorizar assets realmente críticos para a dobra inicial.

### Ganho esperado

- melhor percepção de carregamento
- redução de banda
- potencial melhora de métricas visuais do front

### Risco e complexidade

Baixo a médio.

Não é a principal prioridade de CPU do servidor, mas ajuda bastante a experiência do usuário.

---

## 12. Preparar arquitetura para múltiplas instâncias

### Problema atual

Hoje o processo roda com uma instância no PM2. Isso simplifica, mas limita escala vertical e horizontal.

Ao mesmo tempo, parte da comunicação em tempo real depende de estado em memória local, então simplesmente aumentar o número de instâncias agora pode criar inconsistência de eventos.

### O que fazer

1. Identificar todos os buses em memória.
2. Externalizar eventos críticos para Redis ou solução equivalente.
3. Só depois avaliar múltiplas instâncias em produção.

### Ganho esperado

- melhor distribuição de CPU
- maior resiliência
- possibilidade de escalar o app sem quebrar tempo real

### Risco e complexidade

Médio a alto.

Isso é melhoria estrutural, não quick win.

---

## 13. Observabilidade antes e durante a otimização

### Por que isso é importante

Sem medir, é fácil gastar tempo otimizando a área errada.

### O que instrumentar

1. tempo por endpoint
2. queries lentas do banco
3. uso de memória do processo Node
4. número de requests por polling e por rota
5. Web Vitals nas páginas públicas
6. tempo de sincronização do WhatsApp

### Resultado esperado

Criar base concreta para decidir o que vale a pena mexer e comprovar o ganho depois.

---

## O que eu faria primeiro na prática

Se a meta for máximo ganho com risco controlado, a ordem recomendada é esta:

1. Catálogo público com cache curto e payload menor.
2. Paginação e payload leve nas APIs do admin.
3. Telefone normalizado e indexado.
4. Criação de pedidos sem `order.count()` e sem queries seriais.
5. Redução forte de polling desnecessário.

Essa sequência tende a entregar o melhor retorno no menor tempo.

---

## Plano por fases

## Fase 1: Quick wins de alto impacto

- catálogo público menos dinâmico
- payload menor em home e página de produto
- paginação de admin produtos e admin pedidos
- redução de polling mais agressivo
- retirada de `order.count()` na criação de pedidos

### Meta da fase 1

Reduzir carga geral do sistema sem reestruturar arquitetura inteira.

---

## Fase 2: Banco e rotas quentes

- telefone normalizado e indexado
- batch loading na criação de pedidos
- índices em Product, OrderItem, ProductFlavor e WhatsAppContact
- listas do WhatsApp mais enxutas

### Meta da fase 2

Atacar os gargalos que crescem junto com a base de dados.

---

## Fase 3: Tempo real e escalabilidade

- sync do WhatsApp com lote/fila
- revisão estrutural de eventos em memória
- preparação para múltiplas instâncias
- observabilidade completa

### Meta da fase 3

Deixar o sistema pronto para escalar com mais usuários, mais pedidos e mais uso simultâneo.

---

## Métricas que devem ser acompanhadas após cada etapa

Depois de cada conjunto de mudanças, acompanhar:

- uso médio e pico de CPU
- uso médio e pico de RAM
- tempo de resposta das rotas públicas
- tempo de resposta das rotas administrativas
- número médio de queries por request nas rotas quentes
- volume de requests por minuto gerado por polling
- tempo de criação de pedido
- tempo de sincronização do WhatsApp

---

## Riscos a evitar durante a implementação

1. Otimizar cedo demais áreas de baixo impacto.
2. Reduzir polling de fluxos críticos sem compensação em push ou fallback.
3. Adicionar índices sem validar padrão real de consulta.
4. Quebrar consistência do WhatsApp ao tentar paralelizar tudo sem critério.
5. Escalar para múltiplas instâncias antes de remover dependências de memória local.

---

## Itens que eu não priorizaria antes dos acima

- micro-otimizações cosméticas no frontend
- refatoração estética sem ganho real de payload, query ou polling
- tuning prematuro do PM2 sem antes atacar código e banco
- cache longo em páginas que precisam refletir operação quase em tempo real

---

## Checklist de execução futura

Quando este plano começar a ser aplicado, seguir esta disciplina:

1. escolher apenas uma frente por vez
2. medir antes
3. aplicar mudança pequena e validável
4. medir depois
5. publicar com rollback claro
6. só então seguir para a próxima frente

---

## Conclusão

O sistema já funciona, mas ainda carrega custos evitáveis em quatro áreas principais:

- catálogo público dinâmico demais
- APIs administrativas pesadas demais
- criação de pedidos com consultas seriais
- tempo real baseado em polling além do necessário

Se a intenção é buscar o máximo desempenho real, a melhor estratégia não é “otimizar tudo ao mesmo tempo”, e sim começar pelos pontos que multiplicam carga hoje.

O caminho mais forte é:

- reduzir payload
- reduzir polling
- reduzir query desnecessária
- indexar corretamente
- preparar o tempo real para escalar de forma limpa

Esse documento pode ser usado como backlog técnico oficial da otimização.