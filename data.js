export const CATEGORIES = {
  out: ['Makan & minum', 'Transportasi', 'Belanja', 'Tagihan', 'Tempat tinggal', 'Kesehatan', 'Hiburan', 'Cicilan', 'Lainnya'],
  in: ['Gaji', 'Usaha', 'Bonus', 'Hadiah', 'Lainnya'],
};

export const emptyState = () => ({
  version: 2,
  accounts: [{ id: 'tunai', name: 'Tunai', opening: 0 }],
  transactions: [],
  budgets: {},
  goals: [],
  investments: [],
  profile: { name: '' },
});

// Rupiah bulat: titik adalah pemisah ribuan, angka setelah koma dibuang.
export const parseAmount = s => Number(s.split(',')[0].replace(/\D/g, ''));

// sv-SE menghasilkan YYYY-MM-DD menurut waktu lokal; toISOString memakai UTC.
export const isoDate = (date = new Date()) => date.toLocaleDateString('sv-SE');

export function addDays(date, days) {
  const [y, m, d] = date.split('-').map(Number);
  return isoDate(new Date(y, m - 1, d + days));
}

export function shiftMonth(month, step) {
  const [y, m] = month.split('-').map(Number);
  return isoDate(new Date(y, m - 1 + step, 1)).slice(0, 7);
}

const isText = v => typeof v === 'string' && v.length > 0;
const isPositive = v => Number.isSafeInteger(v) && v > 0;
function isDate(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v);
  return !isNaN(d) && d.toISOString().startsWith(v);
}

// Membaca data tersimpan atau file cadangan. Melempar error kalau ada isi yang tidak sah.
export function parseState(text) {
  let data = JSON.parse(text);
  // Cadangan versi pertama hanya berupa daftar transaksi tanpa rekening.
  if (Array.isArray(data)) data = { ...emptyState(), transactions: data.map(t => ({ ...t, account: 'tunai' })) };

  // Data yang disimpan sebelum ada target tabungan, investasi, dan profil.
  if (data?.version === 2) {
    data.goals ??= [];
    data.investments ??= [];
    data.profile ??= { name: '' };
  }

  const fail = what => { throw new Error(`${what} tidak sah`); };
  if (data?.version !== 2 || !Array.isArray(data.accounts) || !Array.isArray(data.transactions) || !Array.isArray(data.goals)
    || !Array.isArray(data.investments) || typeof data.profile?.name !== 'string'
    || !data.budgets || typeof data.budgets !== 'object') fail('Format data');

  const accounts = new Set(data.accounts.map(a => a?.id));
  if (!data.accounts.length || accounts.size !== data.accounts.length) fail('Daftar rekening');
  if (!data.accounts.every(a => isText(a.id) && isText(a.name) && Number.isSafeInteger(a.opening))) fail('Rekening');

  const ids = new Set(data.transactions.map(t => t?.id));
  if (ids.size !== data.transactions.length) fail('ID transaksi');
  if (!data.transactions.every(t => isText(t.id) && isPositive(t.amount) && isDate(t.date) && typeof t.note === 'string'
    && accounts.has(t.account)
    && (t.type === 'transfer' ? accounts.has(t.to) && t.to !== t.account
      : (t.type === 'in' || t.type === 'out') && isText(t.category)))) fail('Transaksi');

  if (!Object.entries(data.budgets).every(([name, limit]) => CATEGORIES.out.includes(name) && isPositive(limit))) fail('Anggaran');

  if (new Set(data.goals.map(g => g?.id)).size !== data.goals.length
    || !data.goals.every(g => isText(g.id) && isText(g.name) && isPositive(g.target) && Number.isSafeInteger(g.saved) && g.saved >= 0)) fail('Target tabungan');

  const isValue = v => Number.isSafeInteger(v) && v >= 0;
  if (new Set(data.investments.map(i => i?.id)).size !== data.investments.length
    || !data.investments.every(i => isText(i.id) && isText(i.name) && isPositive(i.cost) && isValue(i.value)
      && Array.isArray(i.history) && i.history.every(p => isDate(p?.date) && isValue(p.value)))) fail('Investasi');
  return data;
}

