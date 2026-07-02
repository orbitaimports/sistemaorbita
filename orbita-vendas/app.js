// ============================================================================
// ÓRBITA IMPORTS — Lógica do sistema de vendas
// ============================================================================
import { firebaseConfig, LOGIN_USERNAME, LOGIN_EMAIL, DEFAULT_MONTHLY_GOAL } from "./firebase-config.js";

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, addDoc, updateDoc, deleteDoc, doc,
  onSnapshot, query, setDoc, getDoc, serverTimestamp, orderBy
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const fbApp = initializeApp(firebaseConfig);
const auth = getAuth(fbApp);
const db = getFirestore(fbApp);

const salesCol = collection(db, "vendas");
const configDocRef = doc(db, "config", "metas");

// ---------------------------------------------------------------------------
// Dados estáticos
// ---------------------------------------------------------------------------
const IPHONE_MODELS = (() => {
  const base = [
    ["11", []], ["11 Pro", []], ["11 Pro Max", []],
    ["12 Mini", []], ["12", []], ["12 Pro", []], ["12 Pro Max", []],
    ["13 Mini", []], ["13", []], ["13 Pro", []], ["13 Pro Max", []],
    ["14", []], ["14 Plus", []], ["14 Pro", []], ["14 Pro Max", []],
    ["15", []], ["15 Plus", []], ["15 Pro", []], ["15 Pro Max", []],
    ["16", []], ["16 Plus", []], ["16 Pro", []], ["16 Pro Max", []], ["16e", []],
    ["17", []], ["17 Pro", []], ["17 Pro Max", []], ["17 Air", []],
  ];
  return base.map(([m]) => `iPhone ${m}`);
})();

const GARANTIA_MAP = {
  "Lacrado": "1 ano de garantia Apple",
  "Seminovo": "6 meses de garantia loja",
  "À Sis": "A combinar",
};

const STATUS_BADGE = {
  "Concluída": "badge-ok",
  "Pendente pagamento": "badge-pending",
  "Cancelada": "badge-cancel",
};
const CATEGORIA_BADGE = {
  "Lacrado": "badge-lacrado",
  "Seminovo": "badge-seminovo",
  "À Sis": "badge-sis",
};

