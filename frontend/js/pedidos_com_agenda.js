// ==========================================================
// BEEFLUX - FRONT-END DO MÓDULO DE PEDIDOS COM AGENDA EM TEMPO REAL
// Integrado com o backend na porta 3000 (/api/pedidos)
// ==========================================================

const API_PEDIDOS_URL = 'http://localhost:3000/api/pedidos';
const API_ESTOQUE_URL = 'http://localhost:3000/api/estoque';

let listaPedidos = [];
let listaProdutosDisponiveis = [];
let itensRascunho = [];

// Estado da Agenda Integrada
let modoAgenda = 'mes'; // 'mes' ou 'semana'
let dataReferenciaAgenda = new Date();

document.addEventListener('DOMContentLoaded', () => {
    carregarPedidos();
    carregarProdutos();
    carregarClientes();

    // Sincronização em tempo real (atualiza a lista e a agenda a cada 10 segundos)
    setInterval(() => {
        carregarPedidosSilencioso();
    }, 10000);
});

async function carregarPedidos() {
    const tbody = document.getElementById('tabela-pedidos-body');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; padding: 24px;">Carregando pedidos...</td></tr>';
    }

    try {
        const res = await fetch(API_PEDIDOS_URL);
        if (!res.ok) throw new Error('Falha ao buscar pedidos da API.');
        listaPedidos = await res.json();
        await filtrarPedidos();
        atualizarMetricas(listaPedidos);
        await atualizarContadorProntos();
        renderizarAgenda();
    } catch (e) {
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--pink-escuro, #b45309); padding: 24px;">Não foi possível conectar à API de pedidos. (${e.message})</td></tr>`;
        }
        renderizarAgenda();
    }
}

// Atualização de background sem piscar a tela
async function carregarPedidosSilencioso() {
    try {
        const res = await fetch(API_PEDIDOS_URL);
        if (!res.ok) return;
        listaPedidos = await res.json();
        filtrarPedidos();
        atualizarMetricas(listaPedidos);
        await atualizarContadorProntos();
        renderizarAgenda();
    } catch {
        // Falhas silenciosas de rede mantêm o estado atual
    }
}