export const inMonth = (transactions, month) => transactions.filter(t => t.date.startsWith(month));

// Transfer antar rekening bukan pemasukan atau pengeluaran.
export const sum = (transactions, type) => transactions.reduce((total, t) => t.type === type ? total + t.amount : total, 0);

export function balances({ accounts, transactions }) {
  const result = new Map(accounts.map(a => [a.id, a.opening]));
  const add = (id, n) => result.set(id, result.get(id) + n);
  for (const t of transactions) {
    add(t.account, t.type === 'in' ? t.amount : -t.amount);
    if (t.type === 'transfer') add(t.to, t.amount);
  }
  return result;
}

export function byCategory(transactions) {
  const totals = new Map();
  for (const t of transactions) if (t.type === 'out') totals.set(t.category, (totals.get(t.category) ?? 0) + t.amount);
  return [...totals].sort((a, b) => b[1] - a[1]);
}

// Kunci periode adalah awalan tanggal: hari 2026-12-21, bulan 2026-12, tahun 2026.
export function analytics(transactions, range, today, selected) {
  const inKeys = keys => transactions.filter(t => t.type === 'out' && keys.some(key => t.date.startsWith(key)));
  let bars, keys, previous;
  if (range === 'week') {
    const [y, m, d] = today.split('-').map(Number);
    const monday = addDays(today, -((new Date(y, m - 1, d).getDay() + 6) % 7));
    bars = keys = [0, 1, 2, 3, 4, 5, 6].map(i => addDays(monday, i));
    previous = keys.map(key => addDays(key, -7));
  } else {
    const shift = range === 'month' ? shiftMonth : (year, step) => String(Number(year) + step);
    const now = today.slice(0, range === 'month' ? 7 : 4);
    bars = [-5, -4, -3, -2, -1, 0].map(step => shift(now, step));
    selected = bars.includes(selected) ? selected : now;
    keys = [selected];
    previous = [shift(selected, -1)];
  }
  const items = inKeys(keys);
  return { bars: bars.map(key => ({ key, total: sum(inKeys([key]), 'out') })), items, selected, total: sum(items, 'out'), previous: sum(inKeys(previous), 'out') };
}

// Skor 0-100: sisa pemasukan (penuh kalau minimal 20%) dan, kalau ada anggaran, bagian kategori yang tidak lewat batas.
export function healthScore({ transactions, budgets }, month) {
  const items = inMonth(transactions, month), income = sum(items, 'in'), expense = sum(items, 'out');
  if (!income && !expense) return null;
  const saving = income ? Math.min(1, Math.max(0, (income - expense) / income / 0.2)) : 0;
  const limits = Object.entries(budgets), spent = new Map(byCategory(items));
  if (!limits.length) return Math.round(saving * 100);
  const within = limits.filter(([name, limit]) => (spent.get(name) ?? 0) <= limit).length / limits.length;
  return Math.round(saving * 60 + within * 40);
}

// Nilai total investasi di setiap tanggal pencatatan, mulai dari tanggal `from`.
export function investmentSeries(investments, from = '') {
  const valueAt = date => investments.reduce((total, i) => {
    const known = i.history.filter(p => p.date <= date).sort((a, b) => a.date.localeCompare(b.date));
    return total + (known.at(-1)?.value ?? 0);
  }, 0);
  const dates = [...new Set(investments.flatMap(i => i.history.map(p => p.date)))].sort();
  const before = dates.filter(date => date < from).at(-1);
  const points = dates.filter(date => date >= from).map(date => ({ date, value: valueAt(date) }));
  return before && points[0]?.date !== from ? [{ date: from, value: valueAt(before) }, ...points] : points;
}

export function budgetStatus(spent, limit) {
  if (spent > limit) return 'over';
  return spent >= limit * 0.8 ? 'near' : 'ok';
}
