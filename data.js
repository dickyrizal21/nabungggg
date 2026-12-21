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
});

// Rupiah bulat: titik adalah pemisah ribuan, angka setelah koma dibuang.
export const parseAmount = s => Number(s.split(',')[0].replace(/\D/g, ''));

// sv-SE menghasilkan YYYY-MM-DD menurut waktu lokal; toISOString memakai UTC.
export const isoDate = (date = new Date()) => date.toLocaleDateString('sv-SE');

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

  // Data yang disimpan sebelum ada target tabungan.
  if (data?.version === 2) data.goals ??= [];

  const fail = what => { throw new Error(`${what} tidak sah`); };
  if (data?.version !== 2 || !Array.isArray(data.accounts) || !Array.isArray(data.transactions) || !Array.isArray(data.goals)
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

export function budgetStatus(spent, limit) {
  if (spent > limit) return 'over';
  return spent >= limit * 0.8 ? 'near' : 'ok';
}