function renderizarTabela(pedidos) {
    const tbody = document.getElementById('tabela-pedidos-body');
    if (!tbody) return;

    if (!pedidos || pedidos.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; padding: 24px;">Nenhum pedido encontrado.</td></tr>';
        return;
    }

    tbody.innerHTML = pedidos.map(p => {
        const clienteNome = p.nome_cliente || (p.tipo_pedido === 'IMEDIATO' ? 'Balcão (Não identificado)' : 'Sem cadastro');
        const dataFormatada = p.data_hora_agendada 
            ? new Date(p.data_hora_agendada).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
            : new Date(p.data_pedido).toLocaleDateString('pt-BR');

        const statusClass = (p.status_pedido || 'PENDENTE').toLowerCase().replace('_', '-');

        return `
            <tr>
                <td><strong>${p.numero_exibicao || '#' + p.id_pedido}</strong></td>
                <td>${clienteNome}</td>
                <td>
                    <span>${p.tipo_pedido}</span> 
                    ${p.tipo_atendimento ? `(${p.tipo_atendimento})` : ''}
                </td>
                <td>${dataFormatada}</td>
                <td><strong>R$ ${Number(p.valor_total || 0).toFixed(2)}</strong></td>
                <td>
                    <span class="badge-status ${p.status_financeiro === 'PAGO' ? 'badge-fin-pago' : 'badge-fin-pendente'}">
                        ${p.status_financeiro || 'PENDENTE'}
                    </span>
                </td>
                <td>
                    <span class="badge-status badge-${statusClass}">
                        ${(p.status_pedido || 'PENDENTE').replace('_', ' ')}
                    </span>
                </td>
                <td style="text-align: right;">
                    <button class="btn-acao-tabela" onclick="abrirDetalhesPedido(${p.id_pedido})">
                        <i class="fa-solid fa-eye"></i> Ver
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

function atualizarMetricas(pedidos) {
    const pendentes = pedidos.filter(p => p.status_pedido === 'PENDENTE').length;
    const preparacao = pedidos.filter(p => p.status_pedido === 'EM_PREPARACAO').length;
    const faturamento = pedidos.filter(p => p.status_pedido !== 'CANCELADO')
                               .reduce((acc, p) => acc + Number(p.valor_total || 0), 0);

    const elPend = document.getElementById('total-pendentes');
    const elPrep = document.getElementById('total-em-preparacao');
    const elFat = document.getElementById('total-faturamento');

    if (elPend) elPend.textContent = pendentes;
    if (elPrep) elPrep.textContent = preparacao;
    if (elFat) elFat.textContent = `R$ ${faturamento.toFixed(2)}`;
}

// Consulta separadamente os pedidos PRONTO para que o contador não dependa
// apenas dos 50 pedidos retornados pela listagem geral.
async function atualizarContadorProntos() {
    const contador = document.getElementById('total-prontos');
    if (!contador) return;

    try {
        let pagina = 1;
        let totalProntos = 0;
        let lote = [];

        do {
            const res = await fetch(`${API_PEDIDOS_URL}?status=PRONTO&limite=100&pagina=${pagina}`);
            if (!res.ok) throw new Error('Falha ao consultar pedidos prontos.');
            lote = await res.json();
            if (!Array.isArray(lote)) throw new Error('Resposta inválida ao consultar pedidos prontos.');
            totalProntos += lote.length;
            pagina += 1;
        } while (lote.length === 100);

        contador.textContent = totalProntos;
    } catch (erro) {
        console.warn('Não foi possível atualizar o contador de prontos/entregas:', erro);
    }
}

async function filtrarPedidos() {
    const elBusca = document.getElementById('filtro-busca');
    const elTipo = document.getElementById('filtro-tipo');
    const elStatus = document.getElementById('filtro-status');

    const termo = elBusca ? elBusca.value.toLowerCase() : '';
    const tipo = elTipo ? elTipo.value : '';
    const status = elStatus ? elStatus.value : '';

    // Sem status: usa a lista de pedidos ativos já carregada.
    // Com status (ex.: CANCELADO): consulta a API, pois a listagem padrão
    // do backend não traz pedidos CONCLUIDO/CANCELADO.
    let base = listaPedidos;
    if (status) {
        try {
            const res = await fetch(`${API_PEDIDOS_URL}?status=${encodeURIComponent(status)}&limite=100`);
            if (!res.ok) throw new Error('Falha ao buscar pedidos por status.');
            base = await res.json();
        } catch (e) {
            const tbody = document.getElementById('tabela-pedidos-body');
            if (tbody) {
                tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; padding: 24px;">${e.message}</td></tr>`;
            }
            return;
        }
    }

    const filtrados = base.filter(p => {
        const matchTermo = (p.nome_cliente && p.nome_cliente.toLowerCase().includes(termo)) ||
                           (p.numero_exibicao && p.numero_exibicao.toLowerCase().includes(termo)) ||
                           String(p.id_pedido).includes(termo);
        const matchTipo = !tipo || p.tipo_pedido === tipo;

        return matchTermo && matchTipo;
    });

    renderizarTabela(filtrados);
}


// ==========================================================
// AGENDA PERSONALIZADA DO BEEFLUX (TEMPO REAL)
// ==========================================================
function alternarVisualizacaoAgenda(modo) {
    modoAgenda = modo;
    const btnMes = document.getElementById('btn-view-mes');
    const btnSem = document.getElementById('btn-view-semana');

    if (btnMes) btnMes.classList.toggle('active', modo === 'mes');
    if (btnSem) btnSem.classList.toggle('active', modo === 'semana');
    renderizarAgenda();
}

function navegarPeriodoAgenda(direcao) {
    if (modoAgenda === 'mes') {
        dataReferenciaAgenda.setMonth(dataReferenciaAgenda.getMonth() + direcao);
    } else {
        dataReferenciaAgenda.setDate(dataReferenciaAgenda.getDate() + (direcao * 7));
    }
    renderizarAgenda();
}

function renderizarAgenda() {
    const container = document.getElementById('container-grade-agenda');
    const titulo = document.getElementById('agenda-titulo-data');

    if (!container || !titulo) return;

    const pedidosAgendados = listaPedidos.filter(p => p.tipo_pedido === 'AGENDADO' && p.data_hora_agendada);

    if (modoAgenda === 'mes') {
        renderizarMes(container, titulo, pedidosAgendados);
    } else {
        renderizarSemana(container, titulo, pedidosAgendados);
    }
}

