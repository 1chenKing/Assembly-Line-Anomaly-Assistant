const els = {
  diagnoseForm: document.getElementById("diagnose-form"),
  diagnoseStatus: document.getElementById("diagnose-status"),
  fillDemo: document.getElementById("fill-demo"),
  description: document.getElementById("description"),
  machineId: document.getElementById("machine_id"),
  operator: document.getElementById("operator"),
  resultEmpty: document.getElementById("result-empty"),
  resultContent: document.getElementById("result-content"),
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
  queryForm: document.getElementById("query-form"),
  queryStatus: document.getElementById("query-status"),
  queryInput: document.getElementById("fault_query"),
  queryCard: document.getElementById("query-card"),
  queryCode: document.getElementById("query-code"),
  querySystem: document.getElementById("query-system"),
  queryDescription: document.getElementById("query-description"),
  querySeverity: document.getElementById("query-severity"),
  querySuggestion: document.getElementById("query-suggestion"),
  queryParts: document.getElementById("query-parts"),
  querySafety: document.getElementById("query-safety"),
  kbCount: document.getElementById("kb-count"),
  kbState: document.getElementById("kb-state"),
  faultCount: document.getElementById("fault-count"),
  historyCount: document.getElementById("history-count"),
  llmState: document.getElementById("llm-state"),
  healthState: document.getElementById("health-state")
};

function fmt(value, fallback = "--") {
  return value === null || value === undefined || value === "" ? fallback : value;
}

function setStatus(node, text, tone = "default") {
  node.textContent = text;
  node.className = tone === "subtle" ? "status-strip subtle" : "status-strip";
  if (tone === "error") {
    node.classList.add("status-error");
  } else if (tone === "loading") {
    node.classList.add("status-loading");
  }
}

function renderList(container, items, fallback) {
  container.innerHTML = "";
  (items && items.length ? items : [fallback]).forEach((item) => {
    const li = document.createElement("li");
    li.textContent = item;
    container.appendChild(li);
  });
}

