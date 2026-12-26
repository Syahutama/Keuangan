const $ = id => document.getElementById(id);

const money = n => new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0
}).format(n);

const getToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const today = getToday();
const currentMonth = today.slice(0, 7);

const defaultSources = [
  { name: 'Gojek', active: true },
  { name: 'Maxim', active: true },
  { name: 'InDrive', active: true },
  { name: 'Offline', active: true }
];

const defaultCategories = [
  { name: 'BBM', active: true },
  { name: 'Makan dan Minum', active: true },
  { name: 'Parkir', active: true },
  { name: 'Tol', active: true },
  { name: 'Servis Mobil', active: true },
  { name: 'Ganti Oli', active: true },
  { name: 'Cuci Mobil', active: true },
  { name: 'Ban dan Suku Cadang', active: true },
  { name: 'Lainnya', active: true }
];

function readStorage(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

let transactions = readStorage('gathaTransactions', []);
let budgets = readStorage('gathaBudgets', []);
let sources = readStorage('gathaSources', defaultSources);
let categories = readStorage('gathaCategories', defaultCategories);
let profile = localStorage.getItem('gathaProfile') || 'Gatha';

let charts = {};
let editingOptionType = 'income';
let editingOptionIndex = -1;

if (!Array.isArray(transactions)) transactions = [];
if (!Array.isArray(budgets)) budgets = [];
if (!Array.isArray(sources)) sources = defaultSources;
if (!Array.isArray(categories)) categories = defaultCategories;

sources = sources.map(x =>
  typeof x === 'string' ? { name: x, active: true } : x
);

categories = categories.map(x =>
  typeof x === 'string' ? { name: x, active: true } : x
);

transactions = transactions.map(x => ({
  ...x,
  amount: Number(x.amount) || 0,
  category: x.category || 'Lainnya',
  date: x.date || today,
  note: x.note || ''
}));

$('username').value = profile;
$('txDate').value = today;
$('reportDate').value = today;
$('reportMonth').value = currentMonth;
// Diperbaiki: default #reportPeriod adalah "monthly", jadi sembunyikan #reportDate
$('reportDate').style.display = 'none';
$('reportMonth').style.display = '';

function save() {
  localStorage.setItem('gathaTransactions', JSON.stringify(transactions));
  localStorage.setItem('gathaBudgets', JSON.stringify(budgets));
  localStorage.setItem('gathaSources', JSON.stringify(sources));
  localStorage.setItem('gathaCategories', JSON.stringify(categories));
}

function toast(message) {
  $('toast').textContent = message;
  $('toast').classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    $('toast').classList.remove('show');
  }, 2300);
}

// Diperbaiki: entity HTML valid & kutip tunggal di-escape
function escapeHTML(str) {
  return String(str).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]);
}

function formatDate(date) {
  if (!date) return '-';
  const parts = date.split('-').map(Number);
  if (parts.length !== 3) return date;

  return new Date(parts[0], parts[1] - 1, parts[2])
    .toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
}

function getTotals(list = transactions) {
  const income = list
    .filter(x => x.type === 'income')
    .reduce((s, x) => s + x.amount, 0);

  const expense = list
    .filter(x => x.type === 'expense')
    .reduce((s, x) => s + x.amount, 0);

  return { income, expense, net: income - expense };
}

function sumByCategory(list, type) {
  const result = {};

  list.filter(x => x.type === type).forEach(x => {
    result[x.category] = (result[x.category] || 0) + x.amount;
  });

  return result;
}

function activeOptions(type) {
  return (type === 'income' ? sources : categories)
    .filter(x => x.active);
}

function fillCategoryOptions(selected) {
  const type = $('txType').value;
  const options = activeOptions(type);

  $('txCategoryLabel').textContent =
    type === 'income' ? 'Sumber pemasukan' : 'Kategori pengeluaran';

  $('txCategory').innerHTML = options.length
    ? options.map(x =>
        `<option value="${escapeHTML(x.name)}">${escapeHTML(x.name)}</option>`
      ).join('')
    : '<option value="">Belum ada pilihan aktif</option>';

  if (selected && options.some(x => x.name === selected)) {
    $('txCategory').value = selected;
  }

  $('txCategory').disabled = !options.length;
}