// ---------------------------------------------------------------------------
// Estado local
// ---------------------------------------------------------------------------
let allSales = [];
let unsubscribeSales = null;
let monthlyGoal = DEFAULT_MONTHLY_GOAL;
let editingId = null;
let pendingDeleteId = null;
let chartMonthly, chartPayment, chartReportModels, chartReportPayment;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const brl = (n) => (Number(n) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const todayISO = () => new Date().toISOString().slice(0, 10);

function toast(msg, type = "") {
  const stack = $("toastStack");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

function showView(name) {
  document.querySelectorAll(".view").forEach((v) => v.classList.add("hidden"));
  $(`view-${name}`).classList.remove("hidden");
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
  document.querySelectorAll(".bnav-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
  window.scrollTo({ top: 0, behavior: "smooth" });
  if (name === "dashboard") renderDashboard();
  if (name === "historico") renderHistorico();
  if (name === "relatorios") renderRelatorios();
}

document.querySelectorAll("[data-view]").forEach((btn) => {
  btn.addEventListener("click", () => showView(btn.dataset.view));
});
document.querySelectorAll("[data-goto]").forEach((btn) => {
  btn.addEventListener("click", () => showView(btn.dataset.goto));
});

// ---------------------------------------------------------------------------
// Autenticação
// ---------------------------------------------------------------------------
$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const user = $("loginUser").value.trim();
  const pass = $("loginPass").value;
  const errEl = $("loginError");
  errEl.classList.remove("show");

  if (user !== LOGIN_USERNAME) {
    errEl.textContent = "Usuário ou senha inválidos.";
    errEl.classList.add("show");
    return;
  }

  const btn = $("loginSubmitBtn");
  btn.disabled = true;
  $("loginBtnLabel").innerHTML = '<span class="spinner"></span>';

  try {
    await signInWithEmailAndPassword(auth, LOGIN_EMAIL, pass);
  } catch (err) {
    console.error(err);
    errEl.textContent = "Usuário ou senha inválidos.";
    errEl.classList.add("show");
  } finally {
    btn.disabled = false;
    $("loginBtnLabel").textContent = "Entrar";
  }
});

$("logoutBtn").addEventListener("click", async () => {
  await signOut(auth);
});

onAuthStateChanged(auth, (user) => {
  $("loadingOverlay").classList.add("hidden");
  if (user) {
    $("loginScreen").classList.add("hidden");
    $("appShell").classList.remove("hidden");
    startDataListeners();
  } else {
    $("appShell").classList.add("hidden");
    $("loginScreen").classList.remove("hidden");
    if (unsubscribeSales) unsubscribeSales();
    allSales = [];
  }
});

// ---------------------------------------------------------------------------
// Dados em tempo real
// ---------------------------------------------------------------------------
function startDataListeners() {
  unsubscribeSales = onSnapshot(query(salesCol, orderBy("dataVenda", "desc")), (snap) => {
    allSales = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    populateModeloFilter();
    renderDashboard();
    renderHistorico();
    renderRelatorios();
  }, (err) => {
    console.error(err);
    toast("Erro ao carregar vendas: " + err.message, "error");
  });

  getDoc(configDocRef).then((snap) => {
    if (snap.exists() && snap.data().metaVendas) {
      monthlyGoal = snap.data().metaVendas;
      $("goalTarget").textContent = monthlyGoal;
    }
  });
}

// ---------------------------------------------------------------------------
// Formulário — preencher selects estáticos
// ---------------------------------------------------------------------------
const modeloSelect = $("fModelo");
IPHONE_MODELS.forEach((m) => {
  const opt = document.createElement("option");
  opt.value = m; opt.textContent = m;
  modeloSelect.appendChild(opt);
});

$("fData").value = todayISO();

$("fCategoria").addEventListener("change", () => {
  $("fGarantia").value = GARANTIA_MAP[$("fCategoria").value] || "";
});

function recalcLucro() {
  const venda = parseFloat($("fValorVenda").value) || 0;
  const compra = parseFloat($("fValorCompra").value) || 0;
  const lucro = venda - compra;
  const el = $("fLucro");
  el.value = brl(lucro);
  el.style.color = lucro >= 0 ? "var(--success)" : "var(--danger)";
}
$("fValorVenda").addEventListener("input", recalcLucro);
$("fValorCompra").addEventListener("input", recalcLucro);

$("fFormaPagamento").addEventListener("change", () => {
  const v = $("fFormaPagamento").value;
  $("parcelasField").classList.toggle("hidden", v !== "Cartão crédito");
  const isTrade = v === "Troca/Trade-in";
  $("tradeInModeloField").classList.toggle("hidden", !isTrade);
  $("tradeInValorField").classList.toggle("hidden", !isTrade);
});

document.querySelectorAll('.chip-check input[type=checkbox]').forEach((cb) => {
  cb.addEventListener("change", () => {
    cb.closest(".chip-check").classList.toggle("checked", cb.checked);
  });
});

// IMEI duplicado
let imeiCheckTimer;
$("fImei").addEventListener("input", () => {
  clearTimeout(imeiCheckTimer);
  const imei = $("fImei").value.trim();
  const warnEl = $("imeiWarning");
  if (!imei) { warnEl.classList.remove("show"); return; }
  imeiCheckTimer = setTimeout(() => {
    const dup = allSales.find((s) => s.imei === imei && s.id !== editingId);
    if (dup) {
      $("imeiWarningText").textContent = `Este IMEI já foi cadastrado na venda de ${dup.clienteNome || "—"} em ${formatDateBR(dup.dataVenda)}.`;
      warnEl.classList.add("show");
    } else {
      warnEl.classList.remove("show");
    }
  }, 250);
});

function formatDateBR(iso) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

// ---------------------------------------------------------------------------
// Salvar venda
// ---------------------------------------------------------------------------
$("saleForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  const imei = $("fImei").value.trim();
  const dup = allSales.find((s) => s.imei === imei && s.id !== editingId);
  if (dup) {
    const proceed = confirm(`Atenção: o IMEI ${imei} já está cadastrado na venda de ${dup.clienteNome || "—"}.\n\nDeseja salvar mesmo assim?`);
    if (!proceed) return;
  }

  const valorVenda = parseFloat($("fValorVenda").value) || 0;
  const valorCompra = parseFloat($("fValorCompra").value) || 0;

  const brindes = Array.from(document.querySelectorAll('.chip-check input[name=brinde]:checked')).map((cb) => cb.value);

  const formaPagamento = $("fFormaPagamento").value;

  const payload = {
    categoria: $("fCategoria").value,
    modelo: $("fModelo").value,
    capacidade: $("fCapacidade").value,
    cor: $("fCor").value.trim(),
    imei,
    valorVenda,
    valorCompra,
    lucro: valorVenda - valorCompra,
    formaPagamento,
    parcelas: formaPagamento === "Cartão crédito" ? Number($("fParcelas").value) : null,
    tradeIn: formaPagamento === "Troca/Trade-in" ? {
      modelo: $("fTradeInModelo").value.trim(),
      valor: parseFloat($("fTradeInValor").value) || 0,
    } : null,
    brindes,
    garantia: $("fGarantia").value.trim(),
    status: $("fStatus").value,
    clienteNome: $("fClienteNome").value.trim(),
    clienteWhatsapp: $("fClienteWhats").value.trim(),
    dataVenda: $("fData").value,
    vendedor: $("fVendedor").value,
    observacoes: $("fObs").value.trim(),
    updatedAt: serverTimestamp(),
  };

  const btn = $("saveSaleBtn");
  btn.disabled = true;

  try {
    if (editingId) {
      await updateDoc(doc(db, "vendas", editingId), payload);
      toast("Venda atualizada com sucesso.", "success");
    } else {
      payload.createdAt = serverTimestamp();
      await addDoc(salesCol, payload);
      toast("Venda registrada com sucesso.", "success");
    }
    resetForm();
    showView("historico");
  } catch (err) {
    console.error(err);
    toast("Erro ao salvar venda: " + err.message, "error");
  } finally {
    btn.disabled = false;
  }
});

