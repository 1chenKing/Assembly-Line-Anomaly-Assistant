const params = new URLSearchParams(window.location.search);
const stateKey = params.get("wo_id") || params.get("id") || "latest_diagnosis";

const els = {
  priorityAlert: document.getElementById("priority-alert"),
  priorityTitle: document.getElementById("priority-title"),
  priorityMessage: document.getElementById("priority-message"),
  priorityActions: document.getElementById("priority-actions"),
  faultCode: document.getElementById("fault-code"),
  faultSeverity: document.getElementById("fault-severity"),
  faultSystem: document.getElementById("fault-system"),
  faultDistance: document.getElementById("fault-distance"),
  faultDescription: document.getElementById("fault-description"),
  diagnosisText: document.getElementById("diagnosis-text"),
  reportTime: document.getElementById("report-time"),
  freqTotal: document.getElementById("freq-total"),
  freqWeek: document.getElementById("freq-week"),
  freqAvg: document.getElementById("freq-avg"),
  freqFlag: document.getElementById("freq-flag"),
  freqNote: document.getElementById("freq-note"),
  cardJudgment: document.getElementById("card-judgment"),
  cardCauses: document.getElementById("card-causes"),
  cardSteps: document.getElementById("card-steps"),
  cardSafety: document.getElementById("card-safety"),
  cardTools: document.getElementById("card-tools"),
  basisKnowledge: document.getElementById("basis-knowledge"),
  basisHistory: document.getElementById("basis-history"),
  basisSuggestion: document.getElementById("basis-suggestion"),
  basisParts: document.getElementById("basis-parts"),
  woBar: document.getElementById("wo-bar"),
  woId: document.getElementById("wo-id"),
  woStatus: document.getElementById("wo-status"),
  woMachine: document.getElementById("wo-machine"),
  woOperator: document.getElementById("wo-operator"),
  woActions: document.getElementById("wo-actions")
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

function renderList(container, items, fallback) {
  container.innerHTML = "";
  (items && items.length ? items : [fallback]).forEach((item) => {
    const li = document.createElement("li");
    li.textContent = item;
    container.appendChild(li);
  });
}

function renderPriorityAlert(alert) {
  if (!alert) {
    els.priorityAlert.classList.add("hidden");
    return;
  }
  els.priorityAlert.classList.remove("hidden");
  els.priorityAlert.classList.remove("warning", "high");
  els.priorityAlert.classList.add(alert.level || "warning");
  els.priorityTitle.textContent = alert.title || "风险提醒";
  els.priorityMessage.textContent = alert.message || "请优先完成安全动作。";
  els.priorityActions.innerHTML = "";
  (alert.actions || []).forEach((action) => {
    const tag = document.createElement("span");
    tag.textContent = action;
    els.priorityActions.appendChild(tag);
  });
}

function renderWorkOrderBar(data) {
  if (!data.wo_id) {
    els.woBar.classList.add("hidden");
    return;
  }
  els.woBar.classList.remove("hidden");
  els.woId.textContent = data.wo_id;
  const status = data.work_order_status || "待处理";
  els.woStatus.textContent = status;
  els.woStatus.className = `status-badge ${STATUS_TONE[status] || "status-pending"}`;
  els.woMachine.textContent = data.machine_id || "--";
  els.woOperator.textContent = data.operator || "--";

  els.woActions.innerHTML = "";
  const actions = [];
  if (status === "待处理") actions.push({ label: "开始处理", target: "处理中", cls: "action-primary" });
  if (status === "处理中") actions.push({ label: "标记已修复", target: "已修复", cls: "action-success" });
  if (status === "待处理" || status === "处理中") actions.push({ label: "关闭工单", target: "已关闭", cls: "action-ghost" });
  actions.push({ label: "去工单跟踪", target: "", cls: "action-link", href: "/work-orders" });

  actions.forEach((a) => {
    const button = document.createElement("button");
    button.className = `action-btn ${a.cls}`;
    button.textContent = a.label;
    if (a.href) {
      button.classList.add("action-link");
      button.addEventListener("click", () => { window.location.href = a.href; });
    } else {
      button.dataset.target = a.target;
      button.addEventListener("click", () => updateStatus(a.target));
    }
    els.woActions.appendChild(button);
  });
}

async function updateStatus(target) {
  const woId = els.woId.textContent;
  if (!woId) return;
  try {
    const response = await fetch(`/work-orders/${encodeURIComponent(woId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: target })
    });
    const data = await response.json();
    if (!response.ok || !data.success) {
      alert(data.detail || "更新失败");
      return;
    }
    loadResult();
  } catch (error) {
    alert("更新失败，请检查后端服务");
  }
}

function renderFallback(data) {
  const frequency = data.frequency || {};
  const faultInfo = {
    fault_code: data.fault_code,
    cause: data.cause || data.description,
    suggestion: data.suggestion || "",
    safety_notes: data.safety_notes || "",
    tools_needed: data.tools_needed || ""
  };

  els.faultCode.textContent = fmt(data.fault_code);
  els.faultSeverity.textContent = fmt(data.severity);
  els.faultSystem.textContent = fmt(data.system);
  els.faultDistance.textContent = fmt(data.retrieval?.distance);
  els.faultDescription.textContent = fmt(data.description, "暂无基础说明");
  els.diagnosisText.textContent = data.diagnosis || [
    `故障判断：${data.description || "暂无"}`,
    `可能原因：${data.cause || "暂无"}`,
    `处理步骤：${data.suggestion || "暂无"}`,
    `安全提醒：${data.safety_notes || "停机后再检修"}`,
    `所需工具：${data.tools_needed || "按现场配置"}`,
  ].join("\n");
  els.reportTime.textContent = new Date().toLocaleString("zh-CN", { hour12: false });

  els.freqTotal.textContent = fmt(frequency.total_count, "0");
  els.freqWeek.textContent = fmt(frequency.last_7_days, "0");
  els.freqAvg.textContent = frequency.avg_downtime_min ? `${frequency.avg_downtime_min} 分钟` : "--";
  els.freqFlag.textContent = frequency.is_frequent ? "频发" : "正常";
  els.freqNote.textContent = Array.isArray(frequency.affected_machines) && frequency.affected_machines.length
    ? `涉及机台：${frequency.affected_machines.join("、")}`
    : "暂无历史频发信号";

  renderList(els.cardJudgment, data.diagnosis_sections?.fault_judgment, "暂无故障判断");
  renderList(els.cardCauses, data.diagnosis_sections?.possible_causes, "暂无可能原因");
  renderList(els.cardSteps, data.diagnosis_sections?.handling_steps, "暂无处理步骤");
  renderList(els.cardSafety, data.diagnosis_sections?.safety_notes, "暂无安全提醒");
  renderList(els.cardTools, data.diagnosis_sections?.tools_needed, "暂无所需工具");
  els.basisKnowledge.textContent = data.basis?.knowledge_hit || "暂无知识库摘要";
  els.basisHistory.textContent = `历史 ${frequency.total_count || 0} 次，最近 7 天 ${frequency.last_7_days || 0} 次`;
  els.basisSuggestion.textContent = data.basis?.standard_suggestion || "暂无标准建议";
  els.basisParts.textContent = data.basis?.related_parts || "暂无相关部件信息";
  renderPriorityAlert(data.priority_alert);
  renderWorkOrderBar(data);
}

async function loadResult() {
  try {
    const response = await fetch(`/diagnosis/latest?wo_id=${encodeURIComponent(stateKey)}`);
    if (!response.ok) throw new Error("load failed");
    const data = await response.json();
    renderFallback(data);
  } catch (error) {
    els.diagnosisText.textContent = "结果加载失败，请返回首页重新生成。";
  }
}

loadResult();