function extrairDataISO(dataStr) {
    if (!dataStr) return '';
    const dateObj = new Date(dataStr);
    if (isNaN(dateObj.getTime())) return '';
    const ano = dateObj.getFullYear();
    const mes = String(dateObj.getMonth() + 1).padStart(2, '0');
    const dia = String(dateObj.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
}

function renderizarMes(container, tituloEl, pedidos) {
    const ano = dataReferenciaAgenda.getFullYear();
    const mes = dataReferenciaAgenda.getMonth();

    const nomeMes = dataReferenciaAgenda.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    tituloEl.textContent = nomeMes.charAt(0).toUpperCase() + nomeMes.slice(1);

    const primeiroDia = new Date(ano, mes, 1);
    const ultimoDia = new Date(ano, mes + 1, 0);

    const diaSemanaInicio = primeiroDia.getDay();
    const totalDiasMes = ultimoDia.getDate();

    let html = `
        <div class="calendario-mensal">
            <div class="cal-cabecalho-dia">Dom</div>
            <div class="cal-cabecalho-dia">Seg</div>
            <div class="cal-cabecalho-dia">Ter</div>
            <div class="cal-cabecalho-dia">Qua</div>
            <div class="cal-cabecalho-dia">Qui</div>
            <div class="cal-cabecalho-dia">Sex</div>
            <div class="cal-cabecalho-dia">Sáb</div>
    `;

    const ultimoDiaMesAnterior = new Date(ano, mes, 0).getDate();
    for (let i = diaSemanaInicio - 1; i >= 0; i--) {
        const diaNum = ultimoDiaMesAnterior - i;
        html += `<div class="cal-dia-celula outro-mes"><span class="cal-dia-numero">${diaNum}</span></div>`;
    }

    const hoje = new Date();
    const ehMesAtual = hoje.getFullYear() === ano && hoje.getMonth() === mes;

    for (let dia = 1; dia <= totalDiasMes; dia++) {
        const ehHoje = ehMesAtual && hoje.getDate() === dia;
        const dataFormatadaStr = `${ano}-${String(mes + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;

        const pedidosDoDia = pedidos.filter(p => extrairDataISO(p.data_hora_agendada) === dataFormatadaStr);
        pedidosDoDia.sort((a, b) => new Date(a.data_hora_agendada) - new Date(b.data_hora_agendada));

        html += `
            <div class="cal-dia-celula ${ehHoje ? 'hoje' : ''}">
                <span class="cal-dia-numero">${dia}</span>
                <div style="display:flex; flex-direction:column; gap:3px; overflow-y:auto; max-height:85px;">
                    ${pedidosDoDia.map(p => criarChipEvento(p)).join('')}
                </div>
            </div>
        `;
    }

    const celulasTotais = diaSemanaInicio + totalDiasMes;
    const resto = (7 - (celulasTotais % 7)) % 7;
    for (let prox = 1; prox <= resto; prox++) {
        html += `<div class="cal-dia-celula outro-mes"><span class="cal-dia-numero">${prox}</span></div>`;
    }

    html += `</div>`;
    container.innerHTML = html;
}

function renderizarSemana(container, tituloEl, pedidos) {
    const dataAtual = new Date(dataReferenciaAgenda);
    const diaSemana = dataAtual.getDay();
    
    const inicioSemana = new Date(dataAtual);
    inicioSemana.setDate(dataAtual.getDate() - diaSemana);

    const fimSemana = new Date(inicioSemana);
    fimSemana.setDate(inicioSemana.getDate() + 6);

    const formatadorDataCurta = (d) => `${d.getDate()}/${d.getMonth() + 1}`;
    tituloEl.textContent = `${formatadorDataCurta(inicioSemana)} - ${formatadorDataCurta(fimSemana)} de ${fimSemana.getFullYear()}`;

    const hoje = new Date();
    const nomesDias = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

    let html = `<div class="calendario-semanal">`;

    for (let i = 0; i < 7; i++) {
        const diaLoop = new Date(inicioSemana);
        diaLoop.setDate(inicioSemana.getDate() + i);

        const ehHoje = diaLoop.toDateString() === hoje.toDateString();
        const dataFormatadaStr = extrairDataISO(diaLoop.toISOString());

        const pedidosDoDia = pedidos.filter(p => extrairDataISO(p.data_hora_agendada) === dataFormatadaStr);
        pedidosDoDia.sort((a, b) => new Date(a.data_hora_agendada) - new Date(b.data_hora_agendada));

        html += `
            <div class="coluna-semanal ${ehHoje ? 'hoje' : ''}">
                <div class="coluna-semanal-topo">
                    <strong>${nomesDias[i]}</strong>
                    <span>${diaLoop.getDate()} de ${diaLoop.toLocaleDateString('pt-BR', { month: 'short' })}</span>
                </div>
                <div style="display:flex; flex-direction:column; gap:6px; flex:1; overflow-y:auto;">
                    ${pedidosDoDia.length === 0 ? '<span style="font-size:0.75rem; color:#aaa; text-align:center; margin-top:10px;">Sem encomendas</span>' : ''}
                    ${pedidosDoDia.map(p => criarChipEvento(p, true)).join('')}
                </div>
            </div>
        `;
    }

    html += `</div>`;
    container.innerHTML = html;
}

function criarChipEvento(p, detalhado = false) {
    const dateObj = new Date(p.data_hora_agendada);
    const hora = isNaN(dateObj.getTime()) ? '--:--' : dateObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const cliente = p.nome_cliente || 'Balcão';
    const statusClass = `chip-${(p.status_pedido || 'PENDENTE').toLowerCase().replace('_', '-')}`;
    const iconeAtendimento = p.tipo_atendimento === 'ENTREGA' ? '<i class="fa-solid fa-motorcycle"></i>' : '<i class="fa-solid fa-bag-shopping"></i>';

    return `
        <div class="evento-pedido-chip ${statusClass}" onclick="abrirDetalhesPedido(${p.id_pedido})" title="Clique para abrir detalhes">
            <span class="evento-hora">${iconeAtendimento} ${hora} - ${p.numero_exibicao || '#' + p.id_pedido}</span>
            <span class="evento-cliente">${cliente}</span>
            ${detalhado ? `<span style="font-size:0.7rem; font-weight:700;">R$ ${Number(p.valor_total || 0).toFixed(2)} (${p.status_pedido})</span>` : ''}
        </div>
    `;
}

// ==========================================
// MODAL DE DETALHES DO PEDIDO
// ==========================================
async function abrirDetalhesPedido(idPedido) {
    try {
        const res = await fetch(`${API_PEDIDOS_URL}/${idPedido}`);
        if (!res.ok) throw new Error('Não foi possível carregar os detalhes do pedido.');
        const p = await res.json();

        document.getElementById('modal-ped-numero').textContent = p.numero_exibicao || `Pedido #${p.id_pedido}`;
        document.getElementById('modal-ped-data').textContent = `Criado em: ${new Date(p.data_pedido).toLocaleString('pt-BR')}`;
        document.getElementById('modal-ped-cliente').textContent = p.nome_cliente || 'Balcão';
        document.getElementById('modal-ped-telefone').textContent = p.telefone_cliente || 'Não informado';
        document.getElementById('modal-ped-atendimento').textContent = p.agendamento ? `${p.tipo_pedido} (${p.agendamento.tipo_atendimento})` : p.tipo_pedido;
        document.getElementById('modal-ped-financeiro').textContent = p.status_financeiro;
        document.getElementById('modal-ped-taxa').textContent = `R$ ${Number(p.taxa_entrega || 0).toFixed(2)}`;
        document.getElementById('modal-ped-total').textContent = `R$ ${Number(p.valor_total || 0).toFixed(2)}`;

        const enderecoBloco = document.getElementById('modal-ped-endereco-bloco');
        if (p.agendamento && p.agendamento.endereco_entrega) {
            enderecoBloco.style.display = 'block';
            document.getElementById('modal-ped-endereco').textContent = p.agendamento.endereco_entrega;
        } else {
            enderecoBloco.style.display = 'none';
        }

        const tbodyItens = document.getElementById('modal-ped-itens-body');
        tbodyItens.innerHTML = (p.itens || []).map(it => `
            <tr>
                <td>${it.nome_produto} (${it.tipo_produto})</td>
                <td>${it.quantidade} ${it.unidade_medida || ''}</td>
                <td>R$ ${Number(it.preco_unitario || 0).toFixed(2)}</td>
                <td><strong>R$ ${Number(it.subtotal || 0).toFixed(2)}</strong></td>
            </tr>
        `).join('');

        const acoesDiv = document.getElementById('modal-acoes-status');
        acoesDiv.innerHTML = '';

        const transicoesDisponiveis = {
            PENDENTE: [
                { valor: 'CONFIRMADO', label: 'Confirmado' },
                { valor: 'EM_PREPARACAO', label: 'Em Preparação' },
                { valor: 'PRONTO', label: 'Pronto' },
                { valor: 'CONCLUIDO', label: 'Concluído' },
                { valor: 'CANCELADO', label: 'Cancelado' }
            ],
            CONFIRMADO: [
                { valor: 'EM_PREPARACAO', label: 'Em Preparação' },
                { valor: 'PRONTO', label: 'Pronto' },
                { valor: 'CONCLUIDO', label: 'Concluído' },
                { valor: 'CANCELADO', label: 'Cancelado' }
            ],
            EM_PREPARACAO: [
                { valor: 'PRONTO', label: 'Pronto' },
                { valor: 'CONCLUIDO', label: 'Concluído' },
                { valor: 'CANCELADO', label: 'Cancelado' }
            ],
            PRONTO: [
                { valor: 'CONCLUIDO', label: 'Concluído' },
                { valor: 'CANCELADO', label: 'Cancelado' }
            ],
            CONCLUIDO: [],
            CANCELADO: []
        };

        const opcoes = transicoesDisponiveis[p.status_pedido] || [];

        if (opcoes.length > 0) {
            acoesDiv.innerHTML = `
                <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap; width: 100%;">
                    <select id="modal-select-status" class="form-control" style="flex: 1; min-width: 180px; padding: 8px 12px; border-radius: 8px; border: 1px solid #ddd;">
                        <option value="">Alterar status para...</option>
                        ${opcoes.map(op => `<option value="${op.valor}">${op.label}</option>`).join('')}
                    </select>
                    <button class="botao-primario" type="button" onclick="confirmarMudancaStatus(${p.id_pedido})">
                        <i class="fa-solid fa-check"></i> Aplicar Status
                    </button>
                </div>
            `;
        } else {
            acoesDiv.innerHTML = `<span style="color: #666; font-size: 0.9rem;">Pedido finalizado (${p.status_pedido}).</span>`;
        }

        // Pagamento posterior: pedido ainda sem pagamento confirmado
        const blocoPagamento = document.getElementById('modal-pagamento-bloco');
        const formaPagEl = document.getElementById('modal-pagamento-forma');
        const btnPagamento = document.getElementById('modal-pagamento-btn');
        const podePagar = p.status_financeiro === 'PENDENTE' && p.status_pedido !== 'CANCELADO';

        if (blocoPagamento) blocoPagamento.style.display = podePagar ? 'block' : 'none';
        if (formaPagEl) formaPagEl.value = '';
        if (btnPagamento) btnPagamento.onclick = () => registrarPagamentoPedido(p.id_pedido, Number(p.valor_total));

        const modal = document.getElementById('modal-detalhes-pedido');
        if (modal) {
            modal.style.display = 'flex';
            modal.classList.add('aberto');
        }
    } catch (e) {
        alert(e.message);
    }
}

function fecharModalDetalhes() {
    const modal = document.getElementById('modal-detalhes-pedido');
    if (modal) {
        modal.classList.remove('aberto');
        modal.style.display = 'none';
    }
}

window.addEventListener('click', (event) => {
    const modalDetalhes = document.getElementById('modal-detalhes-pedido');

    if (event.target === modalDetalhes) {
        fecharModalDetalhes();
    }
});

async function confirmarMudancaStatus(idPedido) {
    const select = document.getElementById('modal-select-status');
    const novoStatus = select ? select.value : '';

    if (!novoStatus) {
        return alert('Selecione o novo status do pedido.');
    }

    if (novoStatus === 'CANCELADO') {
        return cancelarPedido(idPedido);
    }

    await atualizarStatus(idPedido, novoStatus);
}

async function atualizarStatus(idPedido, novoStatus) {
    if (!confirm(`Deseja alterar o status do pedido para ${novoStatus}?`)) return;

    try {
        const idUser = Number(localStorage.getItem('beeflux_usuario_id')) || 1;
        const res = await fetch(`${API_PEDIDOS_URL}/${idPedido}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status_pedido: novoStatus, id_user: idUser })
        });
        const dados = await res.json();
        if (!res.ok) throw new Error(dados.mensagem || 'Erro ao atualizar status.');

        fecharModalDetalhes();
        carregarPedidos();
    } catch (e) {
        alert(e.message);
    }
}

async function registrarPagamentoPedido(idPedido, valorTotal) {
    const formaEl = document.getElementById('modal-pagamento-forma');
    const forma = formaEl ? formaEl.value : '';
    if (!forma) return alert('Selecione a forma de pagamento.');

    if (!confirm(`Confirmar pagamento integral de R$ ${valorTotal.toFixed(2)}?`)) return;

    try {
        const idUser = Number(localStorage.getItem('beeflux_usuario_id')) || 1;
        const res = await fetch(`${API_PEDIDOS_URL}/${idPedido}/pagamentos`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                forma_pagamento: forma,
                valor_pagamento: valorTotal,
                id_user: idUser
            })
        });
        const dados = await res.json();
        if (!res.ok) throw new Error(dados.mensagem || 'Erro ao registrar pagamento.');

        alert(dados.mensagem || 'Pagamento registrado com sucesso!');
        await carregarPedidos();
        abrirDetalhesPedido(idPedido);   // reabre o modal já como PAGO
    } catch (e) {
        alert(e.message);
    }
}

async function cancelarPedido(idPedido) {
    if (!confirm('Deseja realmente cancelar este pedido?')) return;

    // O motivo é opcional: se vazio ou se clicar em "Cancelar", segue sem motivo.
    const motivoDigitado = prompt('Motivo do cancelamento (opcional):', '');
    const motivo = motivoDigitado ? motivoDigitado.trim() : '';

    try {
        const idUser = Number(localStorage.getItem('beeflux_usuario_id')) || 1;
        const corpo = { id_user: idUser };
        if (motivo) corpo.motivo = motivo;

        const res = await fetch(`${API_PEDIDOS_URL}/${idPedido}/cancelar`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(corpo)
        });
        const dados = await res.json();
        if (!res.ok) throw new Error(dados.mensagem || 'Erro ao cancelar pedido.');

        fecharModalDetalhes();
        carregarPedidos();
    } catch (e) {
        alert(e.message);
    }
}

// ==========================================
// CONTROLE DO PAINEL LATERAL DE NOVO PEDIDO
// ==========================================
function formatarDateTimeLocal(dateObj) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}T${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
}

function abrirModalNovoPedido() {
    itensRascunho = [];
    atualizarListaRascunho();
    const form = document.getElementById('form-novo-pedido');
    if (form) form.reset();

    // Configura data/hora mínima (agora) e sugere +1 hora por padrão
    const inputDataHora = document.getElementById('novo-datahora');
    if (inputDataHora) {
        const agora = new Date();
        inputDataHora.min = formatarDateTimeLocal(agora);

        const sugestao = new Date(agora);
        inputDataHora.value = formatarDateTimeLocal(sugestao);
    }

    alternarCamposAgendamento();
    alternarCamposPagamento();
    
    // Aciona a classe 'ativo' para o painel deslizar para dentro da tela
    const painel = document.getElementById('modal-novo-pedido');
    if (painel) painel.classList.add('ativo');
}

function fecharModalNovoPedido() {
    const painel = document.getElementById('modal-novo-pedido');
    if (painel) painel.classList.remove('ativo');
}

function alternarCamposPagamento() {
    const statusEl = document.getElementById('novo-status-financeiro');
    const grupoForma = document.getElementById('grupo-forma-pagamento');
    const formaEl = document.getElementById('novo-forma-pagamento');
    if (!statusEl || !grupoForma || !formaEl) return;

    const jaPago = statusEl.value === 'PAGO';
    grupoForma.style.display = jaPago ? 'block' : 'none';
    formaEl.required = jaPago;
    if (!jaPago) formaEl.value = '';
}

function alternarCamposAgendamento() {
    const tipoEl = document.getElementById('novo-tipo');
    const bloco = document.getElementById('bloco-agendamento');
    const inputDataHora = document.getElementById('novo-datahora');
    if (!tipoEl || !bloco) return;

    const ehAgendado = tipoEl.value === 'AGENDADO';
    bloco.style.display = ehAgendado ? 'block' : 'none';

    if (ehAgendado && inputDataHora) {
        const agora = new Date();
        inputDataHora.min = formatarDateTimeLocal(agora);
        if (!inputDataHora.value) {
            const sugestao = new Date(agora);
            inputDataHora.value = formatarDateTimeLocal(sugestao);
        }
    }

    alternarCampoEndereco();
}

function alternarCampoEndereco() {
    const tipoEl = document.getElementById('novo-tipo');
    const atendEl = document.getElementById('novo-atendimento');
    const grupoEnd = document.getElementById('grupo-endereco');
    const grupoTaxa = document.getElementById('grupo-taxa');

    if (!tipoEl || !atendEl || !grupoEnd || !grupoTaxa) return;

    if (tipoEl.value === 'AGENDADO' && atendEl.value === 'ENTREGA') {
        grupoEnd.style.display = 'block';
        grupoTaxa.style.display = 'block';
    } else {
        grupoEnd.style.display = 'none';
        grupoTaxa.style.display = 'none';
    }
}

async function carregarProdutos() {
    const select = document.getElementById('novo-produto');

    if (!select) {
        console.error('Campo #novo-produto não encontrado no HTML.');
        return;
    }

    select.innerHTML = '<option value="">Carregando produtos...</option>';

    try {
        const res = await fetch(API_ESTOQUE_URL);

        if (!res.ok) {
            const erro = await res.text();
            throw new Error(`HTTP ${res.status}: ${erro}`);
        }

        const produtos = await res.json();

        if (!Array.isArray(produtos)) {
            throw new Error('A API não retornou uma lista de produtos.');
        }

        listaProdutosDisponiveis = produtos.filter(p =>
            p.tipo_produto === 'REVENDA' ||
            p.tipo_produto === 'FEITO'
        );

        if (listaProdutosDisponiveis.length === 0) {
            select.innerHTML =
                '<option value="">Nenhum produto disponível</option>';
            console.warn('A API respondeu, mas não existem produtos REVENDA ou FEITO.');
            return;
        }

        select.innerHTML =
            '<option value="">Selecione um produto</option>' +
            listaProdutosDisponiveis.map(p => `
                <option value="${p.id_produto}">
                    ${p.nome_produto} (${p.tipo_produto})
                </option>
            `).join('');

        console.log('Produtos carregados:', listaProdutosDisponiveis);

    } catch (e) {
        console.error('Erro ao carregar produtos do estoque:', e);
        select.innerHTML =
            '<option value="">Erro ao consultar estoque</option>';
    }
}

async function carregarClientes() {
    try {
        const select = document.getElementById('novo-cliente');
        if (!select) return;
        select.innerHTML = '<option value="">Balcão (Sem cadastro)</option>';
        const res = await fetch('http://localhost:3000/api/clientes');
        if (res.ok) {
            const clientes = await res.json();
            clientes.forEach(c => {
                select.innerHTML += `<option value="${c.id_cliente}">${c.nome_cliente} - ${c.telefone_cliente}</option>`;
            });
        }
    } catch {}
}

function adicionarItemRascunho() {
    const select = document.getElementById('novo-produto');
    const qtdInput = document.getElementById('novo-qtd');

    const idProd = Number(select.value);
    const qtd = Number(qtdInput.value);

    if (!idProd || !Number.isFinite(qtd) || qtd <= 0) {
        return alert('Selecione um produto e uma quantidade válida.');
    }

    // Busca o produto selecionado no estoque.
    const prod = listaProdutosDisponiveis.find(
        p => Number(p.id_produto) === idProd
    );

    if (!prod) {
        return alert('Produto não encontrado no estoque.');
    }

    const itemExistente = itensRascunho.find(
        item => Number(item.id_produto) === idProd
    );
    
    if (itemExistente) {
        itemExistente.quantidade += qtd;
    } else {
        itensRascunho.push({
            id_produto: idProd,
            nome: prod.nome_produto,
            quantidade: qtd
        });
    }

    // Atualiza a lista exibida no modal.
    atualizarListaRascunho();

    // Reseta a quantidade para 1.
    qtdInput.value = 1;
}

function atualizarListaRascunho() {
    const ul = document.getElementById('lista-rascunho-itens');
    if (!ul) return;
    if (itensRascunho.length === 0) {
        ul.innerHTML = '<li style="color: #888;">Nenhum produto adicionado ainda.</li>';
        return;
    }

    ul.innerHTML = itensRascunho.map((it, idx) => `
        <li style="display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px dashed #eee;">
            <span>${it.nome} x <strong>${it.quantidade}</strong></span>
            <button type="button" style="background: none; border: none; color: #be123c; cursor: pointer;" onclick="removerItemRascunho(${idx})">
                <i class="fa-solid fa-trash"></i>
            </button>
        </li>
    `).join('');
}

function removerItemRascunho(idx) {
    itensRascunho.splice(idx, 1);
    atualizarListaRascunho();
}

async function salvarNovoPedido(e) {
    e.preventDefault();

    if (itensRascunho.length === 0 && document.getElementById('novo-produto').value) {
        adicionarItemRascunho();
    }

    if (itensRascunho.length === 0) {
        return alert('Adicione pelo menos um produto ao pedido.');
    }

    const tipo = document.getElementById('novo-tipo').value;
    const clienteVal = document.getElementById('novo-cliente').value;
    const idCliente = clienteVal ? Number(clienteVal) : null;
    const observacao = document.getElementById('novo-observacao').value.trim();
    const idUser = Number(localStorage.getItem('beeflux_usuario_id')) || 1;

    const payload = {
        id_cliente: idCliente,
        tipo_pedido: tipo,
        observacao: observacao || null,
        taxa_entrega: 0,
        itens: itensRascunho.map(it => ({
            id_produto: Number(it.id_produto),
            quantidade: Number(it.quantidade)
        })),
        id_user: idUser
    };

    if (tipo === 'AGENDADO') {
        if (!idCliente) {
            return alert('Pedidos do tipo AGENDADO exigem um cliente selecionado.');
        }

        const dataHora = document.getElementById('novo-datahora').value;
        if (!dataHora) {
            return alert('Informe a data e horário do agendamento.');
        }

        // Valida no front-end antes de enviar (com 1 min de tolerância)
        const dataSelecionada = new Date(dataHora);
        if (isNaN(dataSelecionada.getTime()) || dataSelecionada.getTime() < Date.now() - 60000) {
            return alert('Informe uma data e horário futuros para o agendamento.');
        }

        const atend = document.getElementById('novo-atendimento').value;
        const endereco = document.getElementById('novo-endereco').value.trim();

        if (atend === 'ENTREGA' && !endereco) {
            return alert('Informe o endereço de entrega.');
        }

        payload.taxa_entrega = atend === 'ENTREGA' ? (Number(document.getElementById('novo-taxa').value) || 0) : 0;
        payload.agendamento = {
            tipo_atendimento: atend,
            data_hora_agendada: dataHora.replace('T', ' ') + ':00',
            endereco_entrega: atend === 'ENTREGA' ? endereco : null
        };
    }

    const situacaoFinanceira = document.getElementById('novo-status-financeiro').value;
    if (situacaoFinanceira === 'PAGO') {
        const formaPagamento = document.getElementById('novo-forma-pagamento').value;
        if (!formaPagamento) {
            return alert('Selecione a forma de pagamento para registrar o pedido como pago.');
        }

        // O backend calcula o total com os preços oficiais do banco e registra
        // o pagamento integral, evitando diferenças de arredondamento no navegador.
        payload.pagamento = {
            forma_pagamento: formaPagamento,
            status_pagamento: 'CONFIRMADO'
        };
    }
    // Quando a situação é PENDENTE, não é criado pagamento confirmado.

    const btnSubmit = e.target.querySelector('button[type="submit"]');
    const textoOriginal = btnSubmit ? btnSubmit.innerHTML : '';
    if (btnSubmit) {
        btnSubmit.disabled = true;
        btnSubmit.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Salvando...';
    }

    try {
        const res = await fetch(API_PEDIDOS_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        const textoResposta = await res.text();
        let dados = {};
        try {
            dados = JSON.parse(textoResposta);
        } catch {
            throw new Error(`Resposta inválida do servidor (HTTP ${res.status}): ${textoResposta}`);
        }

        if (!res.ok) {
            throw new Error(dados.mensagem || dados.error || dados.message || `Erro HTTP ${res.status} ao criar pedido.`);
        }

        alert(`Pedido #${dados.id_pedido || dados.pedido?.id_pedido || 'criado'} gerado com sucesso!`);
        itensRascunho = [];
        atualizarListaRascunho();
        fecharModalNovoPedido();
        await carregarPedidos();
    } catch (err) {
        console.error('Erro ao salvar pedido:', err);
        alert(err.message);
    } finally {
        if (btnSubmit) {
            btnSubmit.disabled = false;
            btnSubmit.innerHTML = textoOriginal;
        }
    }
}