function navigate(page) {
  document.querySelectorAll('.section').forEach(section => {
    section.classList.remove('active');
  });

  const target = $(page);
  if (!target) return;

  target.classList.add('active');

  document.querySelectorAll('[data-page]').forEach(button => {
    button.classList.toggle('active', button.dataset.page === page);
  });

  const titles = {
    dashboard: ['Dashboard', 'Ringkasan keuangan perjalananmu.'],
    transactions: ['Transaksi', 'Kelola pemasukan dan pengeluaran.'],
    analytics: ['Analitik', 'Pahami pola keuanganmu.'],
    budget: ['Anggaran', 'Atur batas biaya operasional mobil.'],
    reports: ['Laporan', 'Rekap keuangan berdasarkan periode.'],
    settings: ['Pengaturan', 'Kelola sumber pemasukan dan kategori.'],
    profile: ['Profil', 'Pengaturan identitas pengguna.']
  };

  if (titles[page]) {
    $('pageTitle').textContent = titles[page][0];
    $('pageSubtitle').textContent = titles[page][1];
  }

  render();
}

document.querySelectorAll('[data-page]').forEach(button => {
  button.addEventListener('click', () => navigate(button.dataset.page));
});

function chart(id, config) {
  const canvas = $(id);
  if (!canvas || typeof Chart === 'undefined') return;

  if (charts[id]) {
    charts[id].destroy();
    delete charts[id];
  }

  const dark = document.documentElement.dataset.theme !== 'light';
  const textColor = dark ? '#CBD5E1' : '#475569';

  charts[id] = new Chart(canvas, {
    ...config,
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          labels: {
            color: textColor,
            font: { family: 'Inter', size: 11 }
          }
        }
      },
      scales: config.type === 'bar' || config.type === 'line'
        ? {
            x: {
              ticks: { color: textColor },
              grid: { display: false }
            },
            y: {
              ticks: { color: textColor },
              grid: {
                color: dark ? '#334155' : '#E2E8F0'
              }
            }
          }
        : undefined,
      ...config.options
    }
  });
}

function renderDashboard() {
  const all = getTotals();
  const daily = transactions.filter(x => x.date === today);
  const dayTotals = getTotals(daily);

  $('todayIncome').textContent = money(dayTotals.income);
  $('income').textContent = money(all.income);
  $('expense').textContent = money(all.expense);
  $('balance').textContent = money(all.net);

  $('dailyIncome').textContent = money(dayTotals.income);
  $('dailyExpense').textContent = money(dayTotals.expense);
  $('dailyNet').textContent = money(dayTotals.net);
  $('todayLabel').textContent = formatDate(today);

  const months = [];
  const incomes = [];
  const expenses = [];

  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - i);

    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

    months.push(d.toLocaleDateString('id-ID', { month: 'short' }));

    const monthData = transactions.filter(x => x.date.startsWith(key));
    const totals = getTotals(monthData);

    incomes.push(totals.income);
    expenses.push(totals.expense);
  }

  chart('mainChart', {
    type: 'line',
    data: {
      labels: months,
      datasets: [
        {
          label: 'Pemasukan',
          data: incomes,
          borderColor: '#59C38E',
          backgroundColor: 'rgba(89,195,142,.08)',
          fill: true,
          tension: 0.35
        },
        {
          label: 'Pengeluaran',
          data: expenses,
          borderColor: '#E07272',
          backgroundColor: 'rgba(224,114,114,.05)',
          fill: true,
          tension: 0.35
        }
      ]
    }
  });

  const sourceData = sumByCategory(transactions, 'income');
  const sourceEntries = Object.entries(sourceData).sort((a, b) => b[1] - a[1]);

  $('sourceSummary').innerHTML = sourceEntries.length
    ? sourceEntries.map(([name, value]) => `
        <div class="category-row">
          <div class="category-name"><span class="dot"></span>${escapeHTML(name)}</div>
          <strong>${money(value)}</strong>
        </div>
      `).join('')
    : '<div class="empty">Belum ada pemasukan.</div>';

  const expenseData = sumByCategory(transactions, 'expense');
  const expenseEntries = Object.entries(expenseData)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  $('categorySummary').innerHTML = expenseEntries.length
    ? expenseEntries.map(([name, value]) => `
        <div class="category-row">
          <div class="category-name"><span class="dot"></span>${escapeHTML(name)}</div>
          <strong>${money(value)}</strong>
        </div>
      `).join('')
    : '<div class="empty">Belum ada pengeluaran.</div>';

  const recent = [...transactions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);

  $('recentTable').innerHTML = recent.map(x => `
    <tr>
      <td>${escapeHTML(x.name)}</td>
      <td>${escapeHTML(x.category)}</td>
      <td>${formatDate(x.date)}</td>
      <td class="${x.type === 'income' ? 'amount-in' : 'amount-out'}">
        ${x.type === 'income' ? '+' : '−'}${money(x.amount)}
      </td>
    </tr>
  `).join('');

  $('recentEmpty').style.display = recent.length ? 'none' : 'block';
}

