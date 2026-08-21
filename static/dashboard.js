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
  recordsBody: document.getElementById("records-body"),
  recordsTotal: document.getElementById("records-total")
};

const chartRefs = {
  count: echarts.init(document.getElementById("count-chart")),
  downtime: echarts.init(document.getElementById("downtime-chart")),
  sevenDay: echarts.init(document.getElementById("seven-day-chart")),
  ranking: echarts.init(document.getElementById("top-faults"))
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

function chartBaseOption() {
  return {
    backgroundColor: "transparent",
    textStyle: {
      color: "#eef2f6",
      fontFamily: "Space Grotesk, Noto Sans SC, sans-serif"
    },
    grid: {
      left: 48,
      right: 18,
      top: 36,
      bottom: 36
    },
    tooltip: {
      trigger: "axis",
      backgroundColor: "rgba(13, 17, 21, 0.96)",
      borderColor: "rgba(190, 205, 220, 0.3)",
      textStyle: { color: "#eef2f6" }
    },
    xAxis: {
      type: "category",
      axisLine: { lineStyle: { color: "rgba(190, 205, 220, 0.35)" } },
      axisLabel: { color: "#a9b8c6" }
    },
    yAxis: {
      type: "value",
      splitLine: { lineStyle: { color: "rgba(190, 205, 220, 0.14)" } },
      axisLabel: { color: "#a9b8c6" }
    }
  };
}

function renderCountChart(items) {
  const option = chartBaseOption();
  chartRefs.count.setOption({
    ...option,
    xAxis: { ...option.xAxis, data: items.map((item) => item.date.slice(5)) },
    series: [{
      name: "故障次数",
      type: "bar",
      barWidth: 24,
      data: items.map((item) => item.count),
      itemStyle: {
        borderRadius: [8, 8, 0, 0],
        color: "#f6b73c"
      }
    }]
  });
}

function renderDowntimeChart(items) {
  const option = chartBaseOption();
  chartRefs.downtime.setOption({
    ...option,
    xAxis: { ...option.xAxis, data: items.map((item) => item.date.slice(5)) },
    series: [{
      name: "停机时长",
      type: "bar",
      barWidth: 24,
      data: items.map((item) => item.downtime),
      itemStyle: {
        borderRadius: [8, 8, 0, 0],
        color: "#6aa6ff"
      }
    }]
  });
}

function renderSevenDayChart(dates, counts) {
  const option = chartBaseOption();
  chartRefs.sevenDay.setOption({
    ...option,
    xAxis: { ...option.xAxis, data: dates.map((date) => date.slice(5)) },
    series: [{
      name: "7天频发",
      type: "line",
      smooth: true,
      data: counts,
      symbolSize: 8,
      lineStyle: { color: "#35d99a", width: 3 },
      itemStyle: { color: "#35d99a" },
      areaStyle: { color: "rgba(53, 217, 154, 0.18)" }
    }]
  });
}

function renderRankingChart(items) {
  chartRefs.ranking.setOption({
    backgroundColor: "transparent",
    textStyle: {
      color: "#eef2f6",
      fontFamily: "Space Grotesk, Noto Sans SC, sans-serif"
    },
    grid: {
      left: 88,
      right: 30,
      top: 24,
      bottom: 24
    },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      backgroundColor: "rgba(13, 17, 21, 0.96)",
      borderColor: "rgba(190, 205, 220, 0.3)",
      textStyle: { color: "#eef2f6" }
    },
    xAxis: {
      type: "value",
      splitLine: { lineStyle: { color: "rgba(190, 205, 220, 0.14)" } },
      axisLabel: { color: "#a9b8c6" }
    },
    yAxis: {
      type: "category",
      data: items.map((item) => item.fault_code).reverse(),
      axisLine: { lineStyle: { color: "rgba(190, 205, 220, 0.35)" } },
      axisLabel: { color: "#a9b8c6" }
    },
    series: [{
      name: "出现次数",
      type: "bar",
      data: items.map((item) => item.count).reverse(),
      barWidth: 18,
      itemStyle: {
        borderRadius: [0, 8, 8, 0],
        color: "#f0a12c"
      },
      label: {
        show: true,
        position: "right",
        color: "#eef2f6"
      }
    }]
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
}

async function loadTrends() {
  const params = new URLSearchParams({ days: String(state.days) });
  if (state.machine_id) params.set("machine_id", state.machine_id);

  const response = await fetch(`/analytics/trends?${params.toString()}`);
  const data = await response.json();

  fillSelect(els.machineFilter, data.machine_options || [], "全部机台");
  fillSelect(els.faultFilter, data.fault_options || [], "全部故障");
  els.machineFilter.value = state.machine_id;
  els.faultFilter.value = state.fault_code;

  updateOverview(data.overview || {});
  renderCountChart(data.daily_counts || []);
  renderDowntimeChart(data.daily_downtime || []);
  renderSevenDayChart(data.last_7_days?.dates || [], data.last_7_days?.counts || []);
  renderRankingChart(data.top_faults || []);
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

  if (!state.machine_id) fillSelect(els.machineFilter, data.machine_options || [], "全部机台");
  if (!state.fault_code) fillSelect(els.faultFilter, data.fault_options || [], "全部故障");
  els.machineFilter.value = state.machine_id;
  els.faultFilter.value = state.fault_code;
  renderRecords(data.records || [], data.total || 0);
}

async function refreshDashboard() {
  try {
    await Promise.all([loadTrends(), loadRecords()]);
  } catch (error) {
    els.recordsBody.innerHTML = `<tr><td colspan="7">趋势数据读取失败</td></tr>`;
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

window.addEventListener("resize", () => {
  Object.values(chartRefs).forEach((chart) => chart.resize());
});

refreshDashboard();
