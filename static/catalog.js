const state = {
  q: "",
  sev: ""
};

const els = {
  searchForm: document.getElementById("catalog-search-form"),
  qInput: document.getElementById("catalog-q"),
  grid: document.getElementById("catalog-grid"),
  sevFilters: document.getElementById("sev-filters"),
  badgeTotal: document.getElementById("badge-total"),
  badgeHigh: document.getElementById("badge-high"),
  badgeMid: document.getElementById("badge-mid"),
  badgeLow: document.getElementById("badge-low")
};

function severityClass(severity) {
  const sev = String(severity || "").trim();
  if (sev === "高") return "sev-high";
  if (sev === "中") return "sev-mid";
  if (sev === "低") return "sev-low";
  return "sev-none";
}

function renderCard(item) {
  const card = document.createElement("article");
  card.className = "catalog-card";
  card.innerHTML = `
    <div class="catalog-card-head">
      <div>
        <span class="catalog-code">${item.fault_code}</span>
        <span class="catalog-system">${item.system || "--"}</span>
      </div>
      <span class="sev-badge ${severityClass(item.severity)}">${item.severity || "--"}</span>
    </div>
    <p class="catalog-desc">${item.description || "--"}</p>
    <dl class="catalog-details">
      <div><dt>可能原因</dt><dd>${item.cause || "--"}</dd></div>
      <div><dt>处理建议</dt><dd>${item.suggestion || "--"}</dd></div>
      <div><dt>相关部件</dt><dd>${item.related_parts || "--"}</dd></div>
      <div><dt>安全注意</dt><dd>${item.safety_notes || "--"}</dd></div>
      <div><dt>所需工具</dt><dd>${item.tools_needed || "--"}</dd></div>
    </dl>
    <div class="catalog-actions">
      <a class="button primary small" href="/">去报障</a>
      <button class="button ghost small" type="button" data-code="${item.fault_code}">复制代码</button>
    </div>
  `;
  return card;
}

function renderGrid(items, total, severityCount) {
  els.badgeTotal.textContent = total;
  els.badgeHigh.textContent = severityCount["高"] ?? 0;
  els.badgeMid.textContent = severityCount["中"] ?? 0;
  els.badgeLow.textContent = severityCount["低"] ?? 0;

  els.grid.innerHTML = "";
  if (!items || !items.length) {
    els.grid.innerHTML = `<div class="empty-state">没有匹配的故障卡</div>`;
    return;
  }
  items.forEach((item) => els.grid.appendChild(renderCard(item)));
}

async function loadCatalog() {
  let url = "/api/catalog";
  if (state.q) url += `?q=${encodeURIComponent(state.q)}`;

  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error("load failed");
    const data = await response.json();

    let items = data.items || [];
    if (state.sev) {
      items = items.filter((item) => String(item.severity || "").trim() === state.sev);
    }
    const severityCount = { "高": 0, "中": 0, "低": 0 };
    items.forEach((item) => {
      const sev = String(item.severity || "").trim();
      if (sev in severityCount) severityCount[sev] += 1;
    });

    renderGrid(items, items.length, severityCount);
  } catch (error) {
    els.grid.innerHTML = `<div class="empty-state">故障字典读取失败</div>`;
  }
}

els.searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  state.q = els.qInput.value.trim();
  loadCatalog();
});

els.sevFilters.addEventListener("click", (event) => {
  const chip = event.target.closest(".sev-chip");
  if (!chip) return;
  state.sev = chip.dataset.sev || "";
  document.querySelectorAll(".sev-chip").forEach((c) => c.classList.remove("active"));
  chip.classList.add("active");
  loadCatalog();
});

els.grid.addEventListener("click", (event) => {
  const button = event.target.closest("[data-code]");
  if (!button) return;
  const code = button.dataset.code || "";
  navigator.clipboard?.writeText(code).then(() => {
    button.textContent = "已复制";
    setTimeout(() => { button.textContent = "复制代码"; }, 1500);
  });
});

loadCatalog();
