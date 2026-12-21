// Jalankan: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, analytics, healthScore, investmentSeries, balances, budgetStatus, byCategory, emptyState, inMonth, parseAmount, parseState, shiftMonth, sum } from './data.js';

const t = { id: '1', type: 'out', amount: 5000, category: 'Belanja', account: 'a', date: '2026-01-31', note: '' };
const state = {
  version: 2,
  accounts: [{ id: 'a', name: 'Tunai', opening: 10000 }, { id: 'b', name: 'Bank', opening: 0 }],
  transactions: [t, { ...t, id: '2', type: 'in', category: 'Gaji', amount: 90000 }, { id: '3', type: 'transfer', amount: 20000, account: 'a', to: 'b', date: '2026-02-01', note: '' }],
  budgets: { Belanja: 5000 },
  goals: [{ id: 'g', name: 'Laptop', target: 100000, saved: 0 }],
  investments: [{ id: 'i', name: 'Emas', cost: 100, value: 120, history: [{ date: '2026-01-01', value: 100 }, { date: '2026-03-01', value: 120 }] }],
  profile: { name: 'Pongo' },
};
const parse = v => parseState(JSON.stringify(v));

test('jumlah dan bulan', () => {
  assert.equal(parseAmount('Rp 1.250.000,50'), 1250000);
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
});

test('transfer memindahkan saldo tanpa menjadi pengeluaran', () => {
  assert.deepEqual([...balances(state)], [['a', 75000], ['b', 20000]]);
  assert.equal(sum(state.transactions, 'out'), 5000);
  assert.deepEqual(byCategory(state.transactions), [['Belanja', 5000]]);
  assert.equal(inMonth(state.transactions, '2026-02').length, 1);
});

test('status anggaran', () => {
  assert.deepEqual([79, 80, 100, 101].map(n => budgetStatus(n, 100)), ['ok', 'near', 'near', 'over']);
});

test('data sah diterima, termasuk cadangan versi pertama', () => {
  assert.deepEqual(parse(state), state);
  assert.deepEqual(parse(emptyState()), emptyState());
  const { goals, investments, profile, ...beforeGoals } = state;
  assert.deepEqual(parse(beforeGoals), { ...beforeGoals, goals: [], investments: [], profile: { name: '' } });
  const { account, ...old } = t;
  assert.equal(parse([old]).transactions[0].account, 'tunai');
});

test('analitik per minggu, bulan, dan tahun', () => {
  const at = (date, amount) => ({ ...t, id: date, date, amount });
  // 21 Desember 2026 hari Senin.
  const list = [at('2026-12-21', 10), at('2026-12-27', 5), at('2026-12-20', 7), at('2026-11-02', 40), at('2025-05-05', 100)];
  const week = analytics(list, 'week', '2026-12-23');
  assert.deepEqual([week.bars[0].key, week.bars[6].key, week.total, week.previous], ['2026-12-21', '2026-12-27', 15, 7]);
  const month = analytics(list, 'month', '2026-12-23');
  assert.deepEqual([month.bars.length, month.total, month.previous], [6, 22, 40]);
  assert.equal(analytics(list, 'month', '2026-12-23', '2026-11').total, 40);
  const year = analytics(list, 'year', '2026-12-23');
  assert.deepEqual([year.total, year.previous], [62, 100]);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('skor kesehatan', () => {
  const make = (income, expense, budgets = {}) => healthScore({ budgets, transactions: [
    ...(income ? [{ ...t, type: 'in', amount: income }] : []), ...(expense ? [{ ...t, amount: expense }] : [])] }, '2026-01');
  assert.equal(make(0, 0), null);
  assert.equal(make(100, 80), 100);
  assert.equal(make(100, 90), 50);
  assert.equal(make(0, 10), 0);
  assert.equal(make(100, 80, { Belanja: 50 }), 60);
});

test('riwayat nilai investasi', () => {
  const other = { ...state.investments[0], id: 'j', history: [{ date: '2026-02-01', value: 50 }] };
  const list = [state.investments[0], other];
  assert.deepEqual(investmentSeries(list).map(p => p.value), [100, 150, 170]);
  assert.deepEqual(investmentSeries(list, '2026-02-15'), [{ date: '2026-02-15', value: 150 }, { date: '2026-03-01', value: 170 }]);
  assert.deepEqual(investmentSeries([]), []);
});

test('data tidak sah ditolak', () => {
  const withTransaction = change => ({ ...state, transactions: [{ ...t, ...change }] });
  for (const bad of [null, {}, [null], withTransaction({ amount: -1 }), withTransaction({ date: '2026-02-31' }),
    withTransaction({ account: 'x' }), withTransaction({ type: 'transfer', to: 'a' }), withTransaction({ type: 'lain' }),
    { ...state, accounts: [] }, { ...state, budgets: { Belanja: 0 } }, { ...state, transactions: [t, t] },
    { ...state, goals: [{ ...state.goals[0], saved: -1 }] }, { ...state, goals: [{ ...state.goals[0], target: 0 }] },
    { ...state, investments: [{ ...state.investments[0], history: [{ date: 'x', value: 1 }] }] }, { ...state, profile: null, version: 3 }]) {
    assert.throws(() => parse(bad));
  }
});
