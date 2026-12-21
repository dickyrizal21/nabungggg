import { CATEGORIES, balances, budgetStatus, byCategory, emptyState, inMonth, isoDate, parseAmount, parseState, shiftMonth, sum } from './data.js';

const KEY = 'keuangan-v2';
const PRIVACY_KEY = 'keuangan-sembunyi';
const ICONS = {
  'Makan & minum': 'food', Transportasi: 'car', Belanja: 'bag', Tagihan: 'bill', 'Tempat tinggal': 'home', Kesehatan: 'health',
  Hiburan: 'play', Cicilan: 'card', Gaji: 'work', Usaha: 'work', Bonus: 'gift', Hadiah: 'gift', Transfer: 'swap',
};
// Warna tetap per kategori; semuanya cukup kontras untuk ikon putih.
const COLORS = {
  'Makan & minum': '#c2570c', Transportasi: '#2563eb', Belanja: '#7c3aed', Tagihan: '#0f766e', 'Tempat tinggal': '#a16207', Kesehatan: '#db2777',
  Hiburan: '#4f46e5', Cicilan: '#b91c1c', Gaji: '#047857', Usaha: '#047857', Bonus: '#047857', Hadiah: '#047857', Transfer: '#475569',
};
const TITLES = { beranda: 'Beranda', transaksi: 'Transaksi', anggaran: 'Anggaran', tabungan: 'Tabungan', rekening: 'Rekening' };

const $ = id => document.getElementById(id);
const rupiah = n => n.toLocaleString('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const balanceText = n => hideBalance ? 'Rp ••••••' : rupiah(n);
const compact = n => n.toLocaleString('id-ID', { notation: 'compact' });
const formatDate = (date, options) => new Date(date + 'T00:00').toLocaleDateString('id-ID', options);
const formatMonth = (m, style = 'long') => formatDate(m + '-01', { month: style, year: 'numeric' });
const moneyText = n => n ? n.toLocaleString('id-ID') : '';

function h(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
function tile(icon) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg'), use = document.createElementNS(NS, 'use');
  use.setAttribute('href', '#i-' + icon);
  svg.append(use);
  return h('span', { className: 'tile soft', ariaHidden: 'true' }, svg);
}
function categoryTile(name) {
  const node = tile(ICONS[name] ?? 'dots');
  node.className = 'tile';
  node.style.background = COLORS[name] ?? '#64748b';
  return node;
}
let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2400);
}
function meter(ratio, className) {
  const fill = h('i', { className });
  fill.style.width = Math.min(ratio, 1) * 100 + '%';
  return h('div', { className: 'meter' }, fill);
}
const empty = text => h('li', { className: 'muted' }, text);

let state;
let month = isoDate().slice(0, 7);
let hideBalance;

function load() {
  hideBalance = localStorage.getItem(PRIVACY_KEY) === '1';
  try {
    const text = localStorage.getItem(KEY);
    state = text ? parseState(text) : emptyState();
  } catch (e) {
    // Berhenti di sini agar data yang rusak tidak tertimpa.
    document.body.textContent = 'Data tersimpan tidak bisa dibaca dan tidak diubah: ' + e.message;
    throw e;
  }
}
function save(changes, message = 'Tersimpan') {
  try {
    const text = JSON.stringify({ ...state, ...changes });
    const next = parseState(text);
    localStorage.setItem(KEY, text);
    state = next;
  } catch (e) {
    alert('Gagal menyimpan: ' + e.message);
    return false;
  }
  // Minta browser tidak menghapus data saat ruang penyimpanan penuh.
  navigator.storage?.persist?.();
  render();
  toast(message);
  return true;
}
const upsert = (list, item) => list.some(x => x.id === item.id) ? list.map(x => x.id === item.id ? item : x) : [...list, item];
const newId = () => Date.now() + '-' + Math.random();
const newestFirst = list => [...list].reverse().sort((a, b) => b.date.localeCompare(a.date));
const accountName = id => state.accounts.find(a => a.id === id).name;

