const state = {
  days: 30,
  machine_id: "",
  fault_code: ""
};

const els = {
  daysFilter: document.getElementById("days-filter"),
  machineFilter: document.getElementById("machine-filter"),
  faultFilter: document.getElementById("fault-filter"),
  filterForm: document.getElementById("dashboard-filter-form"),
  resetFilters: document.getElementById("reset-filters"),
  overviewTotalFaults: document.getElementById("overview-total-faults"),
  overviewTotalDowntime: document.getElementById("overview-total-downtime"),
  overviewFrequentFaults: document.getElementById("overview-frequent-faults"),
  overviewActiveMachines: document.getElementById("overview-active-machines"),
  countChart: document.getElementById("count-chart"),
  downtimeChart: document.getElementById("downtime-chart"),
  sevenDayChart: document.getElementById("seven-day-chart"),
  topFaults: document.getElementById("top-faults"),
  recordsBody: document.getElementById("records-body"),
  recordsTotal: document.getElementById("records-total")
};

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

function renderTrendBars(container, items, valueKey, labelSuffix = "") {
  container.innerHTML = "";
  if (!items || !items.length) {
    container.innerHTML = `<p class="chart-empty">暂无趋势数据</p>`;
    return;
  }

  const maxValue = Math.max(...items.map((item) => Number(item[valueKey] || 0)), 1);
  items.forEach((item) => {
    const row = document.createElement("div");
    row.className = "bar-row";
    row.innerHTML = `
      <div class="bar-meta">
        <span>${item.date}</span>
        <strong>${item[valueKey]}${labelSuffix}</strong>
      </div>
      <div class="bar-track">
        <div class="bar-fill" style="width:${(Number(item[valueKey] || 0) / maxValue) * 100}%"></div>
      </div>
    `;
    container.appendChild(row);
  });
}

function renderLineChart(container, dates, counts) {
  container.innerHTML = "";
  if (!dates || !dates.length) {
    container.innerHTML = `<p class="chart-empty">暂无 7 天趋势数据</p>`;
    return;
  }

  const max = Math.max(...counts, 1);
  dates.forEach((date, index) => {
    const node = document.createElement("div");
    node.className = "line-node";
    const height = 28 + (counts[index] / max) * 86;
    node.innerHTML = `
      <div class="line-value">${counts[index]}</div>
      <div class="line-stick" style="height:${height}px"></div>
      <span>${date.slice(5)}</span>
    `;
    container.appendChild(node);
  });
}

function renderTopFaults(items) {
  els.topFaults.innerHTML = "";
  if (!items || !items.length) {
    els.topFaults.innerHTML = `<p class="chart-empty">暂无排行数据</p>`;
    return;
  }

  items.forEach((item, index) => {
    const card = document.createElement("div");
    card.className = "ranking-item";
    card.innerHTML = `
      <div class="ranking-order">${index + 1}</div>
      <div class="ranking-main">
        <strong>${item.fault_code}</strong>
        <span>出现 ${item.count} 次 · 停机 ${item.downtime} 分钟</span>
      </div>
    `;
    els.topFaults.appendChild(card);
  });
}

function renderRecords(records, total) {
  els.recordsTotal.textContent = `共 ${total} 条`;
  els.recordsBody.innerHTML = "";
  if (!records || !records.length) {
    els.recordsBody.innerHTML = `<tr><td colspan="7">暂无记录</td></tr>`;
    return;
  }

  records.forEach((record) => {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${record.timestamp}</td>
      <td>${record.machine_id}</td>
      <td>${record.fault_code}</td>
      <td>${record.severity}</td>
      <td>${record.downtime_min} 分钟</td>
      <td>${record.operator || "--"}</td>
      <td>${record.status || "--"}</td>
    `;
    els.recordsBody.appendChild(row);
  });
}

function updateOverview(overview) {
  els.overviewTotalFaults.textContent = overview.total_faults ?? "--";
  els.overviewTotalDowntime.textContent = overview.total_downtime ?? "--";
  els.overviewFrequentFaults.textContent = overview.frequent_faults ?? "--";
  els.overviewActiveMachines.textContent = overview.active_machines ?? "--";
}

async function loadTrends() {
  const params = new URLSearchParams({
    days: String(state.days)
  });
  if (state.machine_id) params.set("machine_id", state.machine_id);

  const response = await fetch(`/analytics/trends?${params.toString()}`);
  const data = await response.json();

  fillSelect(els.machineFilter, data.machine_options || [], "全部机台");
  fillSelect(els.faultFilter, data.fault_options || [], "全部故障");
  els.machineFilter.value = state.machine_id;
  els.faultFilter.value = state.fault_code;

  updateOverview(data.overview || {});
  renderTrendBars(els.countChart, data.daily_counts, "count");
  renderTrendBars(els.downtimeChart, data.daily_downtime, "downtime", " 分钟");
  renderLineChart(els.sevenDayChart, data.last_7_days?.dates || [], data.last_7_days?.counts || []);
  renderTopFaults(data.top_faults || []);
}

async function loadRecords() {
  const params = new URLSearchParams({
    days: String(state.days),
    limit: "20"
  });
  if (state.machine_id) params.set("machine_id", state.machine_id);
  if (state.fault_code) params.set("fault_code", state.fault_code);

  const response = await fetch(`/analytics/records?${params.toString()}`);
  const data = await response.json();

  if (!state.machine_id) {
    fillSelect(els.machineFilter, data.machine_options || [], "全部机台");
  }
  if (!state.fault_code) {
    fillSelect(els.faultFilter, data.fault_options || [], "全部故障");
  }
  els.machineFilter.value = state.machine_id;
  els.faultFilter.value = state.fault_code;
  renderRecords(data.records || [], data.total || 0);
}

async function refreshDashboard() {
  try {
    await Promise.all([loadTrends(), loadRecords()]);
  } catch (error) {
    els.countChart.innerHTML = `<p class="chart-empty">趋势数据读取失败</p>`;
    els.downtimeChart.innerHTML = `<p class="chart-empty">趋势数据读取失败</p>`;
    els.sevenDayChart.innerHTML = `<p class="chart-empty">趋势数据读取失败</p>`;
    els.topFaults.innerHTML = `<p class="chart-empty">趋势数据读取失败</p>`;
    els.recordsBody.innerHTML = `<tr><td colspan="7">记录读取失败</td></tr>`;
  }
}

els.filterForm.addEventListener("submit", (event) => {
  event.preventDefault();
  state.days = Number(els.daysFilter.value || 30);
  state.machine_id = els.machineFilter.value;
  state.fault_code = els.faultFilter.value;
  refreshDashboard();
});

els.resetFilters.addEventListener("click", () => {
  state.days = 30;
  state.machine_id = "";
  state.fault_code = "";
  els.daysFilter.value = "30";
  els.machineFilter.value = "";
  els.faultFilter.value = "";
  refreshDashboard();
});

refreshDashboard();
