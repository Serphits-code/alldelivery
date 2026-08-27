# Especificação Técnica do Fluxo de Pedidos e Gestão de Usuários — AllDelivery

Este documento descreve detalhadamente a arquitetura, o fluxo de pedidos de ponta a ponta e a gestão inteligente de usuários (clientes) por meio de seus números de telefone (WhatsApp) no ecossistema AllDelivery.

---

## 1. Visão Geral dos Tipos de Pedido

O AllDelivery suporta três modalidades de pedidos organizados ao longo do sistema:
1. **`delivery` (Entrega)**: O pedido é preparado, enviado via motoboy cadastrado e monitorado em tempo real por posicionamento geográfico (coordenadas `latitude` e `longitude`).
2. **`retirada` (Balcão)**: O pedido é feito pelo cliente na plataforma para ser buscado no estabelecimento. Dispensa as etapas de endereço e geolocalização. O status final exibido ao cliente é `Pronto para Retirada` (`pronto_retirada`), mapeado administrativamente como `Balcão`.
3. **`local` (Mesa/Comanda)**: Pedidos feitos diretamente dentro do restaurante por garçons ou via mesas e comandas digitais (mapeados por meio do modelo `Comanda`).

---

## 2. Fluxo de Compra do Usuário (Plataforma Web/Mobile)

O checkout do usuário é implementado de forma modular e dinâmica por meio de um sistema de estágios progressivos no frontend.

### Estágios de Checkout

```mermaid
graph TD
    A([Início no Carrinho]) --> B{Escolha: Entrega ou Retirada?}
    
    B -- Entrega --> C[Estágio 1: Identificação]
    B -- Retirada --> C
    
    C --> D[Busca do Cliente via Telefone / Lookup]
    D --> E{Tipo de Pedido?}
    
    E -- Entrega --> F[Estágio 2: Endereço]
    E -- Retirada --> I[Estágio 3: Pagamento e Revisão]
    
    F --> G[Estágio 2.1: Ajuste de Pin em Mapa]
    G --> H[Cálculo de Polígono de Entrega / Delivery Zone]
    H --> I
    
    I --> J[Envio do Pedido via API / POST /api/public/orders]
    J --> K{Pagamento via PIX?}
    
    K -- Sim & Confirmação via WhatsApp --> L[Redireciona para /pedido/id/pix]
    K -- Sim & Auto ou Não-PIX --> M[Redireciona para /pedido/id]
```

#### Estágio 1: Seleção de Tipo (`orderType`)
O cliente seleciona entre as opções de **Entrega** ou **Retirada**. Esta decisão altera dinamicamente os passos seguintes (eliminando etapas de coordenadas para retirada).

#### Estágio 2: Identificação (`identify`)
O usuário fornece seu telefone e nome.
- **Formatação de Máscara Brasileira**: No campo de telefone, aplica-se automaticamente a máscara brasileira `(XX) X XXXX-XXXX`.
- **Lookup Inteligente (Autocomplemento)**: Ao digitar pelo menos 10 dígitos, o sistema realiza uma requisição assíncrona ao endpoint `GET /api/public/customer-lookup?phone={telefone}` (com os caracteres não numéricos previamente higienizados).
  - Se um histórico correspondente for encontrado no banco de dados, os dados de perfil (Nome) e até 5 endereços anteriormente cadastrados (com nome, número, referência e coordenadas) são retornados.
  - O sistema preenche o nome automaticamente e disponibiliza um carrossel rápido com os endereços históricos sugeridos para seleção imediata, pulando digitações demoradas.

#### Estágio 3: Seleção e Geocodificação de Endereço (`address` — Exclusivo para Entrega)
O cliente pode optar por três caminhos de seleção:
1. **Endereço do Histórico**: Seleção das sugestões trazidas pelo lookup ou gravadas localmente. Encaminha o cliente diretamente para a etapa do Pin do mapa.
2. **Uso de GPS**: Ativa a geolocalização do navegador por meio de `navigator.geolocation.getCurrentPosition`. As coordenadas de latitude e longitude colhidas são passadas ao microsserviço de geocodificação reversa `GET /api/public/geocode?lat=...&lng=...` para sugerir e autocompletar o nome da rua.
3. **Endereço Manual**: Permite que o cliente digite o endereço desejado. Ao continuar, executa uma chamada de geocodificação direta `GET /api/public/geocode?address={endereco_completo}` para obter as coordenadas previstas.

