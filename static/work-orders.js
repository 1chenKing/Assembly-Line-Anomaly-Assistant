const state = {
  status: "",
  machine_id: "",
  operator: "",
  fault_code: ""
};

const els = {
  statusFilter: document.getElementById("status-filter"),
  machineFilter: document.getElementById("machine-filter"),
  operatorFilter: document.getElementById("operator-filter"),
  faultFilter: document.getElementById("fault-filter"),
  filterForm: document.getElementById("wo-filter-form"),
  resetFilters: document.getElementById("reset-filters"),
  summaryPending: document.getElementById("summary-pending"),
  summaryProcessing: document.getElementById("summary-processing"),
  summaryResolved: document.getElementById("summary-resolved"),
  recordsTotal: document.getElementById("records-total"),
  woBody: document.getElementById("wo-body")
};

const STATUS_TONE = {
  "待处理": "status-pending",
  "处理中": "status-processing",
  "已修复": "status-resolved",
  "已关闭": "status-closed"
};

function fmt(value, fallback = "--") {
  return value === null || value === undefined || value === "" ? fallback : value;
}

function formatTimestamp(raw) {
  if (!raw) return "--";
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function fillSelect(select, options, placeholder) {
  const current = select.value;
  select.innerHTML = `<option value="">${placeholder}</option>`;
  options.forEach((item) => {
    const option = document.createElement("option");
    option.value = item;
    option.textContent = item;
    select.appendChild(option);
  });
  select.value = current || "";
}

function severityClass(severity) {
  const sev = String(severity || "").trim();
  if (sev === "高") return "sev-high";
  if (sev === "中") return "sev-mid";
  if (sev === "低") return "sev-low";
  return "sev-none";
}

function updateSummary(summary) {
  els.summaryPending.textContent = fmt(summary.pending, "0");
  els.summaryProcessing.textContent = fmt(summary.processing, "0");
  els.summaryResolved.textContent = fmt(summary.resolved, "0");
}

function buildRow(order) {
  const row = document.createElement("tr");
  const status = order.status || "待处理";
  const actions = [];

  if (status === "待处理") {
    actions.push({ label: "开始处理", target: "处理中", cls: "action-primary" });
  }
  if (status === "处理中") {
    actions.push({ label: "标记已修复", target: "已修复", cls: "action-success" });
  }
  if (status === "待处理" || status === "处理中") {
    actions.push({ label: "关闭", target: "已关闭", cls: "action-ghost" });
  }

  const actionHtml = actions.length
    ? actions.map((a) => `<button class="action-btn ${a.cls}" data-wo="${order.wo_id}" data-target="${a.target}">${a.label}</button>`).join("")
    : `<a class="action-btn action-link" href="/result?wo_id=${encodeURIComponent(order.wo_id)}">查看详情</a>`;

  row.innerHTML = `
    <td><a class="wo-link" href="/result?wo_id=${encodeURIComponent(order.wo_id)}">${order.wo_id}</a></td>
    <td>${formatTimestamp(order.created_at)}</td>
    <td>${order.machine_id || "--"}</td>
    <td>${order.fault_code || "--"}</td>
    <td><span class="sev-badge ${severityClass(order.severity)}">${order.severity || "--"}</span></td>
    <td>${order.operator || "--"}</td>
    <td><span class="status-badge ${STATUS_TONE[status] || "status-pending"}">${status}</span></td>
    <td class="action-cell">${actionHtml}</td>
  `;
  return row;
}

async function loadWorkOrders() {
  const params = new URLSearchParams();
  if (state.status) params.set("status", state.status);
  if (state.machine_id) params.set("machine_id", state.machine_id);
  if (state.operator) params.set("operator", state.operator);
  if (state.fault_code) params.set("fault_code", state.fault_code);
  params.set("limit", "100");

  try {
    const response = await fetch(`/api/work-orders?${params.toString()}`);
    if (!response.ok) throw new Error("load failed");
    const data = await response.json();

    updateSummary(data.summary || {});
    fillSelect(els.machineFilter, data.machine_options || [], "全部机台");
    fillSelect(els.operatorFilter, data.operator_options || [], "全部报修人");
    els.machineFilter.value = state.machine_id;
    els.operatorFilter.value = state.operator;

    els.recordsTotal.textContent = `共 ${data.total || 0} 条`;
    els.woBody.innerHTML = "";
    if (!data.orders || !data.orders.length) {
      els.woBody.innerHTML = `<tr><td colspan="8">暂无匹配工单</td></tr>`;
      return;
    }
    data.orders.forEach((order) => els.woBody.appendChild(buildRow(order)));
  } catch (error) {
    els.woBody.innerHTML = `<tr><td colspan="8">工单读取失败</td></tr>`;
  }
}

async function updateStatus(woId, target) {
  try {
    const response = await fetch(`/api/work-orders/${encodeURIComponent(woId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: target })
    });
    const data = await response.json();
    if (!response.ok || !data.success) {
      alert(data.detail || "更新失败");
      return;
    }
    await loadWorkOrders();
  } catch (error) {
    alert("更新失败，请检查后端服务");
  }
}

els.woBody.addEventListener("click", (event) => {
  const button = event.target.closest(".action-btn[data-wo]");
  if (!button) return;
  updateStatus(button.dataset.wo, button.dataset.target);
});

els.filterForm.addEventListener("submit", (event) => {
  event.preventDefault();
  state.status = els.statusFilter.value;
  state.machine_id = els.machineFilter.value;
  state.operator = els.operatorFilter.value;
  state.fault_code = els.faultFilter.value.trim().toUpperCase();
  loadWorkOrders();
});

els.resetFilters.addEventListener("click", () => {
  state.status = "";
  state.machine_id = "";
  state.operator = "";
  state.fault_code = "";
  els.statusFilter.value = "";
  els.machineFilter.value = "";
  els.operatorFilter.value = "";
  els.faultFilter.value = "";
  loadWorkOrders();
});

loadWorkOrders();