function formatTimestamp(raw) {
  if (!raw) return "--";
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

async function loadStats() {
  try {
    const [statsResp, healthResp] = await Promise.all([fetch("/stats"), fetch("/health")]);
    const stats = await statsResp.json();
    const health = await healthResp.json();

    els.kbCount.textContent = fmt(stats.knowledge_base?.count);
    els.kbState.textContent = stats.knowledge_base?.available ? "知识库已连接" : "知识库未连接";
    els.faultCount.textContent = fmt(stats.fault_data_count);
    els.historyCount.textContent = fmt(stats.history_records);
    els.llmState.textContent = stats.llm_configured ? "已就绪" : "未配置";
    els.healthState.textContent = health.status === "healthy" ? "服务正常" : "服务降级";
  } catch (error) {
    els.kbState.textContent = "状态读取失败";
    els.healthState.textContent = "请检查后端服务";
  }
}

function renderPriorityAlert(alert) {
  if (!alert) {
    els.priorityAlert.classList.add("hidden");
    els.priorityAlert.classList.remove("warning", "high");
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

function renderBasis(basis) {
  const history = basis?.history_summary || {};
  els.basisKnowledge.textContent = basis?.knowledge_hit || "暂无命中文档摘要";
  els.basisHistory.textContent = `历史 ${history.total_count || 0} 次，最近 7 天 ${history.last_7_days || 0} 次，${history.is_frequent ? "属于频发故障" : "频次正常"}`;
  els.basisSuggestion.textContent = basis?.standard_suggestion || "暂无标准建议";
  els.basisParts.textContent = basis?.related_parts || "暂无相关部件信息";
}

function showResult(data) {
  els.resultEmpty.classList.add("hidden");
  els.resultContent.classList.remove("hidden");

  renderPriorityAlert(data.priority_alert);

  els.faultCode.textContent = fmt(data.fault_code);
  els.faultSeverity.textContent = fmt(data.severity);
  els.faultSystem.textContent = fmt(data.system);
  els.faultDistance.textContent = fmt(data.retrieval?.distance);
  els.faultDescription.textContent = fmt(data.description, "未返回基础说明");
  els.diagnosisText.textContent = fmt(data.diagnosis, "未返回诊断内容");
  els.reportTime.textContent = formatTimestamp(data.timestamp);

  const frequency = data.frequency || {};
  els.freqTotal.textContent = fmt(frequency.total_count, "0");
  els.freqWeek.textContent = fmt(frequency.last_7_days, "0");
  els.freqAvg.textContent = frequency.avg_downtime_min ? `${frequency.avg_downtime_min} 分钟` : "--";
  els.freqFlag.textContent = frequency.is_frequent ? "频发" : "正常";
  els.freqNote.textContent = Array.isArray(frequency.affected_machines) && frequency.affected_machines.length
    ? `涉及机台：${frequency.affected_machines.join("、")}`
    : "暂无历史频发信号";

  const sections = data.diagnosis_sections || {};
  renderList(els.cardJudgment, sections.fault_judgment, "暂无故障判断");
  renderList(els.cardCauses, sections.possible_causes, "暂无可能原因");
  renderList(els.cardSteps, sections.handling_steps, "暂无处理步骤");
  renderList(els.cardSafety, sections.safety_notes, "暂无安全提醒");
  renderList(els.cardTools, sections.tools_needed, "暂无所需工具");
  renderBasis(data.basis);
}

els.fillDemo.addEventListener("click", () => {
  els.description.value = "冲压机 A3 主轴电机温度报警，温度表显示 87°C，风扇区域明显发烫，并伴随焦糊味。";
  els.machineId.value = "冲压机 A3";
  els.operator.value = "小李";
  setStatus(els.diagnoseStatus, "演示案例已填入，可以直接提交");
});

els.diagnoseForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const payload = {
    description: els.description.value.trim(),
    machine_id: els.machineId.value.trim() || null,
    operator: els.operator.value.trim() || null
  };

  if (!payload.description) {
    setStatus(els.diagnoseStatus, "请先输入故障描述", "error");
    return;
  }

  setStatus(els.diagnoseStatus, "正在生成诊断报告...", "loading");

  try {
    const response = await fetch("/diagnose", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await response.json();

    if (!response.ok || !data.success) {
      setStatus(els.diagnoseStatus, data.message || "诊断失败", "error");
      return;
    }

    showResult(data);
    setStatus(els.diagnoseStatus, `诊断完成，识别为 ${data.fault_code}`);
  } catch (error) {
    setStatus(els.diagnoseStatus, "请求失败，请检查依赖和后端日志", "error");
  }
});

els.queryForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const code = els.queryInput.value.trim().toUpperCase();
  if (!code) {
    setStatus(els.queryStatus, "请输入故障代码", "error");
    return;
  }

  setStatus(els.queryStatus, `正在查询 ${code} ...`, "loading");
  try {
    const response = await fetch(`/query?fault_code=${encodeURIComponent(code)}`);
    const data = await response.json();
    if (!response.ok || !data.found) {
      setStatus(els.queryStatus, "没有找到这个故障代码", "error");
      els.queryCard.classList.add("hidden");
      return;
    }

    const info = data.data;
    els.queryCard.classList.remove("hidden");
    els.queryCode.textContent = fmt(info.fault_code);
    els.querySystem.textContent = fmt(info.system);
    els.queryDescription.textContent = fmt(info.description);
    els.querySeverity.textContent = fmt(info.severity);
    els.querySuggestion.textContent = fmt(info.suggestion);
    els.queryParts.textContent = fmt(info.related_parts);
    els.querySafety.textContent = fmt(info.safety_notes);
    setStatus(els.queryStatus, `${code} 查询成功`, "subtle");
  } catch (error) {
    setStatus(els.queryStatus, "查询失败，请检查接口是否可用", "error");
  }
});

loadStats();