function transactionRow(t, showDate) {
  const name = t.type === 'transfer' ? 'Transfer' : t.category;
  const details = [showDate && formatDate(t.date, { day: 'numeric', month: 'short' }),
    accountName(t.account) + (t.type === 'transfer' ? ' ke ' + accountName(t.to) : ''), t.note];
  const sign = { in: '+', out: '−', transfer: '' }[t.type];
  return h('li', {}, h('button', { className: 'item', onclick: () => editTransaction(t) },
    categoryTile(name),
    h('span', { className: 'body' }, h('span', { className: 'name' }, name), h('div', { className: 'muted' }, details.filter(Boolean).join(', '))),
    h('span', { className: 'amount ' + t.type }, sign + rupiah(t.amount))));
}

const totalBalance = () => [...balances(state).values()].reduce((a, b) => a + b, 0);

function renderHome() {
  const items = inMonth(state.transactions, month);
  const income = sum(items, 'in'), expense = sum(items, 'out');
  $('balance').textContent = balanceText(totalBalance());
  $('income').textContent = balanceText(income);
  $('expense').textContent = balanceText(expense);
  $('net').textContent = balanceText(income - expense);
  $('privacy').ariaLabel = hideBalance ? 'Tampilkan saldo' : 'Sembunyikan saldo';
  $('privacy').querySelector('use').setAttribute('href', hideBalance ? '#i-eye-off' : '#i-eye');

  $('categories').replaceChildren(...byCategory(items).slice(0, 5).map(([name, total]) => h('li', {}, h('div', { className: 'item' },
    categoryTile(name),
    h('div', { className: 'body' },
      h('div', { className: 'row' }, h('span', { className: 'name' }, name), h('span', { className: 'amount' }, rupiah(total))),
      meter(total / expense, 'spend'),
      h('span', { className: 'muted' }, Math.round(total / expense * 100) + '% dari pengeluaran'))))));
  if (!expense) $('categories').append(empty('Belum ada pengeluaran di bulan ini.'));

  $('recent').replaceChildren(...newestFirst(items).slice(0, 5).map(t => transactionRow(t, true)));
  if (!items.length) $('recent').append(empty('Belum ada transaksi di bulan ini. Tekan tombol tambah untuk mencatat.'));
  renderChart();
}

function renderChart() {
  // Grafik berakhir di bulan ini, kecuali bulan yang dipilih berada di luar rentangnya.
  const now = isoDate().slice(0, 7);
  const last = month > now || month < shiftMonth(now, -5) ? month : now;
  const data = [-5, -4, -3, -2, -1, 0].map(step => {
    const m = shiftMonth(last, step), items = inMonth(state.transactions, m);
    return { m, income: sum(items, 'in'), expense: sum(items, 'out') };
  });
  const highest = Math.max(...data.flatMap(d => [d.income, d.expense]), 100000);
  const unit = 10 ** Math.floor(Math.log10(highest));
  const top = [1, 2, 4, 6, 8, 10].find(n => n * unit >= highest) * unit;

  $('grid').replaceChildren(...[0, .5, 1].map(part => {
    const line = h('div', {}, h('span', {}, compact(top * part)));
    line.style.bottom = part * 100 + '%';
    return line;
  }));
  $('chart').replaceChildren(...data.map(({ m, income, expense }) => {
    const bar = (value, className) => {
      const node = h('i', { className });
      node.style.height = value / top * 100 + '%';
      return node;
    };
    return h('button', {
      className: 'column', ariaPressed: String(m === month),
      ariaLabel: `${formatMonth(m)}: pemasukan ${rupiah(income)}, pengeluaran ${rupiah(expense)}`,
      onclick: () => { month = m; render(); },
    }, bar(income, 'in'), bar(expense, 'out'), h('span', {}, formatDate(m + '-01', { month: 'short' })),
    h('div', { className: 'tip' }, `${formatMonth(m)}\nMasuk ${rupiah(income)}\nKeluar ${rupiah(expense)}`));
  }));
  $('chart-table').replaceChildren(h('tr', {}, ...['Bulan', 'Pemasukan', 'Pengeluaran'].map(text => h('th', { scope: 'col' }, text))),
    ...data.map(d => h('tr', {}, h('th', { scope: 'row' }, formatMonth(d.m, 'short')), h('td', {}, rupiah(d.income)), h('td', {}, rupiah(d.expense)))));
}

