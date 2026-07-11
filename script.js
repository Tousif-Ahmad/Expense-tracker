/* ===========================================================
   Ledger — Expense Tracker
   Vanilla JS: add income/expense entries, persist to
   localStorage, compute summary + category breakdown,
   and draw a live SVG sparkline of running balance.
   =========================================================== */

const STORAGE_KEY = "ledger.transactions.v1";

const CATEGORIES = {
  expense: ["Food", "Transport", "Bills", "Shopping", "Health", "Education", "Other"],
  income: ["Salary", "Freelance", "Allowance", "Gift", "Investment", "Other"],
};

const entryForm = document.getElementById("entry-form");
const descInput = document.getElementById("desc-input");
const amountInput = document.getElementById("amount-input");
const categorySelect = document.getElementById("category-select");
const typeButtons = document.querySelectorAll(".type-btn");

const summaryBalance = document.getElementById("summary-balance");
const summaryIncome = document.getElementById("summary-income");
const summaryExpense = document.getElementById("summary-expense");
const sparkline = document.getElementById("sparkline");

const breakdownList = document.getElementById("breakdown-list");
const breakdownEmpty = document.getElementById("breakdown-empty");

const historyFilters = document.getElementById("history-filters");
const ledgerBody = document.getElementById("ledger-body");
const ledgerEmpty = document.getElementById("ledger-empty");

let transactions = loadTransactions();
let currentType = "expense";
let currentHistoryFilter = "all";

/* ---------- Persistence ---------- */

function loadTransactions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error("Could not read saved transactions:", err);
    return [];
  }
}

function saveTransactions() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
  } catch (err) {
    console.error("Could not save transactions:", err);
  }
}

/* ---------- Formatting ---------- */