function resetForm() {
  $("saleForm").reset();
  $("fData").value = todayISO();
  $("fLucro").value = brl(0);
  $("fGarantia").value = "";
  $("parcelasField").classList.add("hidden");
  $("tradeInModeloField").classList.add("hidden");
  $("tradeInValorField").classList.add("hidden");
  $("imeiWarning").classList.remove("show");
  document.querySelectorAll(".chip-check").forEach((c) => c.classList.remove("checked"));
  editingId = null;
  $("saleId").value = "";
  $("formTitle").innerHTML = 'Nova <span>Venda</span>';
  $("cancelEditBtn").classList.add("hidden");
  $("saveSaleBtn").textContent = "Salvar venda";
}
$("resetFormBtn").addEventListener("click", resetForm);
$("cancelEditBtn").addEventListener("click", () => { resetForm(); showView("historico"); });

function loadSaleIntoForm(sale) {
  editingId = sale.id;
  $("saleId").value = sale.id;
  $("fCategoria").value = sale.categoria || "";
  $("fModelo").value = sale.modelo || "";
  $("fCapacidade").value = sale.capacidade || "";
  $("fCor").value = sale.cor || "";
  $("fImei").value = sale.imei || "";
  $("fValorVenda").value = sale.valorVenda ?? "";
  $("fValorCompra").value = sale.valorCompra ?? "";
  recalcLucro();
  $("fFormaPagamento").value = sale.formaPagamento || "";
  $("fFormaPagamento").dispatchEvent(new Event("change"));
  if (sale.parcelas) $("fParcelas").value = String(sale.parcelas);
  if (sale.tradeIn) {
    $("fTradeInModelo").value = sale.tradeIn.modelo || "";
    $("fTradeInValor").value = sale.tradeIn.valor ?? "";
  }
  document.querySelectorAll('.chip-check input[name=brinde]').forEach((cb) => {
    cb.checked = (sale.brindes || []).includes(cb.value);
    cb.closest(".chip-check").classList.toggle("checked", cb.checked);
  });
  $("fGarantia").value = sale.garantia || "";
  $("fStatus").value = sale.status || "Concluída";
  $("fClienteNome").value = sale.clienteNome || "";
  $("fClienteWhats").value = sale.clienteWhatsapp || "";
  $("fData").value = sale.dataVenda || todayISO();
  $("fVendedor").value = sale.vendedor || "";
  $("fObs").value = sale.observacoes || "";

  $("formTitle").innerHTML = 'Editar <span>Venda</span>';
  $("cancelEditBtn").classList.remove("hidden");
  $("saveSaleBtn").textContent = "Salvar alterações";
  showView("nova-venda");
}

