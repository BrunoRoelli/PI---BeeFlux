document.addEventListener("DOMContentLoaded", () => {
    const API_BASE = "http://localhost:3000/api";

    let clientesData = [];
    let fornecedoresData = [];
    let produtosEstoqueDisponiveis = [];
    let selectedSupplierProductIds = new Set();
    let currentViewedSupplier = null;

    // Estado de edição
    let editingContactId = null;
    let editingOriginalType = null; // 'cliente' ou 'fornecedor'

    // Tabelas cliente e fornecedor
    const clientsTableBody = document.getElementById("clients-table-body");
    const supplierTableBody = document.getElementById("supplier-table-body");

    // Total cliente e fornecedor
    const totalClientsCount = document.getElementById("total-clients-count");
    const totalSuppliersCount = document.getElementById("total-suppliers-count");

    // Pesquisa contato e botões de filtro
    const searchContactInput = document.getElementById("search-contact");
    const sectionClients = document.getElementById("section-clients");
    const sectionSuppliers = document.getElementById("section-suppliers");
    const filterButtons = document.querySelectorAll(".filter-btn");

    // Modais e Formulários
    const clientModal = document.getElementById("contact-modal");
    const openNewClientModalBtn = document.getElementById("open-new-client-modal");
    const closeModalBtn = document.getElementById("close-modal-btn");
    const clientForm = document.getElementById("client-form");
    const contactTypeSelect = document.getElementById("contact-type");
    const dynamicFieldContainer = document.getElementById("dynamic-field-container");
    const clientNameInput = document.getElementById("client-name");
    const clientPhoneInput = document.getElementById("client-phone");
    const labelClientName = document.getElementById("label-client-name");

    // Elementos de Produtos do Fornecedor no Modal de Cadastro/Edição
    const supplierProductsGroup = document.getElementById("supplier-products-group");
    const supplierProductSearch = document.getElementById("supplier-product-search");
    const supplierProductsChecklist = document.getElementById("supplier-products-checklist");
    const supplierSelectedCount = document.getElementById("supplier-selected-count");

    // Modal de Consulta de Produtos Fornecidos
    const supplierProductsModal = document.getElementById("supplier-products-modal");
    const closeSupplierProductsModal = document.getElementById("close-supplier-products-modal");
    const spModalSupplierName = document.getElementById("sp-modal-supplier-name");
    const spModalCount = document.getElementById("sp-modal-count");
    const spModalSearch = document.getElementById("sp-modal-search");
    const spModalTableBody = document.getElementById("sp-modal-table-body");
    const spModalEditBtn = document.getElementById("sp-modal-edit-btn");

    const modalTitleElem = document.getElementById("modal-title");
    const modalDescElem = clientModal.querySelector(".modal-header p");
    const saveBtnTextElem = document.getElementById("save-btn-text");

    const historyModal = document.getElementById("history-modal");
    const closeHistoryModal = document.getElementById("close-history-modal");

    const historyClientName = document.getElementById("history-client-name");
    const historyClientPhone = document.getElementById("history-client-phone");
    const historyClientEmail = document.getElementById("history-client-email");
    const historyClientNotes = document.getElementById("history-client-notes");
    const historyOrdersBody = document.getElementById("history-orders-body");
    const historyBadge = document.getElementById("history-badge");
    const historySectionTitle = document.getElementById("history-section-title");
    const thCol1 = document.getElementById("th-col-1");
    const thCol2 = document.getElementById("th-col-2");
    const thCol3 = document.getElementById("th-col-3");

    let currentFilter = "todos";

    function obterDataHojeISO() {
        const hoje = new Date();
        const ano = hoje.getFullYear();
        const mes = String(hoje.getMonth() + 1).padStart(2, "0");
        const dia = String(hoje.getDate()).padStart(2, "0");
        return `${ano}-${mes}-${dia}`;
    }

    function aplicarLimiteDataNascimento() {
        const bdayInput = document.getElementById("client-birthday");
        if (bdayInput) {
            bdayInput.max = obterDataHojeISO();
        }
    }

    function aplicarMascaraTelefone(valor) {
        let numeros = String(valor || "").replace(/\D/g, "").slice(0, 11);
        if (numeros.length === 0) return "";
        if (numeros.length <= 2) return `(${numeros}`;
        if (numeros.length <= 6) return `(${numeros.slice(0, 2)}) ${numeros.slice(2)}`;
        if (numeros.length <= 10) {
            return `(${numeros.slice(0, 2)}) ${numeros.slice(2, 6)}-${numeros.slice(6)}`;
        }
        return `(${numeros.slice(0, 2)}) ${numeros.slice(2, 7)}-${numeros.slice(7)}`;
    }

    if (clientPhoneInput) {
        clientPhoneInput.setAttribute("inputmode", "numeric");
        clientPhoneInput.setAttribute("maxlength", "15");
        clientPhoneInput.addEventListener("input", (e) => {
            e.target.value = aplicarMascaraTelefone(e.target.value);
        });
    }

    async function atualizarTipoNoModal(type) {
        const isEditing = editingContactId !== null;

        if (type === "cliente") {
            if (labelClientName) labelClientName.textContent = "Nome Completo";
            if (clientNameInput) clientNameInput.placeholder = "Ex: Mariana Silva";

            dynamicFieldContainer.style.display = "flex";
            dynamicFieldContainer.innerHTML = `
                <label for="client-birthday">Data de Nascimento</label>
                <input type="date" id="client-birthday" max="${obterDataHojeISO()}">
            `;
            if (supplierProductsGroup) supplierProductsGroup.style.display = "none";

            if (!isEditing) {
                if (modalTitleElem) modalTitleElem.textContent = "Cadastrar Novo Cliente";
                if (saveBtnTextElem) saveBtnTextElem.textContent = "Salvar Cliente";
            }
            const notesEl = document.getElementById("client-notes");
            if (notesEl) notesEl.placeholder = "Ex: Intolerante a lactose";
        } else {
            if (labelClientName) labelClientName.textContent = "Nome do Fornecedor";
            if (clientNameInput) clientNameInput.placeholder = "Ex: Distribuidora Doces & Cia";
            const notesEl = document.getElementById("client-notes");
            if (notesEl) notesEl.placeholder = "Ex: Entregam 2 dias após o pedido";

            dynamicFieldContainer.innerHTML = "";
            dynamicFieldContainer.style.display = "none";
            if (supplierProductsGroup) supplierProductsGroup.style.display = "flex";

            if (!isEditing) {
                if (modalTitleElem) modalTitleElem.textContent = "Cadastrar Novo Fornecedor";
                if (saveBtnTextElem) saveBtnTextElem.textContent = "Salvar Fornecedor";
            }

            await carregarProdutosEstoque();
            renderSupplierProductsChecklist(supplierProductSearch?.value || "");
        }
    }

    function fecharModalContato() {
        editingContactId = null;
        editingOriginalType = null;
        selectedSupplierProductIds = new Set();
        clientForm.reset();
        if (supplierProductSearch) supplierProductSearch.value = "";
        contactTypeSelect.value = "cliente";
        atualizarTipoNoModal("cliente");
        if (modalTitleElem) modalTitleElem.textContent = "Cadastrar Novo Cliente";
        if (modalDescElem) modalDescElem.textContent = "Adicione as informações de clientes ou fornecedores.";
        if (saveBtnTextElem) saveBtnTextElem.textContent = "Salvar Cliente";
        clientModal.classList.remove("active");
    }

    async function apiRequest(endpoint, options = {}) {
        const response = await fetch(`${API_BASE}${endpoint}`, {
            headers: {
                "Content-Type": "application/json",
                ...(options.headers || {})
            },
            ...options
        });

        const data = await response.json().catch(() => null);
        if (!response.ok) {
            throw new Error(data?.mensagem || data?.erro || `Erro HTTP ${response.status}`);
        }
        return data;
    }

    function formatarMoeda(valor) {
        const num = Number(valor || 0);
        return num.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    }

    function formatarData(dataStr) {
        if (!dataStr) return "-";
        const iso = String(dataStr).split("T")[0];
        const partes = iso.split("-");
        if (partes.length === 3) return `${partes[2]}/${partes[1]}/${partes[0]}`;
        return dataStr;
    }

    function traduzirCategoriaProduto(tipo) {
        const t = String(tipo || "").toUpperCase();
        if (t === "INGREDIENTE") return "Ingrediente";
        if (t === "REVENDA") return "Revenda";
        return t || "-";
    }

    // Carregar produtos do estoque (apenas INGREDIENTE e REVENDA)
    async function carregarProdutosEstoque() {
        try {
            const produtos = await apiRequest("/estoque");
            produtosEstoqueDisponiveis = (produtos || [])
                .filter(p => String(p.tipo_produto || "").toUpperCase() !== "FEITO")
                .map(p => ({
                    id_produto: Number(p.id_produto),
                    nome_produto: String(p.nome_produto || ""),
                    tipo_produto: String(p.tipo_produto || ""),
                    unidade_medida: String(p.unidade_medida || ""),
                    preco_produto: Number(p.preco_produto ?? 0)
                }));
        } catch (err) {
            console.warn("Não foi possível carregar produtos do estoque:", err);
            produtosEstoqueDisponiveis = [];
        }
    }

    function atualizarContadorProdutosSelecionados() {
        if (supplierSelectedCount) {
            supplierSelectedCount.textContent = `${selectedSupplierProductIds.size} produto(s) selecionado(s)`;
        }
    }

    function renderSupplierProductsChecklist(filtroTexto = "") {
        if (!supplierProductsChecklist) return;
        const termo = filtroTexto.toLowerCase().trim();
        const filtrados = produtosEstoqueDisponiveis.filter(p =>
            p.nome_produto.toLowerCase().includes(termo)
        );

        supplierProductsChecklist.innerHTML = "";
        if (filtrados.length === 0) {
            supplierProductsChecklist.innerHTML = `<span style="font-size: 0.85rem; color: var(--text-muted);">Nenhum produto encontrado no estoque.</span>`;
            atualizarContadorProdutosSelecionados();
            return;
        }

        filtrados.forEach(prod => {
            const label = document.createElement("label");
            label.style.cssText = "display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 0.9rem; cursor: pointer; padding: 6px 8px; border-radius: 6px; border-bottom: 1px solid #f5e6ec;";
            const isChecked = selectedSupplierProductIds.has(Number(prod.id_produto));

            const spanLeft = document.createElement("span");
            spanLeft.style.cssText = "display: flex; align-items: center; gap: 8px;";

            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.value = String(prod.id_produto);
            checkbox.checked = isChecked;
            checkbox.style.cssText = "width: 16px; height: 16px; margin: 0; cursor: pointer;";

            checkbox.addEventListener("change", () => {
                const idProd = Number(prod.id_produto);
                if (checkbox.checked) {
                    selectedSupplierProductIds.add(idProd);
                } else {
                    selectedSupplierProductIds.delete(idProd);
                }
                atualizarContadorProdutosSelecionados();
            });

            const nameSpan = document.createElement("span");
            nameSpan.textContent = prod.nome_produto;

            spanLeft.appendChild(checkbox);
            spanLeft.appendChild(nameSpan);

            const catSmall = document.createElement("small");
            catSmall.style.color = "var(--text-muted)";
            catSmall.textContent = traduzirCategoriaProduto(prod.tipo_produto);

            label.appendChild(spanLeft);
            label.appendChild(catSmall);
            supplierProductsChecklist.appendChild(label);
        });

        atualizarContadorProdutosSelecionados();
    }

    if (supplierProductSearch) {
        supplierProductSearch.addEventListener("input", (e) => {
            renderSupplierProductsChecklist(e.target.value);
        });
    }

    // Carregar Clientes e Fornecedores ativos do MySQL
    async function carregarContatosDoBanco() {
        try {
            const [clientesApi, fornecedoresApi] = await Promise.all([
                apiRequest("/clientes?status=ativos"),
                apiRequest("/fornecedores?status=ativos")
            ]);

            clientesData = (clientesApi || []).map(c => ({
                id: Number(c.id_cliente),
                nome: c.nome_cliente || "",
                telefone: c.telefone_cliente || "",
                email: c.email_cliente || "",
                aniversario: c.data_nascimento ? String(c.data_nascimento).split("T")[0] : "",
                observacoes: c.observacao || "",
                totalGasto: formatarMoeda(c.total_pedidos ?? 0)
            }));

            fornecedoresData = (fornecedoresApi || []).map(f => ({
                id: Number(f.id_fornecedor),
                nome: f.nome_fornecedor || "",
                telefone: f.telefone_fornecedor || "",
                email: f.email_fornecedor || "",
                produtosLista: Array.isArray(f.produtos_lista) ? f.produtos_lista : [],
                produtosIds: Array.isArray(f.produtos_ids) ? f.produtos_ids.map(Number) : [],
                produtoConsumido: f.produtos_fornecidos || "-",
                observacoes: f.complemento || ""
            }));

            renderContacts(searchContactInput.value);
        } catch (err) {
            console.error("Erro ao carregar contatos:", err);
            alert(`Não foi possível carregar os contatos do banco: ${err.message}`);
        }
    }

    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get("abrirModal") === "true") {
        clientModal.classList.add("active");
    }

    contactTypeSelect.addEventListener("change", async (e) => {
        await atualizarTipoNoModal(e.target.value);
    });

    function formatarTelefone(telefone) {
        if (!telefone) return "Sem telefone";
        const apenasNumeros = String(telefone).replace(/\D/g, "");

        if (apenasNumeros.length === 11) {
            return apenasNumeros.replace(/^(\d{2})(\d{5})(\d{4})$/, "($1) $2-$3");
        }
        if (apenasNumeros.length === 10) {
            return apenasNumeros.replace(/^(\d{2})(\d{4})(\d{4})$/, "($1) $2-$3");
        }
        return apenasNumeros || "Sem telefone";
    }

    function openSupplierProductsModal(supplierId) {
        const supplier = fornecedoresData.find(f => f.id === supplierId);
        if (!supplier) return;

        currentViewedSupplier = supplier;
        spModalSupplierName.textContent = supplier.nome;
        spModalCount.textContent = `${supplier.produtosLista.length} produto(s) vinculado(s)`;
        if (spModalSearch) spModalSearch.value = "";

        renderSupplierProductsModalTable(supplier.produtosLista, "");
        supplierProductsModal.classList.add("active");
    }

    function renderSupplierProductsModalTable(lista, termo) {
        const busca = termo.toLowerCase().trim();
        const filtrados = (lista || []).filter(p =>
            p.nome_produto.toLowerCase().includes(busca) ||
            traduzirCategoriaProduto(p.tipo_produto).toLowerCase().includes(busca)
        );

        spModalTableBody.innerHTML = "";
        if (filtrados.length === 0) {
            spModalTableBody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--text-muted); padding: 16px;">Nenhum produto vinculado a este fornecedor.</td></tr>`;
            return;
        }

        filtrados.forEach(p => {
            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td><strong>${p.nome_produto}</strong></td>
                <td>${traduzirCategoriaProduto(p.tipo_produto)}</td>
                <td>${formatarMoeda(p.preco_produto)} / ${p.unidade_medida}</td>
            `;
            spModalTableBody.appendChild(tr);
        });
    }

    if (spModalSearch) {
        spModalSearch.addEventListener("input", (e) => {
            if (!currentViewedSupplier) return;
            renderSupplierProductsModalTable(currentViewedSupplier.produtosLista, e.target.value);
        });
    }

    if (spModalEditBtn) {
        spModalEditBtn.addEventListener("click", () => {
            if (!currentViewedSupplier) return;
            const idToEdit = currentViewedSupplier.id;
            supplierProductsModal.classList.remove("active");
            const editBtn = document.querySelector(`.edit-contact-btn[data-type="fornecedor"][data-id="${idToEdit}"]`);
            if (editBtn) editBtn.click();
        });
    }

    function renderContacts(search = "") {
        clientsTableBody.innerHTML = "";
        supplierTableBody.innerHTML = "";

        const searchLower = search.toLowerCase().trim();
        const searchDigits = search.replace(/\D/g, "");

        const filteredClients = clientesData.filter(c =>
            c.nome.toLowerCase().includes(searchLower) ||
            (searchLower !== "" && c.telefone.includes(searchLower)) ||
            (searchDigits.length > 0 && c.telefone.includes(searchDigits))
        );

        const filteredSuppliers = fornecedoresData.filter(f =>
            f.nome.toLowerCase().includes(searchLower) ||
            (searchLower !== "" && f.telefone.includes(searchLower)) ||
            (searchDigits.length > 0 && f.telefone.includes(searchDigits)) ||
            (searchLower !== "" && f.produtoConsumido.toLowerCase().includes(searchLower))
        );

        totalClientsCount.textContent = clientesData.length;
        totalSuppliersCount.textContent = fornecedoresData.length;

        if (currentFilter === "todos") {
            sectionClients.style.display = "block";
            sectionSuppliers.style.display = "block";
        } else if (currentFilter === "clientes") {
            sectionClients.style.display = "block";
            sectionSuppliers.style.display = "none";
        } else if (currentFilter === "fornecedores") {
            sectionClients.style.display = "none";
            sectionSuppliers.style.display = "block";
        }

        // Renderizar Clientes (5 colunas)
        if (sectionClients.style.display !== "none") {
            if (filteredClients.length === 0) {
                clientsTableBody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--text-muted); padding: 20px;">Nenhum cliente encontrado.</td></tr>`;
            } else {
                filteredClients.forEach(client => {
                    let aniversarioFormatado = "-";
                    if (client.aniversario) {
                        const partes = client.aniversario.split("-");
                        if (partes.length === 3) aniversarioFormatado = `${partes[2]}/${partes[1]}`;
                    }

                    const tr = document.createElement("tr");
                    tr.innerHTML = `
                        <td><span class="info-name">${client.nome}</span></td>
                        <td><i class="fa-brands fa-whatsapp text-success"></i> ${formatarTelefone(client.telefone)}</td>
                        <td>${aniversarioFormatado}</td>
                        <td><strong>${client.totalGasto}</strong></td>
                        <td>
                            <button type="button" class="action-icon-btn edit-contact-btn" title="Editar Cliente" data-type="cliente" data-id="${client.id}">
                                <i class="fa-solid fa-pen-to-square"></i>
                            </button>
                            <button type="button" class="action-icon-btn history-btn" title="Ver Histórico e Observações" data-type="cliente" data-id="${client.id}">
                                <i class="fa-regular fa-circle-user"></i>
                            </button>
                            <button type="button" class="action-icon-btn delete-contact-btn" title="Excluir Cliente" data-type="cliente" data-id="${client.id}">
                                <i class="fa-solid fa-trash"></i>
                            </button>
                        </td>
                    `;
                    clientsTableBody.appendChild(tr);
                });
            }
        }

        // Renderizar Fornecedores (4 colunas: sem Total Gasto)
        if (sectionSuppliers.style.display !== "none") {
            if (filteredSuppliers.length === 0) {
                supplierTableBody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 20px;">Nenhum fornecedor encontrado.</td></tr>`;
            } else {
                filteredSuppliers.forEach(supplier => {
                    const qtdProdutos = supplier.produtosLista.length;
                    const botaoProdutos = qtdProdutos > 0
                        ? `<button type="button" class="btn-secondary view-supplier-products-btn" data-id="${supplier.id}" style="padding: 6px 12px; font-size: 0.85rem; border-radius: 6px; cursor: pointer;">
                               <i class="fa-solid fa-boxes-stacked"></i> Ver produtos (${qtdProdutos})
                           </button>`
                        : `<button type="button" class="btn-secondary view-supplier-products-btn" data-id="${supplier.id}" style="padding: 6px 12px; font-size: 0.85rem; border-radius: 6px; opacity: 0.7; cursor: pointer;">
                               Nenhum produto
                           </button>`;

                    const tr = document.createElement("tr");
                    tr.innerHTML = `
                        <td><span class="info-name">${supplier.nome}</span></td>
                        <td><i class="fa-brands fa-whatsapp text-success"></i> ${formatarTelefone(supplier.telefone)}</td>
                        <td>${botaoProdutos}</td>
                        <td>
                            <button type="button" class="action-icon-btn edit-contact-btn" title="Editar Fornecedor" data-type="fornecedor" data-id="${supplier.id}">
                                <i class="fa-solid fa-pen-to-square"></i>
                            </button>
                            <button type="button" class="action-icon-btn history-btn" title="Ver Detalhes do Fornecedor" data-type="fornecedor" data-id="${supplier.id}">
                                <i class="fa-regular fa-circle-user"></i>
                            </button>
                            <button type="button" class="action-icon-btn delete-contact-btn" title="Excluir Fornecedor" data-type="fornecedor" data-id="${supplier.id}">
                                <i class="fa-solid fa-trash"></i>
                            </button>
                        </td>
                    `;
                    supplierTableBody.appendChild(tr);
                });
            }
        }

        attachEventListeners();
    }

    filterButtons.forEach(btn => {
        btn.addEventListener("click", (e) => {
            filterButtons.forEach(b => {
                b.classList.remove("active", "botao-primario");
                b.classList.add("btn-secondary");
            });

            e.currentTarget.classList.add("active", "botao-primario");
            e.currentTarget.classList.remove("btn-secondary");

            currentFilter = e.currentTarget.getAttribute("data-filter");
            renderContacts(searchContactInput.value);
        });
    });

    function attachEventListeners() {
        // 0. VER PRODUTOS FORNECIDOS
        document.querySelectorAll(".view-supplier-products-btn").forEach(btn => {
            btn.addEventListener("click", (e) => {
                const id = Number(e.currentTarget.getAttribute("data-id"));
                openSupplierProductsModal(id);
            });
        });

        // 1. EDITAR CONTATO
        document.querySelectorAll(".edit-contact-btn").forEach(btn => {
            btn.addEventListener("click", async (e) => {
                const id = Number(e.currentTarget.getAttribute("data-id"));
                const type = e.currentTarget.getAttribute("data-type");

                editingContactId = id;
                editingOriginalType = type;

                if (type === "cliente") {
                    const client = clientesData.find(c => c.id === id);
                    if (!client) return;
                    selectedSupplierProductIds = new Set();
                    contactTypeSelect.value = "cliente";
                    await atualizarTipoNoModal("cliente");

                    document.getElementById("client-name").value = client.nome;
                    document.getElementById("client-phone").value = aplicarMascaraTelefone(client.telefone);
                    const emailInput = document.getElementById("client-email");
                    if (emailInput) emailInput.value = client.email || "";
                    const bdayInput = document.getElementById("client-birthday");
                    if (bdayInput) bdayInput.value = client.aniversario || "";
                    document.getElementById("client-notes").value = client.observacoes || "";

                    if (modalTitleElem) modalTitleElem.textContent = "Editar Cliente";
                    if (saveBtnTextElem) saveBtnTextElem.textContent = "Salvar Alterações";
                } else {
                    const supplier = fornecedoresData.find(f => f.id === id);
                    if (!supplier) return;
                    selectedSupplierProductIds = new Set((supplier.produtosIds || []).map(Number));
                    contactTypeSelect.value = "fornecedor";
                    await atualizarTipoNoModal("fornecedor");

                    document.getElementById("client-name").value = supplier.nome;
                    document.getElementById("client-phone").value = aplicarMascaraTelefone(supplier.telefone);
                    const emailInput = document.getElementById("client-email");
                    if (emailInput) emailInput.value = supplier.email || "";
                    document.getElementById("client-notes").value = supplier.observacoes || "";

                    if (modalTitleElem) modalTitleElem.textContent = "Editar Fornecedor";
                    if (saveBtnTextElem) saveBtnTextElem.textContent = "Salvar Alterações";
                }

                if (modalDescElem) modalDescElem.textContent = "Modifique as informações ou altere o tipo (Cliente/Fornecedor).";
                clientModal.classList.add("active");
            });
        });

        // 2. VER DETALHES / HISTÓRICO
        document.querySelectorAll(".history-btn").forEach(btn => {
            btn.addEventListener("click", async (e) => {
                const id = Number(e.currentTarget.getAttribute("data-id"));
                const type = e.currentTarget.getAttribute("data-type");
                await openHistoryModal(id, type);
            });
        });

        // 3. EXCLUIR / DESATIVAR CONTATO
        document.querySelectorAll(".delete-contact-btn").forEach(btn => {
            btn.addEventListener("click", async (e) => {
                const id = Number(e.currentTarget.getAttribute("data-id"));
                const type = e.currentTarget.getAttribute("data-type");
                const tipoTexto = type === "cliente" ? "este cliente" : "este fornecedor";

                if (!confirm(`Deseja realmente excluir ${tipoTexto}?`)) return;

                try {
                    const rota = type === "cliente" ? `/clientes/${id}/status` : `/fornecedores/${id}/status`;
                    await apiRequest(rota, {
                        method: "PATCH",
                        body: JSON.stringify({ ativo: false })
                    });

                    await carregarContatosDoBanco();
                    alert(`${type === "cliente" ? "Cliente" : "Fornecedor"} excluído com sucesso!`);
                } catch (err) {
                    alert(`Erro ao excluir: ${err.message}`);
                }
            });
        });
    }

    async function openHistoryModal(id, type) {
        const contact = type === "cliente"
            ? clientesData.find(c => c.id === id)
            : fornecedoresData.find(f => f.id === id);

        if (!contact) return;

        historyClientName.textContent = contact.nome;
        historyClientPhone.innerHTML = `<i class="fa-brands fa-whatsapp text-success"></i> ${formatarTelefone(contact.telefone)}`;
        if (historyClientEmail) {
            historyClientEmail.innerHTML = `<i class="fa-regular fa-envelope" style="color: rgb(218, 26, 26);"></i> ${contact.email || "Sem e-mail cadastrado"}`;
        }
        historyClientNotes.textContent = contact.observacoes && contact.observacoes.trim() !== ""
            ? contact.observacoes
            : "Nenhuma observação cadastrada.";

        if (type === "cliente") {
            historyBadge.textContent = "Histórico do Cliente";
            historySectionTitle.textContent = "Últimos Pedidos Realizados";
            if (thCol1) thCol1.textContent = "Produto";
            if (thCol2) thCol2.textContent = "Data";
            if (thCol3) thCol3.textContent = "Valor";

            historyOrdersBody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--text-muted);">Carregando histórico...</td></tr>`;
            historyModal.classList.add("active");

            try {
                const historicoApi = await apiRequest(`/clientes/${id}/historico`);
                historyOrdersBody.innerHTML = "";
                if (Array.isArray(historicoApi) && historicoApi.length > 0) {
                    historicoApi.forEach(order => {
                        const tr = document.createElement("tr");
                        const descricao = order.itens || `Pedido #${order.id_pedido || ""}`;
                        const data = formatarData(order.data_pedido);
                        const valor = formatarMoeda(order.valor_total ?? 0);

                        tr.innerHTML = `
                            <td>${descricao}</td>
                            <td>${data}</td>
                            <td><strong>${valor}</strong></td>
                        `;
                        historyOrdersBody.appendChild(tr);
                    });
                } else {
                    historyOrdersBody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--text-muted); padding: 14px;">Nenhum pedido encontrado para este cliente.</td></tr>`;
                }
            } catch {
                historyOrdersBody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--text-muted); padding: 14px;">Nenhum pedido encontrado para este cliente.</td></tr>`;
            }
        } else {
            historyBadge.textContent = "Detalhes do Fornecedor";
            historySectionTitle.textContent = "Produtos Fornecidos";
            if (thCol1) thCol1.textContent = "Produto";
            if (thCol2) thCol2.textContent = "Categoria";
            if (thCol3) thCol3.textContent = "Preço Ref.";

            historyOrdersBody.innerHTML = "";
            const lista = contact.produtosLista || [];
            if (lista.length > 0) {
                lista.forEach(prod => {
                    const tr = document.createElement("tr");
                    tr.innerHTML = `
                        <td><strong>${prod.nome_produto}</strong></td>
                        <td>${traduzirCategoriaProduto(prod.tipo_produto)}</td>
                        <td>${formatarMoeda(prod.preco_produto)} / ${prod.unidade_medida}</td>
                    `;
                    historyOrdersBody.appendChild(tr);
                });
            } else {
                historyOrdersBody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--text-muted); padding: 14px;">Nenhum produto vinculado a este fornecedor.</td></tr>`;
            }
            historyModal.classList.add("active");
        }
    }

    openNewClientModalBtn.addEventListener("click", () => {
        fecharModalContato();
        clientModal.classList.add("active");
    });

    closeModalBtn.addEventListener("click", fecharModalContato);
    closeHistoryModal.addEventListener("click", () => historyModal.classList.remove("active"));
    if (closeSupplierProductsModal) {
        closeSupplierProductsModal.addEventListener("click", () => supplierProductsModal.classList.remove("active"));
    }

    window.addEventListener("click", (e) => {
        if (e.target === clientModal) fecharModalContato();
        if (e.target === historyModal) historyModal.classList.remove("active");
        if (e.target === supplierProductsModal) supplierProductsModal.classList.remove("active");
    });

    clientForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const type = contactTypeSelect.value;
        const nome = document.getElementById("client-name").value.trim();
        const telefoneDigitos = document.getElementById("client-phone").value.replace(/\D/g, "");
        const emailInput = document.getElementById("client-email");
        const email = emailInput && emailInput.value.trim() !== "" ? emailInput.value.trim() : null;
        const bdayInput = document.getElementById("client-birthday");
        const data_nascimento = bdayInput && bdayInput.value !== "" ? bdayInput.value : null;
        const observacaoInput = document.getElementById("client-notes").value.trim();
        const observacao = observacaoInput !== "" ? observacaoInput : null;
        const produtos_ids = Array.from(selectedSupplierProductIds).map(Number);

        if (telefoneDigitos.length < 10 || telefoneDigitos.length > 11) {
            alert("Informe um número de telefone válido com DDD (10 ou 11 dígitos).");
            return;
        }

        if (type === "cliente" && data_nascimento && data_nascimento > obterDataHojeISO()) {
            alert("A data de nascimento não pode ser uma data futura.");
            return;
        }

        try {
            if (editingContactId !== null && editingOriginalType !== null && editingOriginalType !== type) {
                if (type === "fornecedor") {
                    await apiRequest("/fornecedores", {
                        method: "POST",
                        body: JSON.stringify({
                            nome,
                            telefone: telefoneDigitos,
                            email,
                            complemento: observacao,
                            produtos_ids
                        })
                    });
                    await apiRequest(`/clientes/${editingContactId}/status`, {
                        method: "PATCH",
                        body: JSON.stringify({ ativo: false })
                    });
                    alert("Contato convertido de Cliente para Fornecedor com sucesso!");
                } else {
                    await apiRequest("/clientes", {
                        method: "POST",
                        body: JSON.stringify({
                            nome,
                            telefone: telefoneDigitos,
                            email,
                            data_nascimento,
                            observacao
                        })
                    });
                    await apiRequest(`/fornecedores/${editingContactId}/status`, {
                        method: "PATCH",
                        body: JSON.stringify({ ativo: false })
                    });
                    alert("Contato convertido de Fornecedor para Cliente com sucesso!");
                }
            } else if (editingContactId !== null) {
                if (type === "cliente") {
                    await apiRequest(`/clientes/${editingContactId}`, {
                        method: "PUT",
                        body: JSON.stringify({ nome, telefone: telefoneDigitos, email, data_nascimento, observacao })
                    });
                    alert("Cliente atualizado no banco de dados com sucesso!");
                } else {
                    await apiRequest(`/fornecedores/${editingContactId}`, {
                        method: "PUT",
                        body: JSON.stringify({
                            nome,
                            telefone: telefoneDigitos,
                            email,
                            complemento: observacao,
                            produtos_ids
                        })
                    });
                    alert("Fornecedor atualizado no banco de dados com sucesso!");
                }
            } else {
                if (type === "cliente") {
                    await apiRequest("/clientes", {
                        method: "POST",
                        body: JSON.stringify({ nome, telefone: telefoneDigitos, email, data_nascimento, observacao })
                    });
                    alert("Cliente cadastrado no banco de dados com sucesso!");
                } else {
                    await apiRequest("/fornecedores", {
                        method: "POST",
                        body: JSON.stringify({
                            nome,
                            telefone: telefoneDigitos,
                            email,
                            complemento: observacao,
                            produtos_ids
                        })
                    });
                    alert("Fornecedor cadastrado no banco de dados com sucesso!");
                }
            }

            await carregarContatosDoBanco();
            fecharModalContato();
        } catch (err) {
            alert(`Erro ao salvar contato: ${err.message}`);
        }
    });

    searchContactInput.addEventListener("input", (e) => {
        renderContacts(e.target.value);
    });

    // Inicialização
    aplicarLimiteDataNascimento();
    carregarProdutosEstoque();
    carregarContatosDoBanco();
});