function formatMoney(value) {
  const rounded = Math.round(value * 100) / 100;
  return `Rs ${rounded.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/* ---------- Category select population ---------- */

function populateCategories() {
  categorySelect.innerHTML = "";
  CATEGORIES[currentType].forEach(cat => {
    const opt = document.createElement("option");
    opt.value = cat;
    opt.textContent = cat;
    categorySelect.appendChild(opt);
  });
}

/* ---------- Type toggle ---------- */

typeButtons.forEach(btn => {
  btn.addEventListener("click", () => {
    typeButtons.forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    currentType = btn.dataset.type;
    populateCategories();
  });
});

/* ---------- Add transaction ---------- */

entryForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const desc = descInput.value.trim();
  const amount = parseFloat(amountInput.value);
  if (!desc || !amount || amount <= 0) return;

  const tx = {
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
    desc,
    amount,
    type: currentType,
    category: categorySelect.value,
    date: new Date().toISOString(),
  };

  transactions.push(tx);
  saveTransactions();
  renderAll();

  descInput.value = "";
  amountInput.value = "";
  descInput.focus();
});

/* ---------- Delete transaction ---------- */

function deleteTransaction(id) {
  transactions = transactions.filter(t => t.id !== id);
  saveTransactions();
  renderAll();
}

/* ---------- History filter ---------- */

historyFilters.addEventListener("click", (e) => {
  const btn = e.target.closest(".hfilter-btn");
  if (!btn) return;
  historyFilters.querySelectorAll(".hfilter-btn").forEach(b => b.classList.remove("active"));
  btn.classList.add("active");
  currentHistoryFilter = btn.dataset.filter;
  renderLedger();
});

/* ---------- Summary + sparkline ---------- */

function renderSummary() {
  const income = transactions.filter(t => t.type === "income").reduce((s, t) => s + t.amount, 0);
  const expense = transactions.filter(t => t.type === "expense").reduce((s, t) => s + t.amount, 0);
  const balance = income - expense;

  summaryBalance.textContent = formatMoney(balance);
  summaryIncome.textContent = formatMoney(income);
  summaryExpense.textContent = formatMoney(expense);

  drawSparkline();
}

function drawSparkline() {
  sparkline.innerHTML = "";
  if (transactions.length === 0) return;

  const sorted = [...transactions].sort((a, b) => new Date(a.date) - new Date(b.date));
  let running = 0;
  const points = sorted.map(t => {
    running += t.type === "income" ? t.amount : -t.amount;
    return running;
  });
  points.unshift(0);

  const width = 240;
  const height = 48;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;

  const coords = points.map((val, i) => {
    const x = (i / (points.length - 1)) * width;
    const y = height - ((val - min) / range) * (height - 6) - 3;
    return [x, y];
  });

  const pathD = coords
    .map((c, i) => `${i === 0 ? "M" : "L"} ${c[0].toFixed(1)} ${c[1].toFixed(1)}`)
    .join(" ");

  const lastVal = points[points.length - 1];
  const strokeColor = lastVal >= 0 ? "#4c9a73" : "#c1553b";

  const areaD = `${pathD} L ${width} ${height} L 0 ${height} Z`;

  const ns = "http://www.w3.org/2000/svg";

  const area = document.createElementNS(ns, "path");
  area.setAttribute("d", areaD);
  area.setAttribute("fill", strokeColor);
  area.setAttribute("opacity", "0.12");
  sparkline.appendChild(area);

  const line = document.createElementNS(ns, "path");
  line.setAttribute("d", pathD);
  line.setAttribute("fill", "none");
  line.setAttribute("stroke", strokeColor);
  line.setAttribute("stroke-width", "2");
  line.setAttribute("stroke-linecap", "round");
  line.setAttribute("stroke-linejoin", "round");
  sparkline.appendChild(line);

  const lastPoint = coords[coords.length - 1];
  const dot = document.createElementNS(ns, "circle");
  dot.setAttribute("cx", lastPoint[0]);
  dot.setAttribute("cy", lastPoint[1]);
  dot.setAttribute("r", "3");
  dot.setAttribute("fill", strokeColor);
  sparkline.appendChild(dot);
}

/* ---------- Breakdown by category ---------- */

function renderBreakdown() {
  const expenses = transactions.filter(t => t.type === "expense");

  if (expenses.length === 0) {
    breakdownEmpty.style.display = "block";
    breakdownList.querySelectorAll(".breakdown-item").forEach(el => el.remove());
    return;
  }
  breakdownEmpty.style.display = "none";

  const totals = {};
  let grandTotal = 0;
  expenses.forEach(t => {
    totals[t.category] = (totals[t.category] || 0) + t.amount;
    grandTotal += t.amount;
  });

  const sortedCats = Object.entries(totals).sort((a, b) => b[1] - a[1]);

  breakdownList.querySelectorAll(".breakdown-item").forEach(el => el.remove());

  sortedCats.forEach(([cat, amount]) => {
    const pct = grandTotal === 0 ? 0 : Math.round((amount / grandTotal) * 100);
    const item = document.createElement("div");
    item.className = "breakdown-item";
    item.innerHTML = `
      <div class="breakdown-top">
        <span class="breakdown-name">${cat}</span>
        <span class="breakdown-amount">${formatMoney(amount)} · ${pct}%</span>
      </div>
      <div class="breakdown-bar-track">
        <div class="breakdown-bar-fill" style="width:${pct}%"></div>
      </div>
    `;
    breakdownList.appendChild(item);
  });
}

/* ---------- Ledger table ---------- */

function renderLedger() {
  ledgerBody.innerHTML = "";

  let visible = [...transactions].sort((a, b) => new Date(b.date) - new Date(a.date));
  if (currentHistoryFilter !== "all") {
    visible = visible.filter(t => t.type === currentHistoryFilter);
  }

  if (transactions.length === 0) {
    ledgerEmpty.textContent = "No transactions yet — add your first entry above.";
    ledgerEmpty.style.display = "block";
    return;
  }
  if (visible.length === 0) {
    ledgerEmpty.textContent = `No ${currentHistoryFilter} entries to show.`;
    ledgerEmpty.style.display = "block";
    return;
  }
  ledgerEmpty.style.display = "none";

  visible.forEach(t => {
    const row = document.createElement("div");
    row.className = "ledger-row";
    const sign = t.type === "income" ? "+" : "−";
    row.innerHTML = `
      <span class="ledger-desc"></span>
      <span class="ledger-category">${t.category}</span>
      <span class="ledger-date">${formatDate(t.date)}</span>
      <span class="ledger-amount ${t.type}">${sign} ${formatMoney(t.amount)}</span>
      <button class="btn-delete-row" aria-label="Delete transaction">✕</button>
    `;
    row.querySelector(".ledger-desc").textContent = t.desc;
    row.querySelector(".btn-delete-row").addEventListener("click", () => deleteTransaction(t.id));
    ledgerBody.appendChild(row);
  });
}

/* ---------- Render all ---------- */

function renderAll() {
  renderSummary();
  renderBreakdown();
  renderLedger();
}

/* ---------- Init ---------- */

populateCategories();
renderAll();
