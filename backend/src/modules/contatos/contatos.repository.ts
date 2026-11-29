import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { pool } from '../../database/connection';
import type { ClienteInput, FornecedorInput } from './contatos.types';

const digits = (value: string) => value.replace(/\D/g, '');

let vinculosIniciaisSincronizados = false;

async function garantirVinculosIniciais(): Promise<void> {
  if (vinculosIniciaisSincronizados) return;
  try {
    await pool.execute(`
      INSERT IGNORE INTO fornecedor_produto (id_fornecedor, id_produto, tipo_produto, preco_compra)
      SELECT id_fornecedor, id_produto, tipo_produto, COALESCE(preco_produto, 0)
        FROM produtos
       WHERE id_fornecedor IS NOT NULL
         AND UPPER(COALESCE(tipo_produto, '')) <> 'FEITO'
    `);
  } catch {
    // Ignora caso a coluna id_fornecedor ainda não exista em produtos
  }
  vinculosIniciaisSincronizados = true;
}

async function sincronizarProdutosFornecedor(
  conn: PoolConnection,
  idFornecedor: number,
  produtosIds?: number[]
) {
  if (!Array.isArray(produtosIds)) return;

  const idsLimpos = [...new Set(produtosIds.map(Number).filter((id) => Number.isInteger(id) && id > 0))];

  await conn.execute('DELETE FROM fornecedor_produto WHERE id_fornecedor = ?', [idFornecedor]);

  for (const idProduto of idsLimpos) {
    await conn.execute(
      `INSERT INTO fornecedor_produto (id_fornecedor, id_produto, tipo_produto, preco_compra)
       SELECT ?, id_produto, tipo_produto, COALESCE(preco_produto, 0)
         FROM produtos
        WHERE id_produto = ?
          AND UPPER(COALESCE(tipo_produto, '')) <> 'FEITO'
       ON DUPLICATE KEY UPDATE
         tipo_produto = VALUES(tipo_produto),
         preco_compra = VALUES(preco_compra)`,
      [idFornecedor, idProduto]
    );
  }

  try {
    await conn.execute(
      'UPDATE produtos SET id_fornecedor = NULL WHERE id_fornecedor = ?',
      [idFornecedor]
    );
    if (idsLimpos.length > 0) {
      const placeholders = idsLimpos.map(() => '?').join(', ');
      await conn.execute(
        `UPDATE produtos
            SET id_fornecedor = ?
          WHERE id_produto IN (${placeholders})
            AND UPPER(COALESCE(tipo_produto, '')) <> 'FEITO'`,
        [idFornecedor, ...idsLimpos]
      );
    }
  } catch {
    // Ignora se a coluna id_fornecedor não existir em produtos
  }
}

