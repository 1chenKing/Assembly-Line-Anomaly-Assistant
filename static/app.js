const els = {
  topTodayCount: document.getElementById("top-today-count"),
  topPendingCount: document.getElementById("top-pending-count"),
  diagnoseForm: document.getElementById("diagnose-form"),
  diagnoseStatus: document.getElementById("diagnose-status"),
  fillDemo: document.getElementById("fill-demo"),
  clearDraft: document.getElementById("clear-draft"),
  description: document.getElementById("description"),
  voiceToggle: document.getElementById("voice-toggle"),
  voiceHint: document.getElementById("voice-hint"),
  machineId: document.getElementById("machine_id"),
  operator: document.getElementById("operator"),
  woPending: document.getElementById("wo-pending"),
  woProcessing: document.getElementById("wo-processing"),
  woResolved: document.getElementById("wo-resolved"),
  woToday: document.getElementById("wo-today"),
  recentList: document.getElementById("recent-list"),
  recentTotal: document.getElementById("recent-total"),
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
  queryReport: document.getElementById("query-report")
};

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
let isListening = false;

const STATUS_TONE = {
  "待处理": "status-pending",
  "处理中": "status-processing",
  "已修复": "status-resolved",
  "已关闭": "status-closed"
};

function fmt(value, fallback = "--") {
  return value === null || value === undefined || value === "" ? fallback : value;
}