function renderTransactions() {
  const query = $('search').value.trim().toLowerCase(), type = $('filter').value;
  const items = newestFirst(query ? state.transactions : inMonth(state.transactions, month)).filter(t =>
    (!type || t.type === type)
    && (!query || [t.category ?? 'Transfer', t.note, accountName(t.account), t.to ? accountName(t.to) : '', String(t.amount), rupiah(t.amount)]
      .some(text => text.toLowerCase().includes(query))));
  const days = new Map();
  for (const t of items) {
    if (!days.has(t.date)) days.set(t.date, []);
    days.get(t.date).push(t);
  }
  $('list').replaceChildren(...[...days].map(([date, list]) => h('section', {},
    h('h2', {}, formatDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })),
    h('ul', {}, ...list.map(t => transactionRow(t))))));
  if (!items.length) $('list').append(h('section', { className: 'muted' }, query || type ? 'Tidak ada transaksi yang cocok.' : 'Belum ada transaksi di bulan ini.'));
}

function renderBudgets() {
  const spending = new Map(byCategory(inMonth(state.transactions, month)));
  $('budgets').replaceChildren(...CATEGORIES.out.map(name => {
    const spent = spending.get(name) ?? 0, limit = state.budgets[name];
    const body = h('span', { className: 'body' },
      h('div', { className: 'row' }, h('span', { className: 'name' }, name), h('span', { className: 'amount' }, rupiah(spent))));
    if (limit) {
      const status = budgetStatus(spent, limit);
      const text = {
        ok: `Sisa ${rupiah(limit - spent)}`,
        near: `Hampir habis, sisa ${rupiah(limit - spent)}`,
        over: `Lewat ${rupiah(spent - limit)}`,
      }[status];
      body.append(meter(spent / limit, status),
        h('div', { className: 'row muted' }, h('span', { className: status }, text), h('span', {}, 'Batas ' + rupiah(limit))));
    } else {
      body.append(h('span', { className: 'muted' }, 'Belum ada batas'));
    }
    return h('li', {}, h('button', { className: 'item', onclick: () => editBudget(name) }, categoryTile(name), body));
  }));
}

function renderAccounts() {
  const totals = balances(state);
  $('accounts').replaceChildren(...state.accounts.map(a => h('li', {}, h('button', { className: 'item', onclick: () => editAccount(a) },
    tile('wallet'),
    h('span', { className: 'body' }, h('span', { className: 'name' }, a.name), h('div', { className: 'muted' }, 'Saldo awal ' + balanceText(a.opening))),
    h('span', { className: 'amount' }, balanceText(totals.get(a.id)))))));
}

function renderGoals() {
  const saved = state.goals.reduce((total, g) => total + g.saved, 0);
  $('saved').textContent = balanceText(saved);
  $('unallocated').textContent = balanceText(totalBalance() - saved) + (saved > totalBalance() ? ' (target melebihi saldo)' : '');
  $('goals').replaceChildren(...state.goals.map(g => h('li', {}, h('button', { className: 'item', onclick: () => editGoal(g) },
    tile('goal'),
    h('span', { className: 'body' },
      h('div', { className: 'row' }, h('span', { className: 'name' }, g.name), h('span', { className: 'amount' }, Math.floor(g.saved / g.target * 100) + '%')),
      meter(g.saved / g.target, 'ok'),
      h('div', { className: 'row muted' }, h('span', {}, g.saved >= g.target ? 'Target tercapai' : 'Kurang ' + balanceText(g.target - g.saved)),
        h('span', {}, 'Target ' + balanceText(g.target))))))));
  if (!state.goals.length) $('goals').append(empty('Belum ada target. Mulai dari dana darurat atau barang yang ingin dibeli.'));
}

