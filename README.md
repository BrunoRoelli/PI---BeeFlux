 # 🐝 BeeFlux

O **BeeFlux** é um sistema web para gerenciamento de confeitarias, desenvolvido como projeto acadêmico (PI) do curso de **Análise e Desenvolvimento de Sistemas (ADS)**.

Ele reúne em um só lugar o que uma confeitaria precisa controlar no dia a dia: **estoque com validade, receitas e custos, pedidos com agenda, contatos e financeiro**. Os módulos são integrados: um pedido confirmado movimenta o estoque, um pagamento aparece sozinho no financeiro e o preço de venda é calculado a partir do custo da receita.

## Sumário

- [Funcionalidades](#funcionalidades)
- [Tecnologias](#tecnologias)
- [Arquitetura](#arquitetura)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Banco de dados](#banco-de-dados)
- [Como executar](#como-executar)
- [Testes](#testes)
- [Regras de negócio](#regras-de-negócio)
- [Endpoints da API](#endpoints-da-api)
- [Estado atual e próximos passos](#estado-atual-e-próximos-passos)

## Funcionalidades

| Módulo | O que faz |
|---|---|
| **Cadastro, login e configurações** | Cria conta, valida credenciais e permite alterar nome e senha. Senhas armazenadas com hash (`bcryptjs`). |
| **Contatos** | Cadastro, edição, ativação/desativação e histórico de clientes e fornecedores. |
| **Estoque** | Produtos e insumos, lotes com validade, movimentações (entrada, saída, perda e ajuste), alerta de estoque mínimo, necessidades de compra, produção de itens feitos, reservas para pedidos agendados e devolução em cancelamentos. |
| **Receitas e custos** | Receita com ingredientes e rendimento, escala de quantidades, simulação de produção, verificação de disponibilidade e cálculo do **preço sugerido**. |
| **Cardápio** | Monta o cardápio com os produtos à venda e indica a disponibilidade (pronto para entrega, sob encomenda ou indisponível). Visões pública e administrativa. |
| **Pedidos e agenda** | Pedidos imediatos e agendados, fluxo de status, pagamento, cancelamento com estorno e agenda de retiradas e entregas (visão mensal e semanal). |
| **Financeiro** | Resumo do período (entradas, saídas e saldo), movimentações unificadas, despesas, retiradas, gráficos e impressão de comprovantes. |
| **Dashboard** | Página inicial com resumo financeiro, pedidos, receitas, clientes e próximas encomendas. |

## Tecnologias

- **TypeScript** e **Node.js**: backend.
- **Express 5**: rotas e requisições HTTP.
- **MySQL 8** (driver `mysql2`): banco de dados.
- **HTML, CSS e JavaScript**: frontend, sem frameworks.
- **bcryptjs**: hash de senhas.
- **CORS**: comunicação entre frontend e backend.
- **dotenv**: variáveis de ambiente.
- **tsx**: execução do TypeScript em desenvolvimento.
- **Vitest**: testes automatizados.

## Arquitetura

O navegador carrega as páginas e o JavaScript chama a API REST em `http://localhost:3000/api/...`. Cada módulo do backend segue o mesmo padrão em camadas:

1. **Routes:** definem as URLs e os métodos HTTP.
2. **Controller / validators:** conferem os dados recebidos.
3. **Service:** concentra as regras de negócio.
4. **Repository:** único ponto de acesso ao MySQL, com SQL parametrizado.
5. **Regras (`*.regras.ts`):** funções puras de cálculo e validação, fáceis de testar sem banco.

Operações que alteram várias tabelas (criar pedido, cancelar, baixar estoque) rodam em **transação**: ou tudo é gravado, ou nada.

## Estrutura do projeto

```text
BeeFlux/
├── backend/
│   └── src/
│       ├── database/
│       │   ├── Banco_dados_beeflux.sql   # script completo do banco
│       │   └── connection.ts             # pool de conexão MySQL
│       ├── modules/
│       │   ├── auth/                     # cadastro, login e User_config
│       │   ├── cardapio/
│       │   ├── contatos/                 # clientes e fornecedores
│       │   ├── estoque/
│       │   ├── Mov_financeiro/           # despesas, retiradas e resumo
│       │   ├── pedido/                   # pedidos e agendamentos
│       │   └── receitas/
│       ├── tests/                        # testes de auth e de conexão
│       └── index.ts                      # servidor Express
├── frontend/
│   ├── css/
│   ├── html/                             # login, cadastro, estoque, pedidos...
│   ├── js/
│   ├── assets/
│   └── index.html                        # dashboard
├── .env.example
├── package.json
└── tsconfig.json
```

## Banco de dados

O script `backend/src/database/Banco_dados_beeflux.sql` cria o banco `beeflux` com cerca de 30 tabelas e 4 views.

O conceito central é que todo **produto** pertence a um de três tipos:

| Tipo | Significado |
|---|---|
| `REVENDA` | Comprado pronto e vendido (ex.: refrigerante). |
| `INGREDIENTE` | Matéria-prima usada nas receitas; não é vendido diretamente. |
| `FEITO` | Fabricado pela confeitaria; possui receita. |

Principais grupos de tabelas:

- **Cadastros:** `usuarios`, `clientes`, `fornecedores`, `categorias`, `produtos`.
- **Receitas:** `detalhes_receita`, `receita_ingrediente`.
- **Estoque:** `lotes_estoque`, `movimentacoes_estoque`, `reservas_estoque`, `producoes`, `pendencias_estoque`.
- **Pedidos:** `pedidos`, `item_pedido`, `agendamentos`, `pagamentos`, `historico_pedidos`.
- **Compras:** `compras`, `itens_compra`, `pagamentos_compra`.
- **Financeiro e cardápio:** `despesas`, `retiradas`, `cardapios`, `cardapio_produto`.

Views: `vw_estoque_atual`, `vw_alerta_estoque_minimo`, `vw_saldo_pedidos` e `vw_movimentacoes_financeiras`.

## Como executar

### Pré-requisitos

- **Node.js** 20.19 ou superior (ou 22.12+).
- **MySQL** 8.0.16 ou superior.
- **VS Code** com a extensão **Live Server** (para abrir o frontend).

### 1. Clonar e instalar as dependências

```bash
git clone https://github.com/BrunoRoelli/PI---BeeFlux.git
cd PI---BeeFlux
npm install
```

### 2. Criar o banco de dados

Com o MySQL em execução, importe o script (ele já cria e seleciona o banco `beeflux`):

```bash
mysql -u root -p < backend/src/database/Banco_dados_beeflux.sql
```

Também é possível abrir o arquivo no MySQL Workbench e executá-lo por completo.

### 3. Configurar o `.env`

Copie o modelo e preencha com os dados do seu MySQL:

```bash
cp .env.example .env
```

No Windows: `copy .env.example .env`.

```env
PORT=3000

DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=sua_senha
DB_NAME=beeflux
```

> O `.env` contém credenciais e **não deve ser enviado ao GitHub**. O `.gitignore` já o ignora; se ele foi commitado antes, remova-o do controle de versão com `git rm --cached .env`.

Para conferir a conexão com o banco (opcional):

```bash
npx tsx backend/src/tests/database/teste-conexao.ts
```

### 4. Iniciar o backend

```bash
npm run dev
```

Ao subir, o terminal mostra `BeeFlux API rodando em http://localhost:3000`. Abrir esse endereço no navegador deve responder com a mensagem de que a API está funcionando.

### 5. Abrir o frontend

No VS Code, clique com o botão direito em `frontend/html/login.html` e escolha **Open with Live Server**. Crie uma conta na tela de cadastro (senha com 8 caracteres ou mais, uma letra maiúscula e um símbolo) e entre no sistema.

> A URL da API (`http://localhost:3000`) está definida nos arquivos de `frontend/js`. Se mudar a porta do backend, ajuste esses arquivos.

### Scripts disponíveis

| Comando | O que faz |
|---|---|
| `npm run dev` | Executa o backend com `tsx`. |
| `npm run build` | Compila o TypeScript para `backend/dist`. |
| `npm test` | Executa os testes automatizados uma vez. |

## Testes

Os testes usam o **Vitest** e cobrem principalmente as regras em que um erro custa caro: preços, status de pedidos, receitas e cardápio.

```bash
npm test
```

São 27 testes distribuídos em: cardápio (8), pedidos (10), receitas (5) e autenticação (4).

## Regras de negócio

**Pedidos**

- Tipos: `IMEDIATO` (venda na hora) e `AGENDADO` (encomenda).
- Fluxo de status: `PENDENTE → CONFIRMADO → EM_PREPARACAO → PRONTO → CONCLUIDO`. O cancelamento é possível até a conclusão; `CONCLUIDO` e `CANCELADO` são estados finais.
- O preço de cada item vem do catálogo, nunca do que o navegador envia. Total = itens + taxa de entrega.
- Ingredientes não podem ser vendidos em pedidos. Itens vendidos por unidade exigem quantidade inteira.
- Itens só podem ser editados, e o pedido só pode ser excluído, enquanto estiver `PENDENTE`.
- O pagamento é integral (valor igual ao total do pedido).
- Agendamento: data futura (horário de Brasília) e no máximo um atendimento por horário. Retirada ou entrega, com endereço quando for entrega.
- Ao confirmar: pedido agendado reserva estoque; pedido imediato dá baixa nos produtos de revenda.
- Ao cancelar: pagamento estornado, status alterado e estoque devolvido, tudo na mesma transação.
- Todo evento é registrado no histórico do pedido.

**Estoque**

- Cada compra entra como um **lote** com validade.
- No consumo, o sistema usa primeiro os lotes dentro da validade; lotes vencidos só são usados com confirmação explícita.
- Movimentações: `ENTRADA`, `SAIDA`, `PERDA` e `AJUSTE`, todas registradas.

**Receitas**

- Custo total = ingredientes + custos fixos + mão de obra.
- Custo unitário = custo total ÷ rendimento.
- **Preço sugerido = custo total × (1 + margem %) ÷ rendimento.**

**Cardápio**

- `PRONTO_ENTREGA`: há saldo pronto em estoque.
- `SOB_ENCOMENDA`: produto feito, sem saldo pronto, mas com ingredientes suficientes para produzir.
- `INDISPONIVEL`: demais casos, ou item desativado no cardápio.

**Financeiro**

- Entradas: pagamentos confirmados de pedidos.
- Saídas: compras, despesas pagas e retiradas.

## Endpoints da API

URL base: `http://localhost:3000/api`

### Autenticação e conta

| Método | Rota | Descrição |
|---|---|---|
| POST | `/auth/cadastro` | Cadastra usuário. |
| POST | `/auth/login` | Faz login. |
| PATCH | `/usuarios/config/:id/nome` | Altera o nome. |
| PATCH | `/usuarios/config/:id/senha` | Altera a senha. |

### Contatos

As mesmas rotas existem para `clientes` e `fornecedores`.

| Método | Rota | Descrição |
|---|---|---|
| GET | `/clientes` | Lista clientes. |
| POST | `/clientes` | Cadastra cliente. |
| PUT | `/clientes/:id` | Edita cliente. |
| PATCH | `/clientes/:id/status` | Ativa ou desativa. |
| GET | `/clientes/:id/historico` | Histórico do cliente. |

### Estoque (`/estoque`)

| Método | Rota | Descrição |
|---|---|---|
| GET | `/` | Lista produtos e saldos. |
| GET | `/necessidades` | Necessidades de compra. |
| GET | `/lotes/:id_produto` | Lotes de um produto. |
| GET | `/movimentacoes` e `/movimentacoes/:id_produto` | Histórico de movimentações. |
| GET / POST / PUT / DELETE | `/produtos/:id`, `/produtos` | Consulta, cria, edita e remove produtos. |
| PATCH | `/produtos/:id/status` | Ativa ou desativa produto. |
| POST | `/lotes` | Cria lote. |
| POST | `/movimentacoes` | Registra movimentação. |
| PATCH | `/feitos/:id_produto/saldo` | Ajusta saldo de item feito. |
| POST | `/producao` | Registra produção. |
| GET | `/pedidos/:id_pedido/producoes` | Produções do pedido. |
| POST | `/pedidos/:id_pedido/reservar` | Reserva estoque para o pedido. |
| POST | `/pedidos/:id_pedido/baixa` | Baixa de revenda do pedido. |
| POST | `/pedidos/:id_pedido/feitos/:id_produto/baixa` | Baixa de item feito. |
| POST | `/pedidos/:id_pedido/devolucao` | Devolve estoque do pedido. |
| POST | `/compras/:id_compra/receber` | Recebe uma compra. |

### Receitas (`/receitas`)

| Método | Rota | Descrição |
|---|---|---|
| GET | `/` e `/:id` | Lista e consulta receitas. |
| GET | `/:id/simular` | Simula produção. |
| GET | `/:id/viabilidade-producao` | Verifica se o estoque permite produzir. |
| GET | `/:id/disponibilidade-cardapio` | Disponibilidade para o cardápio. |
| POST | `/:id/preco-sugerido` | Calcula o preço sugerido. |
| POST / PUT | `/`, `/:id` | Cria e edita receita. |
| PATCH | `/:id/status` | Altera o status da receita. |

### Cardápio (`/cardapio`)

| Método | Rota | Descrição |
|---|---|---|
| GET | `/publico` e `/publico/:id` | Visão para clientes. |
| GET | `/admin` e `/admin/:id` | Visão administrativa. |
| POST / PUT | `/admin`, `/admin/:id` | Cria e edita cardápio. |
| PUT | `/admin/:id/produtos` | Vincula produtos. |
| PATCH | `/admin/:id/produtos/:id_produto/status` | Ativa ou desativa item. |
| DELETE | `/admin/:id/produtos/:id_produto` | Remove item do cardápio. |

### Pedidos (`/pedidos`) e agendamentos (`/agendamentos`)

| Método | Rota | Descrição |
|---|---|---|
| GET | `/pedidos` e `/pedidos/:id` | Lista e consulta pedidos. |
| POST | `/pedidos` | Cria pedido. |
| PUT | `/pedidos/:id/itens` | Atualiza os itens. |
| DELETE | `/pedidos/:id` | Exclui pedido pendente. |
| POST | `/pedidos/:id/pagamentos` | Registra pagamento. |
| PATCH | `/pedidos/:id/status` | Altera o status. |
| POST | `/pedidos/:id/cancelar` | Cancela o pedido. |
| GET | `/agendamentos` e `/agendamentos/:id` | Lista e consulta agendamentos (filtros `de`, `ate` e `tipo_atendimento`). |
| PUT | `/agendamentos/:id` | Atualiza agendamento. |
| POST | `/agendamentos/:id/cancelar` | Cancela agendamento. |

### Financeiro (`/financeiro`)

| Método | Rota | Descrição |
|---|---|---|
| GET | `/resumo` | Entradas, saídas, saldo e despesas pendentes (filtro por datas). |
| GET | `/movimentacoes` | Movimentações unificadas. |
| DELETE | `/movimentacoes/:id` | Remove uma movimentação. |
| GET / POST | `/despesas` | Lista e cadastra despesas. |
| PUT / DELETE | `/despesas/:id` | Edita e remove despesa. |
| PATCH | `/despesas/:id/pagar` | Marca como paga. |
| GET / POST | `/retiradas` | Lista e registra retiradas. |

## Estado atual e próximos passos

Pontos que ainda precisam de atenção:

- **Controle de acesso:** o login valida a senha, mas as rotas da API ainda não exigem autenticação por token. A proteção completa é o principal próximo passo.
- **Credenciais:** garantir que o `.env` fique fora do repositório (apenas o `.env.example` deve ser versionado).
- **Compras:** a estrutura existe no banco e no recebimento de estoque, mas faltam o módulo e a tela de compras.
- **Cardápio:** API pronta, ainda sem página no frontend.
- **Frontend:** centralizar a URL da API em um único arquivo (ou servir o frontend pelo próprio Express).
- **Testes:** ampliar a cobertura para estoque e financeiro.

## Licença

Projeto acadêmico, desenvolvido para fins de estudo.