function setStatus(node, text, tone = "default") {
  node.textContent = text;
  node.className = tone === "subtle" ? "status-strip subtle" : "status-strip";
  if (tone === "error") node.classList.add("status-error");
  if (tone === "loading") node.classList.add("status-loading");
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
  return `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function statusBadge(status) {
  const span = document.createElement("span");
  span.className = `status-badge ${STATUS_TONE[status] || "status-pending"}`;
  span.textContent = status || "待处理";
  return span;
}

async function loadStats() {
  try {
    const [statsResp, healthResp] = await Promise.all([fetch("/stats"), fetch("/health")]);
    const stats = await statsResp.json();
    const health = await healthResp.json();
    const wo = stats.work_orders || {};

    els.woPending.textContent = fmt(wo.pending, "0");
    els.woProcessing.textContent = fmt(wo.processing, "0");
    els.woResolved.textContent = fmt(wo.resolved, "0");
    els.woToday.textContent = fmt(wo.today_new, "0");
    els.topTodayCount.textContent = fmt(wo.today_new, "0");
    els.topPendingCount.textContent = fmt(wo.pending, "0");
  } catch (error) {
    els.woPending.textContent = "--";
    els.woToday.textContent = "--";
  }
}

async function loadRecentWorkOrders() {
  try {
    const response = await fetch("/api/work-orders?limit=6");
    if (!response.ok) throw new Error("load failed");
    const data = await response.json();
    els.recentTotal.textContent = `共 ${data.total || 0} 条`;

    if (!data.orders || !data.orders.length) {
      els.recentList.innerHTML = `<div class="empty-state small">还没有报修记录，描述现象就能领到处置单 <button class="empty-cta" type="button" id="recent-cta">去报一单</button></div>`;
      document.getElementById("recent-cta")?.addEventListener("click", () => {
        document.getElementById("diagnose-panel").scrollIntoView({ behavior: "smooth" });
        els.description.focus();
      });
      return;
    }

    els.recentList.innerHTML = "";
    data.orders.forEach((order) => {
      const item = document.createElement("a");
      item.className = "wo-item";
      item.href = `/result?wo_id=${encodeURIComponent(order.wo_id)}`;
      item.innerHTML = `
        <div class="wo-item-head">
          <span class="wo-id">${order.wo_id}</span>
          ${statusBadge(order.status).outerHTML}
        </div>
        <p class="wo-desc">${order.description || "--"}</p>
        <div class="wo-meta">
          <span>${order.machine_id || "未填机台"}</span>
          <span>${order.fault_code || "未识别"}</span>
          <span>${formatTimestamp(order.created_at)}</span>
        </div>
      `;
      els.recentList.appendChild(item);
    });
  } catch (error) {
    els.recentList.innerHTML = `<div class="empty-state small">最近报修读取失败</div>`;
  }
}

function setupVoiceInput() {
  if (!els.voiceToggle || !els.voiceHint) return;

  if (!SpeechRecognition) {
    els.voiceToggle.disabled = true;
    els.voiceToggle.textContent = "浏览器不支持语音输入";
    els.voiceHint.textContent = "请使用 Chrome 或 Edge 打开";
    return;
  }

  recognition = new SpeechRecognition();
  recognition.lang = "zh-CN";
  recognition.continuous = false;
  recognition.interimResults = true;

  recognition.onstart = () => {
    isListening = true;
    els.voiceToggle.textContent = "正在听写...";
    els.voiceHint.textContent = "请直接描述现场情况";
  };

  recognition.onresult = (event) => {
    let finalText = "";
    let interimText = "";
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const transcript = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalText += transcript;
      else interimText += transcript;
    }

    if (finalText) {
      els.description.value = `${els.description.value}${els.description.value ? " " : ""}${finalText.trim()}`;
    }
    els.voiceHint.textContent = interimText ? `识别中：${interimText.trim()}` : "识别完成，已写入描述";
  };

  recognition.onerror = (event) => {
    isListening = false;
    els.voiceToggle.textContent = "点击说话";
    els.voiceHint.textContent = `语音识别失败：${event.error}`;
  };

  recognition.onend = () => {
    isListening = false;
    els.voiceToggle.textContent = "点击说话";
    if (els.voiceHint.textContent === "请直接描述现场情况") {
      els.voiceHint.textContent = "建议直接说设备、报警值、是否停机。";
    }
  };

  els.voiceToggle.addEventListener("click", () => {
    if (isListening) {
      recognition.stop();
      return;
    }
    try {
      recognition.start();
    } catch (error) {
      els.voiceHint.textContent = "语音服务暂时无法启动，请重试";
    }
  });
}

els.fillDemo?.addEventListener("click", () => {
  els.description.value = "冲压机 A3 主轴电机温度报警，87°C，伴随焦糊味，设备已自动停机。";
  els.machineId.value = "冲压机 A3";
  els.operator.value = "小李";
  setStatus(els.diagnoseStatus, "示例已填入，可以直接提交", "subtle");
});

els.clearDraft?.addEventListener("click", () => {
  els.description.value = "";
  els.machineId.value = "";
  els.operator.value = "";
  setStatus(els.diagnoseStatus, "已清空输入内容", "subtle");
});

document.querySelectorAll(".sample-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    const sample = chip.dataset.sample || "";
    if (!sample) return;
    els.description.value = `${els.description.value}${els.description.value ? " " : ""}${sample}`;
    els.description.focus();
  });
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

  setStatus(els.diagnoseStatus, "正在生成处置单...", "loading");

  try {
    const response = await fetch("/diagnose", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await response.json();

    if (!response.ok) {
      setStatus(els.diagnoseStatus, data.message || "生成失败", "error");
      return;
    }

    const woId = data.wo_id;
    if (!data.success) {
      setStatus(els.diagnoseStatus, `已登记工单 ${woId || ""}，请补充信息后重新提交`, "subtle");
      loadRecentWorkOrders();
      loadStats();
      return;
    }

    setStatus(els.diagnoseStatus, `已生成工单 ${woId || ""}，正在打开处置单`, "subtle");
    window.location.href = `/result?wo_id=${encodeURIComponent(woId || "")}`;
  } catch (error) {
    setStatus(els.diagnoseStatus, "请求失败，请检查后端服务", "error");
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
    els.queryReport.dataset.code = info.fault_code;
    setStatus(els.queryStatus, `${code} 查询成功`, "subtle");
  } catch (error) {
    setStatus(els.queryStatus, "查询失败，请检查接口是否可用", "error");
  }
});

els.queryReport?.addEventListener("click", () => {
  const code = els.queryReport.dataset.code || "";
  const fault = els.queryDescription.textContent || "";
  els.description.value = `${fault}（故障代码 ${code}）`.trim();
  els.description.focus();
  setStatus(els.diagnoseStatus, "已填入故障描述，补充机台后提交", "subtle");
  document.getElementById("diagnose-panel").scrollIntoView({ behavior: "smooth" });
});

loadStats();
loadRecentWorkOrders();
setupVoiceInput();

// 新手引导：可关闭，关过就不再弹
(function setupGuide() {
  const guide = document.getElementById("guide-strip");
  const guideBtn = document.getElementById("guide-dismiss");
  if (!guide) return;
  if (localStorage.getItem("wo-guide-dismissed") === "1") {
    guide.remove();
    return;
  }
  guideBtn?.addEventListener("click", () => {
    localStorage.setItem("wo-guide-dismissed", "1");
    guide.remove();
  });
})();