function render() {
  const hash = location.hash.slice(1), page = Object.hasOwn(TITLES, hash) ? hash : 'beranda';
  for (const id in TITLES) $('page-' + id).hidden = id !== page;
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === '#' + page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  $('title').textContent = TITLES[page];
  $('month').textContent = formatMonth(month);
  $('month-picker').hidden = page === 'rekening' || page === 'tabungan';
  ({ beranda: renderHome, transaksi: renderTransactions, anggaran: renderBudgets, tabungan: renderGoals, rekening: renderAccounts })[page]();
}

// onSave dan onDelete mengembalikan true kalau dialog boleh ditutup.
function openDialog(id, title, { onSave, onDelete }) {
  const dialog = $(id), form = dialog.querySelector('form'), remove = form.querySelector('.delete');
  dialog.querySelector('h2').textContent = title;
  for (const input of form.querySelectorAll('.money')) input.setCustomValidity('');
  form.onsubmit = e => {
    e.preventDefault();
    if (onSave()) dialog.close();
  };
  form.querySelector('.cancel').onclick = () => dialog.close();
  if (remove) {
    remove.hidden = !onDelete;
    remove.onclick = () => { if (onDelete()) dialog.close(); };
  }
  dialog.showModal();
}
const fields = id => $(id).querySelector('form').elements;

function editTransaction(t) {
  const f = fields('transaction-dialog');
  for (const select of [f.account, f.to]) select.replaceChildren(...state.accounts.map(a => new Option(a.name, a.id)));
  f.type.value = t?.type ?? 'out';
  f.amount.value = moneyText(t?.amount);
  f.account.value = t?.account ?? state.transactions.at(-1)?.account ?? state.accounts[0].id;
  f.to.value = t?.to ?? (state.accounts.find(a => a.id !== f.account.value) ?? state.accounts[0]).id;
  f.date.value = t?.date ?? isoDate();
  f.note.value = t?.note ?? '';
  updateType(t?.category);
  openDialog('transaction-dialog', t ? 'Ubah transaksi' : 'Tambah transaksi', {
    onSave: () => {
      const type = f.type.value;
      if (type === 'transfer' && f.account.value === f.to.value) {
        alert(state.accounts.length < 2 ? 'Transfer butuh dua rekening. Tambah rekening dulu di menu Rekening.' : 'Pilih rekening tujuan yang berbeda.');
        return false;
      }
      const next = {
        id: t?.id ?? newId(), type, amount: parseAmount(f.amount.value), account: f.account.value, date: f.date.value, note: f.note.value.trim(),
        ...(type === 'transfer' ? { to: f.to.value } : { category: f.category.value }),
      };
      const previous = month;
      month = next.date.slice(0, 7);
      if (save({ transactions: upsert(state.transactions, next) })) return true;
      month = previous;
      return false;
    },
    onDelete: t && (() => confirm(`Hapus transaksi ${rupiah(t.amount)} ini?`) && save({ transactions: state.transactions.filter(x => x.id !== t.id) }, 'Transaksi dihapus')),
  });
}
function updateType(category) {
  const f = fields('transaction-dialog'), type = f.type.value, transfer = type === 'transfer';
  $('category-field').hidden = transfer;
  $('to-field').hidden = !transfer;
  $('account-label').textContent = transfer ? 'Dari rekening' : 'Rekening';
  if (transfer) return;
  const names = CATEGORIES[type];
  // Kategori dari cadangan yang tidak ada di daftar tetap dipertahankan saat diubah.
  f.category.replaceChildren(...(category && !names.includes(category) ? [...names, category] : names).map(c => new Option(c)));
  if (category) f.category.value = category;
}