function renderTransactions() {
  const q = $('search').value.toLowerCase().trim();
  const type = $('filterType').value;
  const date = $('filterDate').value;

  const data = [...transactions]
    .filter(x =>
      (type === 'all' || x.type === type) &&
      (!date || x.date === date) &&
      (
        String(x.name || '').toLowerCase().includes(q) ||
        String(x.category || '').toLowerCase().includes(q) ||
        String(x.note || '').toLowerCase().includes(q)
      )
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  $('transactionList').innerHTML = data.length
    ? data.map(x => `
        <div class="transaction">
          <div class="transaction-info">
            <strong>${escapeHTML(x.name)}</strong>
            <small>${escapeHTML(x.category)} · ${formatDate(x.date)}</small>
            ${x.note ? `<small>${escapeHTML(x.note)}</small>` : ''}
          </div>
          <div class="transaction-right">
            <strong class="${x.type === 'income' ? 'amount-in' : 'amount-out'}">
              ${x.type === 'income' ? '+' : '−'}${money(x.amount)}
            </strong>
            <button class="delete-btn" onclick="removeTransaction('${escapeHTML(x.id)}')">Hapus</button>
          </div>
        </div>
      `).join('')
    : '<div class="empty">Tidak ada transaksi ditemukan.</div>';
}

function renderAnalytics() {
  const expenses = transactions.filter(x => x.type === 'expense');
  const sourcesData = sumByCategory(transactions, 'income');

  $('countStat').textContent = transactions.length;

  $('averageStat').textContent = money(
    expenses.length
      ? expenses.reduce((s, x) => s + x.amount, 0) / expenses.length
      : 0
  );

  const cats = sumByCategory(transactions, 'expense');

  chart('analyticsChart', {
    type: 'bar',
    data: {
      labels: Object.keys(cats),
      datasets: [{
        label: 'Pengeluaran',
        data: Object.values(cats),
        backgroundColor: '#F97316',
        borderRadius: 6
      }]
    },
    options: { indexAxis: 'y' }
  });

  chart('sourceChart', {
    type: 'bar',
    data: {
      labels: Object.keys(sourcesData),
      datasets: [{
        label: 'Pemasukan',
        data: Object.values(sourcesData),
        backgroundColor: '#59C38E',
        borderRadius: 6
      }]
    },
    options: { indexAxis: 'y' }
  });
}

function renderBudget() {
  const expenses = transactions.filter(x => x.type === 'expense');

  $('budgetList').innerHTML = budgets.length
    ? budgets.map((b, i) => {
        const used = expenses
          .filter(x => x.category === b.name && x.date.slice(0, 7) === currentMonth)
          .reduce((s, x) => s + x.amount, 0);

        const percent = b.amount > 0 ? Math.min(100, used / b.amount * 100) : 0;

        return `
          <div class="budget-item">
            <div class="budget-top">
              <strong>${escapeHTML(b.name)}</strong>
              <strong>${money(used)} / ${money(b.amount)}</strong>
            </div>
            <div class="progress"><div style="width:${percent}%"></div></div>
            <div class="budget-foot">
              ${Math.round(percent)}% digunakan · Sisa ${money(Math.max(0, b.amount - used))}
              <button class="delete-btn" style="float:right" onclick="removeBudget(${i})">Hapus</button>
            </div>
          </div>
        `;
      }).join('')
    : '<div class="empty">Belum ada anggaran.</div>';
}

function getReportTransactions() {
  const period = $('reportPeriod').value;

  if (period === 'daily') {
    const date = $('reportDate').value || today;
    return transactions.filter(x => x.date === date);
  }

  if (period === 'monthly') {
    const month = $('reportMonth').value || currentMonth;
    return transactions.filter(x => x.date.startsWith(month));
  }

  return transactions;
}

function renderReportBreakdown(elementId, data) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);

  $(elementId).innerHTML = entries.length
    ? entries.map(([name, value]) => `
        <div class="category-row">
          <div class="category-name"><span class="dot"></span>${escapeHTML(name)}</div>
          <strong>${money(value)}</strong>
        </div>
      `).join('')
    : '<div class="empty">Belum ada data.</div>';
}