// ---------------------------------------------------------------------------
// Exclusão
// ---------------------------------------------------------------------------
$("cancelDeleteBtn").addEventListener("click", () => { $("deleteModal").classList.add("hidden"); pendingDeleteId = null; });
$("confirmDeleteBtn").addEventListener("click", async () => {
  if (!pendingDeleteId) return;
  try {
    await deleteDoc(doc(db, "vendas", pendingDeleteId));
    toast("Venda excluída.", "success");
  } catch (err) {
    console.error(err);
    toast("Erro ao excluir: " + err.message, "error");
  }
  $("deleteModal").classList.add("hidden");
  pendingDeleteId = null;
});

// ---------------------------------------------------------------------------
// Filtro por período (utilitário compartilhado)
// ---------------------------------------------------------------------------
function inPeriod(dateISO, periodo, ini, fim) {
  if (!dateISO) return false;
  const d = dateISO;
  const now = new Date();
  if (periodo === "todos") return true;
  if (periodo === "hoje") return d === todayISO();
  if (periodo === "semana") {
    const past = new Date(); past.setDate(now.getDate() - 7);
    return d >= past.toISOString().slice(0, 10) && d <= todayISO();
  }
  if (periodo === "mes") {
    const ym = now.toISOString().slice(0, 7);
    return d.startsWith(ym);
  }
  if (periodo === "personalizado") {
    if (ini && d < ini) return false;
    if (fim && d > fim) return false;
    return true;
  }
  return true;
}

// ---------------------------------------------------------------------------
// HISTÓRICO
// ---------------------------------------------------------------------------
function populateModeloFilter() {
  const sel = $("filterModelo");
  const current = sel.value;
  const models = Array.from(new Set(allSales.map((s) => s.modelo).filter(Boolean))).sort();
  sel.innerHTML = '<option value="todos">Modelo: Todos</option>' + models.map((m) => `<option value="${m}">${m}</option>`).join("");
  sel.value = models.includes(current) ? current : "todos";
}

$("filterPeriodo").addEventListener("change", () => {
  const custom = $("filterPeriodo").value === "personalizado";
  $("filterDataIni").classList.toggle("hidden", !custom);
  $("filterDataFim").classList.toggle("hidden", !custom);
  renderHistorico();
});
["searchInput", "filterDataIni", "filterDataFim", "filterCategoria", "filterVendedor", "filterPagamento", "filterModelo"].forEach((id) => {
  $(id).addEventListener("input", renderHistorico);
  $(id).addEventListener("change", renderHistorico);
});
$("clearFiltersBtn").addEventListener("click", () => {
  $("searchInput").value = "";
  $("filterPeriodo").value = "todos";
  $("filterDataIni").value = ""; $("filterDataFim").value = "";
  $("filterDataIni").classList.add("hidden"); $("filterDataFim").classList.add("hidden");
  $("filterCategoria").value = "todos";
  $("filterVendedor").value = "todos";
  $("filterPagamento").value = "todos";
  $("filterModelo").value = "todos";
  renderHistorico();
});

function getFilteredSales() {
  const term = $("searchInput").value.trim().toLowerCase();
  const periodo = $("filterPeriodo").value;
  const ini = $("filterDataIni").value, fim = $("filterDataFim").value;
  const categoria = $("filterCategoria").value;
  const vendedor = $("filterVendedor").value;
  const pagamento = $("filterPagamento").value;
  const modelo = $("filterModelo").value;

  return allSales.filter((s) => {
    if (term) {
      const hay = `${s.clienteNome || ""} ${s.imei || ""} ${s.modelo || ""}`.toLowerCase();
      if (!hay.includes(term)) return false;
    }
    if (!inPeriod(s.dataVenda, periodo, ini, fim)) return false;
    if (categoria !== "todos" && s.categoria !== categoria) return false;
    if (vendedor !== "todos" && s.vendedor !== vendedor) return false;
    if (pagamento !== "todos" && s.formaPagamento !== pagamento) return false;
    if (modelo !== "todos" && s.modelo !== modelo) return false;
    return true;
  });
}