#### Estágio 4: Confirmação Precisa do Pin de Localização (`pin` — Exclusivo para Entrega)
A fim de garantir que a rota do entregador seja calculada corretamente, o cliente visualiza um mapa contativo (`PinConfirmMap`) onde há um Pin arrastável sobre a localização sugerida.
- O usuário posiciona o pin exatamente sobre a sua residência.
- O clique de confirmação envia as coordenadas finais `lat/lng` para a API de validação: `GET /api/public/delivery-zone?lat=...&lng=...`.
- **Cálculo de Inclusão por Ray-Casting (ponto em polígono)**: O backend consulta no banco de dados todas as áreas geográficas ativas (`DeliveryZone`) contendo geometrias armazenadas em formato GeoJSON polígono (`delivery_zones.geometry`). O algoritmo matemático de Ray-Casting calcula se o ponto pertence ao interno do polígono:
  $$\text{Intersect} = (y_i > y) \neq (y_j > y) \land \left(x < \frac{(x_j - x_i) \cdot (y - y_i)}{y_j - y_i} + x_i\right)$$
  Se sim, a zona de entrega é adotada, associando a taxa cobrada correspondente (`deliveryFee`) ao pedido. Caso contrário, o usuário é alertado que o local encontra-se fora do perímetro atendido, impedindo o avanço inconveniente.

#### Estágio 5: Pagamento e Revisão (`payment`)
Apresenta-se o resumo final do subtotal e taxa cobrada com caixas de seleção do pagamento:
- **Opções**: PIX, Dinheiro, Cartão de Crédito ou Cartão de Débito.
- **Regras para Dinheiro**: É obrigatório especificar o valor do troco (`changeFor`). O sistema valida local e remotamente se o valor do troco fornecido é estritamente maior ou igual à soma final do pedido.
- **Observações**: Permite registrar notas de preparo gerais (ex: "Sem cebola", "Campainha quebrada").

---

## 3. Pós-Checkout e Rastreamento em Tempo Real

Uma vez clicado em "Finalizar pedido", a plataforma submete um `POST /api/public/orders` consolidando todos os dados da venda.

1. **Persistência de Estados**:
   - Os dados do pedido (número gerado incrementalmente, totais, itens e subitens) são persistidos no PostgreSQL com status inicial `novo`.
   - O endereço utilizado é adicionado ao histórico local do navegador (`useAddressHistoryStore`), e o perfil é gravado locally em `useCustomerProfileStore`.
   - O carrinho do cliente é completamente esvaziado.
2. **Redirecionamento Inteligente**:
   - Se o pagamento for por PIX e as preferências do administrador demandarem confirmação externa por aplicativo de conversas, o usuário é enviado à tela `/pedido/[id]/pix`.
   - Pedidos comuns ou com pix automático enviam o cliente à rota `/pedido/[id]`.
3. **Notificação Push em Tempo Real (Web Push %%% VAPID)**:
   - Na página de acompanhamento, o usuário é convidado a permitir notificações de navegador.
   - O sistema registra um Service Worker nativo (`/sw.js`) e sincroniza a subscrição push gerando chaves simétricas de criptografia (`p256dh` e `auth`) com o backend através de `POST /api/public/order-notifications`. O cliente passa a receber avisos visuais imediatos em seu dispositivo no momento em que seu pedido é despachado ou finalizado.
4. **Atualizações de Tela (Short Polling)**:
   - Mantém uma verificação periódica curta a cada 5 segundos buscando atualizações de status do pedido em `GET /api/public/orders/[id]`.
   - **Caso o status seja `em_rota`**: O sistema ativa uma busca mais rápida (a cada 3 segundos) em `GET /api/public/driver-location?orderId=[id]` para obter a exata coordenada do entregador designado e desenhar interativamente a sua rota em direção ao endereço no mapa do cliente (`TrackingMap`).

---

## 4. O Fluxo Administrativo (Painel de Pedidos Kanban)

Os proprietários e gerentes de cozinha acompanham e transitam todos os pedidos no painel administrativo por meio de um sistema visual de colunas Kanban interativas alimentado por tecnologia Drag-and-Drop (Dnd-Kit).