function renderReports() {
  const list = getReportTransactions();
  const t = getTotals(list);

  $('reportIncome').textContent = money(t.income);
  $('reportExpense').textContent = money(t.expense);
  $('reportNet').textContent = money(t.net);
  $('reportCount').textContent = list.length;

  renderReportBreakdown('reportSources', sumByCategory(list, 'income'));
  renderReportBreakdown('reportCategories', sumByCategory(list, 'expense'));

  chart('reportChart', {
    type: 'doughnut',
    data: {
      labels: ['Pemasukan', 'Pengeluaran'],
      datasets: [{
        data: [t.income, t.expense],
        backgroundColor: ['#59C38E', '#E07272'],
        borderWidth: 0
      }]
    },
    options: { cutout: '70%' }
  });
}

function renderSettings() {
  renderOptionList('incomeOptions', sources, 'income');
  renderOptionList('expenseOptions', categories, 'expense');
}

function renderOptionList(elementId, list, type) {
  $(elementId).innerHTML = list.length
    ? list.map((item, index) => `
        <div class="setting-item ${item.active ? '' : 'disabled'}">
          <div class="setting-item-info">
            <strong>${escapeHTML(item.name)}</strong>
            <small>${item.active ? 'Aktif' : 'Nonaktif'}</small>
          </div>
          <div class="setting-item-actions">
            <span class="status-label">${item.active ? 'Aktif' : 'Nonaktif'}</span>
            <button class="setting-action" onclick="toggleOption('${type}', ${index})">
              ${item.active ? 'Nonaktifkan' : 'Aktifkan'}
            </button>
            <button class="setting-action" onclick="openOptionModal('${type}', ${index})">Edit</button>
            <button class="setting-action danger" onclick="removeOption('${type}', ${index})">Hapus</button>
          </div>
        </div>
      `).join('')
    : '<div class="empty">Belum ada data.</div>';
}

function render() {
  renderDashboard();
  renderTransactions();
  renderAnalytics();
  renderBudget();
  renderReports();
  renderSettings();
  fillCategoryOptions();
  fillBudgetOptions();
}

function openModal() {
  $('transactionForm').reset();
  $('txDate').value = today;
  $('txType').value = 'income';
  $('transactionModalTitle').textContent = 'Tambah Transaksi';
  fillCategoryOptions();
  $('transactionModal').classList.add('show');
}

function closeModal() {
  $('transactionModal').classList.remove('show');
}

function openBudgetModal() {
  $('budgetForm').reset();
  fillBudgetOptions();
  $('budgetModal').classList.add('show');
}

function closeBudgetModal() {
  $('budgetModal').classList.remove('show');
}

function fillBudgetOptions() {
  const active = activeOptions('expense');

  $('budgetName').innerHTML = active.length
    ? active.map(x =>
        `<option value="${escapeHTML(x.name)}">${escapeHTML(x.name)}</option>`
      ).join('')
    : '<option value="">Belum ada kategori aktif</option>';

  $('budgetName').disabled = !active.length;
}

function openOptionModal(type, index = -1) {
  editingOptionType = type;
  editingOptionIndex = index;

  const list = type === 'income' ? sources : categories;
  const isEdit = index >= 0;

  $('optionModalTitle').textContent =
    `${isEdit ? 'Edit' : 'Tambah'} ${type === 'income' ? 'Sumber Pemasukan' : 'Kategori Pengeluaran'}`;

  $('optionNameLabel').textContent =
    type === 'income' ? 'Nama sumber pemasukan' : 'Nama kategori pengeluaran';

  $('optionName').value = isEdit ? list[index].name : '';

  $('optionModal').classList.add('show');
  $('optionName').focus();
}

function closeOptionModal() {
  $('optionModal').classList.remove('show');
}

$('optionForm').addEventListener('submit', e => {
  e.preventDefault();

  const name = $('optionName').value.trim();
  if (!name) return toast('Nama tidak boleh kosong.');

  const list = editingOptionType === 'income' ? sources : categories;

  const duplicate = list.some((x, i) =>
    x.name.toLowerCase() === name.toLowerCase() && i !== editingOptionIndex
  );

  if (duplicate) return toast('Nama tersebut sudah digunakan.');

  if (editingOptionIndex >= 0) {
    list[editingOptionIndex].name = name;
    toast('Nama berhasil diperbarui.');
  } else {
    list.push({ name, active: true });
    toast('Data berhasil ditambahkan.');
  }

  save();
  render();
  closeOptionModal();
  e.target.reset();
});