function renderHistorico() {
  if ($("view-historico").classList.contains("hidden")) return;
  const list = getFilteredSales();
  $("historicoCount").textContent = `${list.length} venda${list.length === 1 ? "" : "s"} encontrada${list.length === 1 ? "" : "s"}`;
  const tbody = $("historicoTbody");
  tbody.innerHTML = "";
  $("historicoEmpty").classList.toggle("hidden", list.length > 0);

  list.forEach((s) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${formatDateBR(s.dataVenda)}</td>
      <td>${escapeHtml(s.clienteNome || "—")}</td>
      <td>${escapeHtml(s.modelo || "—")}</td>
      <td>${escapeHtml(s.capacidade || "—")}</td>
      <td><span class="badge ${CATEGORIA_BADGE[s.categoria] || ""}">${escapeHtml(s.categoria || "—")}</span></td>
      <td>${brl(s.valorVenda)}</td>
      <td style="color:${(s.lucro || 0) >= 0 ? 'var(--success)' : 'var(--danger)'}">${brl(s.lucro)}</td>
      <td>${escapeHtml(s.formaPagamento || "—")}${s.parcelas ? ` (${s.parcelas}x)` : ""}</td>
      <td>${escapeHtml(s.vendedor || "—")}</td>
      <td><span class="badge ${STATUS_BADGE[s.status] || ""}">${escapeHtml(s.status || "—")}</span></td>
      <td>
        <div class="row-actions">
          <button class="btn-icon btn-sm" data-edit="${s.id}" title="Editar">✎</button>
          <button class="btn-icon btn-sm" data-del="${s.id}" title="Excluir">🗑</button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });

  tbody.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => {
    const s = allSales.find((x) => x.id === b.dataset.edit);
    if (s) loadSaleIntoForm(s);
  }));
  tbody.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => {
    pendingDeleteId = b.dataset.del;
    $("deleteModal").classList.remove("hidden");
  }));
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---------------------------------------------------------------------------
// DASHBOARD
// ---------------------------------------------------------------------------
function computeAggregates(sales) {
  const valid = sales.filter((s) => s.status !== "Cancelada");
  const count = valid.length;
  const revenue = valid.reduce((sum, s) => sum + (Number(s.valorVenda) || 0), 0);
  const profit = valid.reduce((sum, s) => sum + (Number(s.lucro) || 0), 0);
  const ticket = count ? revenue / count : 0;
  return { count, revenue, profit, ticket };
}

function renderDashboard() {
  if ($("view-dashboard").classList.contains("hidden")) return;

  const ym = new Date().toISOString().slice(0, 7);
  const monthSales = allSales.filter((s) => (s.dataVenda || "").startsWith(ym));
  const agg = computeAggregates(monthSales);

  $("statCount").textContent = agg.count;
  $("statRevenue").textContent = brl(agg.revenue);
  $("statProfit").textContent = brl(agg.profit);
  $("statTicket").textContent = brl(agg.ticket);

  $("goalCurrent").textContent = agg.count;
  $("goalTarget").textContent = monthlyGoal;
  const pct = Math.min(100, monthlyGoal ? (agg.count / monthlyGoal) * 100 : 0);
  $("goalProgressFill").style.width = pct + "%";

  // ranking de modelos (mês atual)
  const rankMap = {};
  monthSales.filter((s) => s.status !== "Cancelada").forEach((s) => {
    rankMap[s.modelo] = (rankMap[s.modelo] || 0) + 1;
  });
  const ranked = Object.entries(rankMap).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const rankList = $("rankList");
  if (ranked.length === 0) {
    rankList.innerHTML = '<div class="text-muted" style="font-size:13px;">Sem dados ainda.</div>';
  } else {
    const max = ranked[0][1];
    rankList.innerHTML = ranked.map(([modelo, qty], i) => `
      <div class="rank-item">
        <div class="rank-index">${i + 1}</div>
        <div class="rank-bar-wrap">
          <div class="rank-meta"><span>${escapeHtml(modelo)}</span><b>${qty}</b></div>
          <div class="rank-bar-track"><div class="rank-bar-fill" style="width:${(qty / max) * 100}%"></div></div>
        </div>
      </div>
    `).join("");
  }

  // gráfico vendas por mês (últimos 6 meses)
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i);
    months.push(d.toISOString().slice(0, 7));
  }
  const monthLabels = months.map((m) => {
    const [y, mm] = m.split("-");
    return new Date(y, mm - 1, 1).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
  });
  const monthData = months.map((m) => allSales.filter((s) => (s.dataVenda || "").startsWith(m) && s.status !== "Cancelada").length);

  chartMonthly = renderBarChart(chartMonthly, "chartMonthly", monthLabels, monthData, "Vendas");

  // distribuição forma de pagamento (mês atual)
  const payMap = {};
  monthSales.filter((s) => s.status !== "Cancelada").forEach((s) => {
    payMap[s.formaPagamento] = (payMap[s.formaPagamento] || 0) + 1;
  });
  chartPayment = renderDoughnutChart(chartPayment, "chartPayment", Object.keys(payMap), Object.values(payMap));
}