```
┌─────────────────────────────────────────────── Kanban de Gerenciamento ──────────────────────────────────────────────┐
│  ┌───────────────────┐     ┌───────────────────┐     ┌───────────────────┐     ┌─────────────────────────────┐        │
│  │ Novos Pedidos     │     │ Em Preparo        │     │ Em Rota           │     │ Entregues                   │        │
│  │                   │     │                   │     │                   │     │                             │        │
│  │ 📑 Pedido #42      │ ──> │ 📑 Pedido #42      │ ──> │ 📑 Pedido #42      │ ──> │ 📑 Pedido #42                │        │
│  │                   │     │                   │     │                   │     │                             │        │
│  └───────────────────┘     └───────────────────┘     └───────────────────┘     └─────────────────────────────┘        │
│                                                                                                                       │
│  ┌─────────────────────────────────────────────── Estágio Balcão ──────────────────────────────────────────────────┐  │
│  │  [📦 Balcão] — Pedidos Prontos para Retirada (Estágio terminal para modalidade Retirada)                         │  │
│  └─────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘  │
└───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Mecânicas de Restrição de Transição**:
  - Pedidos marcados localmente como `retirada` não podem ser movidos para as colunas `em_rota` ou `entregue` normais (que exigem motoboys). Eles se fixam na linha especial de entrega do **Balcão** (`pronto_retirada`).
  - Pedidos marcados como `comanda` (local de mesa) têm controle restrito, devendo ser mantidos nas fases apropriadas de preparo internos ou no quadro de comandas ativas.
- **Rastreabilidade de Tempos (Métricas de Desempenho Interno)**:
  À medida que os pedidos transitam pelo Kanban, disparadores assíncronos invocam requisições patch de alteração de status em `/api/admin/orders/[id]/status` atualizando campos do banco PostgreSQL de modo incremental:
  - `preparedAt`: Gravado no instante em que transita de Novo para Preparo.
  - `sentAt`: Gravado quando o pedido sai para Rota de Entrega.
  - `readyForPickupAt`: Registrado assim que o produto é disponibilizado no Balcão para retirada física.
  - `deliveredAt`: Salvamento executado quando o pedido é finalizado em mãos com sucesso.
  O sistema exibe ao lado de cada cartão o tempo transcorrido exato de permanência em cada estágio (Ex: "Preparo há 12min", "No Balcão há 5min"), auxiliando na otimização operacional da equipe.
- **Fila de Impressão Direta (AllDelivery Print - Electron/Desktop)**:
  O gerenciador Next.js estabelece um canal persistente com conexões externas por Server-Sent Events (SSE) através do manipulador `/api/print/events`. Quando ocorrem eventos de rede `order_status_changed`, uma instrução de carga estruturada é despachada quase instantaneamente ao software desktop AllDelivery Print, habilitando a impressão física automática em múltiplas saídas de bobinas de 80mm de acordo com as colunas (Cozinha para "Em Preparo", Expedição para "Em Rota", e assim por diante).

---

## 5. Gestão de Usuários por Número de Telefone

O AllDelivery implementa uma arquitetura híbrida inteligente para gerenciar os dados cadastrais, histórico e relacionamentos de clientes, possuindo como chave principal o **número de telefone**. Isso dispensa a necessidade de senhas ou cadastros tradicionais penosos no lado do consumidor.

### As Duas Camadas de Gestão de Usuários

O sistema gere inteligência sobre os clientes atuando em duas linhas principais de modelagem de dados no banco PostgreSQL:

```
                          ┌───────────────────────────┐
                          │   Histórico de Pedidos    │
                          │      (Tabela orders)      │
                          └─────────────┬─────────────┘
                                        │
                                        │ (Busca e sugere no Checkout)
                                        ▼
    ┌────────────────────────────────────────────────────────────────────────┐
    │                       PONTO CHAVE: NÚMERO DE TELEFONE                  │
    │                   Padrão Normalizado (11 dígitos ou DDD)                │
    └───────────────────────────────────┬────────────────────────────────────┘
                                        │
                                        │ (Monitoramento / Notas pelo Admin)
                                        ▼
                          ┌───────────────────────────┐
                          │   Customer Contact Profile│
                          │   & WhatsApp Contacts     │
                          └───────────────────────────┘