function toggleOption(type, index) {
  const list = type === 'income' ? sources : categories;
  if (!list[index]) return;

  list[index].active = !list[index].active;

  save();
  render();

  toast(list[index].active ? 'Data diaktifkan.' : 'Data dinonaktifkan.');
}

function removeOption(type, index) {
  const list = type === 'income' ? sources : categories;
  if (!list[index]) return;

  const name = list[index].name;
  const used = transactions.some(x =>
    x.type === type && x.category === name
  );

  const message = used
    ? `Hapus "${name}" dari pilihan? Riwayat transaksi lama tetap disimpan.`
    : `Hapus "${name}"?`;

  if (!confirm(message)) return;

  list.splice(index, 1);

  save();
  render();

  toast('Data berhasil dihapus.');
}

$('addBtn').onclick = openModal;

$('txType').addEventListener('change', () => fillCategoryOptions());

$('transactionForm').addEventListener('submit', e => {
  e.preventDefault();

  const type = $('txType').value;
  const category = $('txCategory').value;
  const name = $('txName').value.trim();
  const amount = Number($('txAmount').value);
  const date = $('txDate').value;

  if (!name) return toast('Nama transaksi wajib diisi.');
  if (!category) return toast('Pilih sumber atau kategori terlebih dahulu.');
  if (!Number.isFinite(amount) || amount <= 0) return toast('Nominal tidak valid.');
  if (!date) return toast('Tanggal wajib diisi.');

  const options = activeOptions(type);

  if (!options.some(x => x.name === category)) {
    return toast('Pilihan tersebut sudah tidak aktif.');
  }

  transactions.push({
    id: typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`,
    name,
    type,
    category,
    amount,
    date,
    note: $('txNote').value.trim()
  });

  save();
  render();
  closeModal();

  e.target.reset();
  $('txDate').value = today;

  toast('Transaksi berhasil ditambahkan.');
});

function removeTransaction(id) {
  if (!confirm('Hapus transaksi ini?')) return;

  transactions = transactions.filter(x => x.id !== id);

  save();
  render();

  toast('Transaksi dihapus.');
}

$('search').addEventListener('input', renderTransactions);
$('filterType').addEventListener('change', renderTransactions);
$('filterDate').addEventListener('change', renderTransactions);

$('budgetForm').addEventListener('submit', e => {
  e.preventDefault();

  const name = $('budgetName').value;
  const amount = Number($('budgetAmount').value);

  if (!name) return toast('Pilih kategori terlebih dahulu.');
  if (!Number.isFinite(amount) || amount <= 0) return toast('Nominal anggaran tidak valid.');

  const existing = budgets.find(x => x.name === name);

  if (existing) {
    existing.amount = amount;
    toast('Anggaran diperbarui.');
  } else {
    budgets.push({ name, amount });
    toast('Anggaran berhasil ditambahkan.');
  }

  save();
  render();
  closeBudgetModal();
  e.target.reset();
});

function removeBudget(index) {
  if (!confirm('Hapus anggaran ini?')) return;

  budgets.splice(index, 1);

  save();
  render();

  toast('Anggaran dihapus.');
}

$('reportPeriod').addEventListener('change', () => {
  const period = $('reportPeriod').value;

  $('reportDate').style.display = period === 'daily' ? '' : 'none';
  $('reportMonth').style.display = period === 'monthly' ? '' : 'none';

  renderReports();
});

$('reportDate').addEventListener('change', renderReports);
$('reportMonth').addEventListener('change', renderReports);

$('saveProfile').onclick = () => {
  profile = $('username').value.trim() || 'Gatha';

  localStorage.setItem('gathaProfile', profile);
  $('sidebarName').textContent = profile;

  toast('Profil berhasil disimpan.');
};

function toggleTheme() {
  const light = document.documentElement.dataset.theme === 'light';
  const theme = light ? 'dark' : 'light';

  document.documentElement.dataset.theme = theme;
  localStorage.setItem('gathaTheme', theme);

  render();
}

$('themeBtn').onclick = toggleTheme;
$('themeSide').onclick = toggleTheme;

document.documentElement.dataset.theme =
  localStorage.getItem('gathaTheme') || 'dark';

$('sidebarName').textContent = profile;

render();