function editAccount(a) {
  const f = fields('account-dialog');
  f.name.value = a?.name ?? '';
  f.opening.value = moneyText(a?.opening);
  openDialog('account-dialog', a ? 'Ubah rekening' : 'Tambah rekening', {
    onSave: () => {
      const name = f.name.value.trim();
      if (!name) {
        alert('Isi nama rekening.');
        return false;
      }
      return save({ accounts: upsert(state.accounts, { id: a?.id ?? newId(), name, opening: parseAmount(f.opening.value) }) });
    },
    onDelete: a && state.accounts.length > 1 && (() => {
      if (state.transactions.some(t => t.account === a.id || t.to === a.id)) {
        alert('Rekening ini masih punya transaksi. Hapus atau pindahkan transaksinya dulu.');
        return false;
      }
      return confirm(`Hapus rekening ${a.name}?`) && save({ accounts: state.accounts.filter(x => x.id !== a.id) }, 'Rekening dihapus');
    }),
  });
}

function editBudget(name) {
  const f = fields('budget-dialog');
  f.limit.value = moneyText(state.budgets[name]);
  openDialog('budget-dialog', 'Anggaran ' + name, {
    onSave: () => {
      const { [name]: _, ...budgets } = state.budgets, limit = parseAmount(f.limit.value);
      return save({ budgets: limit ? { ...budgets, [name]: limit } : budgets });
    },
  });
}

function editGoal(g) {
  const f = fields('goal-dialog');
  f.name.value = g?.name ?? '';
  f.target.value = moneyText(g?.target);
  f.saved.value = moneyText(g?.saved);
  openDialog('goal-dialog', g ? 'Ubah target' : 'Tambah target', {
    onSave: () => {
      const name = f.name.value.trim();
      if (!name) {
        alert('Isi nama target.');
        return false;
      }
      return save({ goals: upsert(state.goals, { id: g?.id ?? newId(), name, target: parseAmount(f.target.value), saved: parseAmount(f.saved.value) }) });
    },
    onDelete: g && (() => confirm(`Hapus target ${g.name}?`) && save({ goals: state.goals.filter(x => x.id !== g.id) }, 'Target dihapus')),
  });
}

async function exportData() {
  const file = new File([JSON.stringify(state, null, 2)], `nabungggg-${isoDate()}.json`, { type: 'application/json' });
  // Di iPhone, lembar bagikan lebih andal daripada unduhan untuk aplikasi di layar utama.
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
async function importData(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const next = parseState(await file.text());
    if (confirm(`Ganti ${state.transactions.length} transaksi saat ini dengan ${next.transactions.length} transaksi dari cadangan? Rekening, anggaran, dan target juga diganti.`)) save(next, 'Cadangan dipulihkan');
  } catch (err) {
    alert('File cadangan tidak bisa dipakai: ' + err.message);
  }
  e.target.value = '';
}

for (const input of document.querySelectorAll('.money')) {
  input.oninput = () => {
    const n = parseAmount(input.value);
    input.value = moneyText(n);
    input.setCustomValidity(Number.isSafeInteger(n) ? '' : 'Jumlah terlalu besar');
  };
}
for (const radio of document.querySelectorAll('[name=type]')) radio.onchange = () => updateType();
$('add').onclick = () => editTransaction();
$('add-account').onclick = () => editAccount();
$('add-goal').onclick = () => editGoal();
for (const button of document.querySelectorAll('[data-add]')) {
  button.onclick = () => {
    const input = fields('goal-dialog').saved;
    input.value = moneyText(parseAmount(input.value) + Number(button.dataset.add));
    input.oninput();
  };
}
$('privacy').onclick = () => {
  hideBalance = !hideBalance;
  localStorage.setItem(PRIVACY_KEY, hideBalance ? '1' : '0');
  render();
};
$('prev').onclick = () => { month = shiftMonth(month, -1); render(); };
$('next').onclick = () => { month = shiftMonth(month, 1); render(); };
$('search').oninput = $('filter').onchange = renderTransactions;
$('export').onclick = exportData;
$('import').onclick = () => $('file').click();
$('file').onchange = importData;
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
// Tab lain mengubah data: muat ulang agar tab ini tidak menimpanya.
addEventListener('storage', () => { load(); render(); });

load();
render();
navigator.serviceWorker?.register('sw.js');