function chartPalette() {
  return ["#FF5100", "#7B2CBF", "#FF6B00", "#B47CF0", "#F5B942", "#22C55E", "#5C566B"];
}

function renderBarChart(instance, canvasId, labels, data, label) {
  if (instance) instance.destroy();
  const ctx = $(canvasId).getContext("2d");
  return new Chart(ctx, {
    type: "bar",
    data: { labels, datasets: [{ label, data, backgroundColor: "#FF5100", borderRadius: 6, maxBarThickness: 42 }] },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: "#B9B4C6" }, grid: { display: false } },
        y: { ticks: { color: "#B9B4C6", precision: 0 }, grid: { color: "#1E1A28" }, beginAtZero: true },
      },
    },
  });
}

function renderDoughnutChart(instance, canvasId, labels, data) {
  if (instance) instance.destroy();
  const ctx = $(canvasId).getContext("2d");
  if (!labels.length) {
    return null;
  }
  return new Chart(ctx, {
    type: "doughnut",
    data: { labels, datasets: [{ data, backgroundColor: chartPalette(), borderWidth: 0 }] },
    options: {
      responsive: true,
      plugins: { legend: { position: "bottom", labels: { color: "#B9B4C6", boxWidth: 12, padding: 14 } } },
    },
  });
}

// Meta mensal
$("editGoalBtn").addEventListener("click", () => {
  $("goalInput").value = monthlyGoal;
  $("goalModal").classList.remove("hidden");
});
$("cancelGoalBtn").addEventListener("click", () => $("goalModal").classList.add("hidden"));
$("confirmGoalBtn").addEventListener("click", async () => {
  const val = Number($("goalInput").value) || DEFAULT_MONTHLY_GOAL;
  monthlyGoal = val;
  try {
    await setDoc(configDocRef, { metaVendas: val }, { merge: true });
    toast("Meta atualizada.", "success");
  } catch (err) {
    console.error(err);
    toast("Erro ao salvar meta: " + err.message, "error");
  }
  $("goalModal").classList.add("hidden");
  renderDashboard();
});

// ---------------------------------------------------------------------------
// RELATÓRIOS
// ---------------------------------------------------------------------------
$("reportMonth").value = new Date().toISOString().slice(0, 7);
$("reportMonth").addEventListener("change", renderRelatorios);

function getReportSales() {
  const ym = $("reportMonth").value || new Date().toISOString().slice(0, 7);
  return allSales.filter((s) => (s.dataVenda || "").startsWith(ym));
}