```

#### Camada 1: Histórico de Consumo Descentralizado (`Order`)
Como as ordens de pedido carregam os campos de dados individuais de entrega do cliente de maneira explícita, o sistema não exige que a conta esteja associada a um ID fixo de usuário final para recuperar dados de navegação passada.
No momento da digitação do telefone, o motor do AllDelivery busca na tabela `orders` todas as ocorrências correspondentes àquele número purificado de símbolos. A partir dessas linhas, ele obtém em tempo real:
- O nome mais recente cadastrado.
- Uma lista refinada e única com até 5 endereços geocodificados usados no passado para a entrega, evitando duplicidades através da junção de endereço, número de residência e coordenadas correspondentes.

#### Camada 2: Perfis Administrativos (`CustomerContactProfile` & `WhatsAppContact`)
Por trás da interface, os administradores mantêm um controle estruturado por meio do módulo de contatos.

1. **Algoritmo de Normalização de Chave (`normalizeContactPhoneKey`)**:
   Para lidar com as inconsistências habituais de preenchimentos de usuários no Brasil (inserção ou esquecimento de códigos do país `55`, dígitos `9` extras introduzidos por operadoras, e DDDs com zeros lineares adicionais), usa-se uma normalização determinística para indexar o perfil:
   - Limpa todos os caracteres não numéricos.
   - Remove zeros que iniciam o número.
   - Caso possua o DDI brasileiro `55` no prefixo com comprimento de 12 ou 13 caracteres, remove o `55`.
   - Se possuir mais de 11 caracteres, corta para guardar apenas os últimos 11 caracteres.
   - Retorna os dados como identificador exclusivo de busca unificada.
2. **Perfis Administrativos de Contato (`CustomerContactProfile`)**:
   - Criação automática ou reativação rápida no painel de contatos e no chat corporativo.
   - **Sobreposição de Nome (`displayNameOverride`)**: Permite que o administrador do estabelecimento altere o nome do cliente visualizado no painel corporativo (Ex: de "João" no checkout para "João Silva - Diretor Banco" internamente).
   - **Anotações Avançadas (`notes`)**: Permite adicionar anotações administrativas que ficam disponíveis para visualização rápida no recebimento do Kanban (Ex: "Cliente costuma pedir bem passado", "Costuma reclamar de atrasos, despachar prioritário").
3. **Mapeamento e Mensagens de WhatsApp (`WhatsAppContact`)**:
   Se a loja possuir integração ativa com instâncias licenciadas do WhatsApp (`WhatsAppInstance`), os contatos são unificados com o respectivo ID de WhatsApp JID (atribuindo a conta derivada de servidores de mensagens como `@s.whatsapp.net` ou mapeados em números de contingência `LIDPhone`). Isso possibilita:
   - Histórico contínuo de conversas e backups persistidos no banco de dados (`WhatsAppMessage`).
   - Sincronização automática da foto do perfil oficial da rede social (`profilePicUrl`).
   - Leitura de mensagens não lidas com contadores de pendências (`unreadCount`).

---

## 6. Diagrama de Relacionamento de Bancos de Dados (Modelagem Prisma)

Abaixo está o mapeamento conceitual das tabelas envolvidas no ciclo de vida de pedidos e nos cadastros por telefone no PostgreSQL, no formato do [prisma/schema.prisma](prisma/schema.prisma):

```
       ┌──────────────────────┐                     ┌──────────────────────────┐
       │   WhatsAppInstance   │                     │  CustomerContactProfile  │
       └──────────┬───────────┘                     └──────────────┬───────────┘
                  │ 1                                              │
                  │                                                │ 1 (phoneKey)
                  │ N                                              │
       ┌──────────▼───────────┐                     ┌──────────────▼───────────┐
       │   WhatsAppContact    │                     │          Order           │
       └──────────┬───────────┘                     └──────────────┬───────────┘
                  │ 1 (id)                                         │ 1 (id)
                  │                                                │
                  │ N                                              │ N
       ┌──────────▼───────────┐                     ┌──────────────▼───────────┐
       │   WhatsAppMessage    │                     │        OrderItem         │
       └──────────────────────┘                     └──────────────┬───────────┘
                                                                   │ 1 (id)
                                                                   │
                                                                   │ N
                                                    ┌──────────────▼───────────┐
                                                    │      OrderItemExtra      │
                                                    └──────────────────────────┘
```

### Detalhamento dos Campos Principais

```prisma
// Armazena todos os pedidos e dados de localidade
model Order {
  id              String      @id @default(cuid())
  orderNumber     Int         @unique @default(autoincrement())
  status          OrderStatus @default(novo)
  type            OrderType   @default(delivery)
  customerName    String
  customerPhone   String     // Chave primária indireta do contato
  customerAddress String?
  addressNumber   String?
  reference       String?
  customerLat     Float?
  customerLng     Float?
  paymentMethod   PaymentMethod @default(pix)
  subtotal        Float
  deliveryFee     Float @default(0)
  total           Float
  createdAt       DateTime  @default(now())
  
  items           OrderItem[]
}

// Armazena logs e observações exclusivas de contatos do estabelecimento
model CustomerContactProfile {
  id                  String   @id @default(cuid())
  phoneKey            String   @unique // Telefone normalizado
  notes               String?
  displayNameOverride String?
  createdAt           DateTime @default(now())
}

// Vincula JIDs, fotos de perfil e contagens do WhatsApp
model WhatsAppContact {
  id            String  @id @default(cuid())
  jid           String  @unique
  name          String?
  phone         String
  lidPhone      String?
  profilePicUrl String?
  unreadCount   Int     @default(0)
  lastMessageAt DateTime?
}
```

---

## 7. Conclusão

A arquitetura do AllDelivery foi projetada em torno do **telefone celular garantindo simplicidade e fluidez ao cliente final**. Com o autocompletar dinâmico alimentado pelo histórico direto das ordens passadas e a verificação matemática de perímetros de entrega via Ray-Casting Polygon, o cliente consegue realizar a compra de forma ágil e segura em pouquíssimos cliques. Do lado da empresa, o Kanban DnD-Kit e o monitoramento em tempo real fornecem às operações uma excelente rastreabilidade, controle logístico e histórico refinado para melhor fidelização do cliente.