export const contatosRepository = {
  async listarClientes(busca = '', status = 'ativos') {
    const termo = `%${busca}%`;
    const ativo = status === 'todos' ? null : status === 'inativos' ? 0 : 1;
    const [rows] = await pool.execute(
      `SELECT c.id_cliente, c.nome_cliente, c.telefone_cliente, c.email_cliente,
              c.data_nascimento, c.observacao, c.ativo, c.criado_em,
              COUNT(DISTINCT p.id_pedido) AS quantidade_pedidos,
              COALESCE(SUM(CASE WHEN p.status_pedido <> 'CANCELADO' THEN p.valor_total ELSE 0 END), 0) AS total_pedidos
         FROM clientes c
         LEFT JOIN pedidos p ON p.id_cliente = c.id_cliente
        WHERE (c.nome_cliente LIKE ? OR c.telefone_cliente LIKE ?)
          AND (? IS NULL OR c.ativo = ?)
        GROUP BY c.id_cliente
        ORDER BY c.nome_cliente ASC`,
      [termo, termo, ativo, ativo]
    );
    return rows;
  },

  async buscarClientePorId(id: number) {
    const [rows] = await pool.execute(
      `SELECT id_cliente, nome_cliente, telefone_cliente, email_cliente, data_nascimento, observacao, ativo, criado_em
         FROM clientes WHERE id_cliente = ? LIMIT 1`,
      [id]
    );
    return (rows as any[])[0] ?? null;
  },

  async telefoneClienteEmUso(telefone: string, ignorarId?: number) {
    const [rows] = await pool.execute(
      `SELECT id_cliente FROM clientes
        WHERE REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(telefone_cliente, '(', ''), ')', ''), '-', ''), ' ', ''), '+', '') = ?
          AND ativo = 1
          AND (? IS NULL OR id_cliente <> ?) LIMIT 1`,
      [digits(telefone), ignorarId ?? null, ignorarId ?? null]
    );
    return (rows as any[]).length > 0;
  },

  async criarCliente(input: ClienteInput) {
    const [result] = await pool.execute(
      `INSERT INTO clientes (nome_cliente, telefone_cliente, email_cliente, data_nascimento, observacao, ativo)
       VALUES (?, ?, ?, ?, ?, TRUE)`,
      [
        input.nome.trim(),
        digits(input.telefone),
        input.email?.trim() || null,
        input.data_nascimento || null,
        input.observacao?.trim() || null
      ]
    );
    return (result as any).insertId as number;
  },

  async atualizarCliente(id: number, input: ClienteInput) {
    await pool.execute(
      `UPDATE clientes
          SET nome_cliente = ?, telefone_cliente = ?, email_cliente = ?, data_nascimento = ?, observacao = ?
        WHERE id_cliente = ?`,
      [
        input.nome.trim(),
        digits(input.telefone),
        input.email?.trim() || null,
        input.data_nascimento || null,
        input.observacao?.trim() || null,
        id
      ]
    );
  },

  async alterarStatusCliente(id: number, ativo: boolean) {
    await pool.execute('UPDATE clientes SET ativo = ? WHERE id_cliente = ?', [ativo, id]);
  },

  async historicoCliente(id: number) {
    const [rows] = await pool.execute(
      `SELECT p.id_pedido, p.data_pedido, p.tipo_pedido, p.status_pedido, p.valor_total,
              GROUP_CONCAT(
                CONCAT(
                  pr.nome_produto,
                  ' (',
                  TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM CAST(ip.quantidade AS CHAR))),
                  ')'
                )
                ORDER BY pr.nome_produto SEPARATOR ', '
              ) AS itens
         FROM pedidos p
         LEFT JOIN item_pedido ip ON ip.id_pedido = p.id_pedido
         LEFT JOIN produtos pr ON pr.id_produto = ip.id_produto
        WHERE p.id_cliente = ?
        GROUP BY p.id_pedido
        ORDER BY p.data_pedido DESC`,
      [id]
    );
    return rows;
  },

  async listarFornecedores(busca = '', status = 'ativos') {
    await garantirVinculosIniciais();
    const termo = `%${busca}%`;
    const ativo = status === 'todos' ? null : status === 'inativos' ? 0 : 1;

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT f.id_fornecedor, f.nome_fornecedor, f.telefone_fornecedor, f.email_fornecedor,
              f.cnpj_fornecedor, f.rua, f.numero, f.bairro, f.cidade, f.estado, f.cep,
              f.complemento, f.ativo, f.criado_em,
              (SELECT GROUP_CONCAT(DISTINCT pr.nome_produto ORDER BY pr.nome_produto SEPARATOR ', ')
                 FROM fornecedor_produto fp JOIN produtos pr ON pr.id_produto = fp.id_produto
                WHERE fp.id_fornecedor = f.id_fornecedor) AS produtos_fornecidos
         FROM fornecedores f
        WHERE (f.nome_fornecedor LIKE ? OR f.telefone_fornecedor LIKE ? OR f.cnpj_fornecedor LIKE ?)
          AND (? IS NULL OR f.ativo = ?)
        ORDER BY f.nome_fornecedor ASC`,
      [termo, termo, termo, ativo, ativo]
    );

    const [vinculos] = await pool.query<RowDataPacket[]>(
      `SELECT fp.id_fornecedor, pr.id_produto, pr.nome_produto, pr.tipo_produto, pr.unidade_medida,
              COALESCE(NULLIF(fp.preco_compra, 0), pr.preco_produto, 0) AS preco_produto
         FROM fornecedor_produto fp
         JOIN produtos pr ON pr.id_produto = fp.id_produto
        ORDER BY pr.nome_produto ASC`
    );

    const mapaProdutos = new Map<number, Array<{
      id_produto: number;
      nome_produto: string;
      tipo_produto: string;
      unidade_medida: string;
      preco_produto: number;
    }>>();

    for (const v of vinculos) {
      const idForn = Number(v.id_fornecedor);
      if (!mapaProdutos.has(idForn)) mapaProdutos.set(idForn, []);
      mapaProdutos.get(idForn)!.push({
        id_produto: Number(v.id_produto),
        nome_produto: String(v.nome_produto),
        tipo_produto: String(v.tipo_produto),
        unidade_medida: String(v.unidade_medida),
        preco_produto: Number(v.preco_produto ?? 0)
      });
    }

    return rows.map((f) => {
      const lista = mapaProdutos.get(Number(f.id_fornecedor)) ?? [];
      return {
        ...f,
        produtos_lista: lista,
        produtos_ids: lista.map((p) => p.id_produto)
      };
    });
  },

  async buscarFornecedorPorId(id: number) {
    const [rows] = await pool.execute('SELECT * FROM fornecedores WHERE id_fornecedor = ? LIMIT 1', [id]);
    return (rows as any[])[0] ?? null;
  },

  async criarFornecedor(input: FornecedorInput) {
    await garantirVinculosIniciais();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [result] = await conn.execute(
        `INSERT INTO fornecedores
         (nome_fornecedor, telefone_fornecedor, email_fornecedor, cnpj_fornecedor,
          rua, numero, bairro, cidade, estado, cep, complemento, ativo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE)`,
        [
          input.nome.trim(),
          input.telefone ? digits(input.telefone) : null,
          input.email?.trim() || null,
          input.cnpj?.trim() || null,
          input.rua?.trim() || null,
          input.numero?.trim() || null,
          input.bairro?.trim() || null,
          input.cidade?.trim() || null,
          input.estado?.trim() || null,
          input.cep?.trim() || null,
          input.complemento?.trim() || null
        ]
      );
      const idFornecedor = (result as any).insertId as number;
      await sincronizarProdutosFornecedor(conn, idFornecedor, input.produtos_ids ?? []);
      await conn.commit();
      return idFornecedor;
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  },

  async atualizarFornecedor(id: number, input: FornecedorInput) {
    await garantirVinculosIniciais();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute(
        `UPDATE fornecedores SET nome_fornecedor = ?, telefone_fornecedor = ?, email_fornecedor = ?,
         cnpj_fornecedor = ?, rua = ?, numero = ?, bairro = ?, cidade = ?, estado = ?, cep = ?, complemento = ?
         WHERE id_fornecedor = ?`,
        [
          input.nome.trim(),
          input.telefone ? digits(input.telefone) : null,
          input.email?.trim() || null,
          input.cnpj?.trim() || null,
          input.rua?.trim() || null,
          input.numero?.trim() || null,
          input.bairro?.trim() || null,
          input.cidade?.trim() || null,
          input.estado?.trim() || null,
          input.cep?.trim() || null,
          input.complemento?.trim() || null,
          id
        ]
      );
      await sincronizarProdutosFornecedor(conn, id, input.produtos_ids ?? []);
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  },

  async alterarStatusFornecedor(id: number, ativo: boolean) {
    await pool.execute('UPDATE fornecedores SET ativo = ? WHERE id_fornecedor = ?', [ativo, id]);
  },

  async historicoFornecedor(id: number) {
    const [rows] = await pool.execute(
      `SELECT pr.id_produto, pr.nome_produto, pr.tipo_produto, pr.unidade_medida,
              COALESCE(NULLIF(fp.preco_compra, 0), pr.preco_produto, 0) AS preco_produto
         FROM fornecedor_produto fp
         JOIN produtos pr ON pr.id_produto = fp.id_produto
        WHERE fp.id_fornecedor = ?
        ORDER BY pr.nome_produto ASC`,
      [id]
    );
    return rows;
  }
};