function renderRelatorios() {
  if ($("view-relatorios").classList.contains("hidden")) return;
  const sales = getReportSales();
  const agg = computeAggregates(sales);

  $("repCount").textContent = agg.count;
  $("repRevenue").textContent = brl(agg.revenue);
  $("repProfit").textContent = brl(agg.profit);
  $("repTicket").textContent = brl(agg.ticket);

  const modelMap = {};
  sales.filter((s) => s.status !== "Cancelada").forEach((s) => { modelMap[s.modelo] = (modelMap[s.modelo] || 0) + 1; });
  const modelEntries = Object.entries(modelMap).sort((a, b) => b[1] - a[1]).slice(0, 8);
  chartReportModels = renderBarChart(chartReportModels, "chartReportModels", modelEntries.map((e) => e[0]), modelEntries.map((e) => e[1]), "Unidades");

  const payMap = {};
  sales.filter((s) => s.status !== "Cancelada").forEach((s) => { payMap[s.formaPagamento] = (payMap[s.formaPagamento] || 0) + 1; });
  chartReportPayment = renderDoughnutChart(chartReportPayment, "chartReportPayment", Object.keys(payMap), Object.values(payMap));
}

// Export CSV
$("exportCsvBtn").addEventListener("click", () => {
  const sales = getReportSales();
  if (!sales.length) { toast("Nenhuma venda no período selecionado.", "error"); return; }
  const headers = ["Data", "Cliente", "WhatsApp", "Categoria", "Modelo", "Capacidade", "Cor", "IMEI", "Valor Venda", "Valor Compra", "Lucro", "Pagamento", "Parcelas", "Vendedor", "Status", "Garantia", "Observações"];
  const rows = sales.map((s) => [
    formatDateBR(s.dataVenda), s.clienteNome, s.clienteWhatsapp, s.categoria, s.modelo, s.capacidade, s.cor, s.imei,
    s.valorVenda, s.valorCompra, s.lucro, s.formaPagamento, s.parcelas || "", s.vendedor, s.status, s.garantia, s.observacoes,
  ]);
  const csv = [headers, ...rows].map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
  downloadBlob(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }), `orbita-vendas-${$("reportMonth").value}.csv`);
});

// Export Excel
$("exportXlsxBtn").addEventListener("click", () => {
  const sales = getReportSales();
  if (!sales.length) { toast("Nenhuma venda no período selecionado.", "error"); return; }
  const rows = sales.map((s) => ({
    Data: formatDateBR(s.dataVenda), Cliente: s.clienteNome, WhatsApp: s.clienteWhatsapp, Categoria: s.categoria,
    Modelo: s.modelo, Capacidade: s.capacidade, Cor: s.cor, IMEI: s.imei, "Valor Venda": s.valorVenda,
    "Valor Compra": s.valorCompra, Lucro: s.lucro, Pagamento: s.formaPagamento, Parcelas: s.parcelas || "",
    Vendedor: s.vendedor, Status: s.status, Garantia: s.garantia, Observações: s.observacoes,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Vendas");
  XLSX.writeFile(wb, `orbita-vendas-${$("reportMonth").value}.xlsx`);
});

// Export PDF
$("exportPdfBtn").addEventListener("click", () => {
  const sales = getReportSales();
  if (!sales.length) { toast("Nenhuma venda no período selecionado.", "error"); return; }
  const agg = computeAggregates(sales);
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ orientation: "landscape" });

  pdf.setFontSize(18);
  pdf.setTextColor(255, 81, 0);
  pdf.text("Órbita Imports — Relatório de Vendas", 14, 16);
  pdf.setFontSize(10);
  pdf.setTextColor(80, 80, 80);
  pdf.text(`Período: ${$("reportMonth").value}  |  Vendas: ${agg.count}  |  Faturamento: ${brl(agg.revenue)}  |  Lucro: ${brl(agg.profit)}  |  Ticket médio: ${brl(agg.ticket)}`, 14, 23);

  pdf.autoTable({
    startY: 30,
    head: [["Data", "Cliente", "Modelo", "Cap.", "Categoria", "Venda", "Lucro", "Pagamento", "Vendedor", "Status"]],
    body: sales.map((s) => [
      formatDateBR(s.dataVenda), s.clienteNome, s.modelo, s.capacidade, s.categoria,
      brl(s.valorVenda), brl(s.lucro), s.formaPagamento, s.vendedor, s.status,
    ]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [255, 81, 0] },
  });

  pdf.save(`orbita-vendas-${$("reportMonth").value}.pdf`);
});

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}
