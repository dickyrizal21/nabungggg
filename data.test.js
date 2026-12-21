// Jalankan: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { balances, budgetStatus, byCategory, emptyState, inMonth, parseAmount, parseState, shiftMonth, sum } from './data.js';

const t = { id: '1', type: 'out', amount: 5000, category: 'Belanja', account: 'a', date: '2026-01-31', note: '' };
const state = {
  version: 2,
  accounts: [{ id: 'a', name: 'Tunai', opening: 10000 }, { id: 'b', name: 'Bank', opening: 0 }],
  transactions: [t, { ...t, id: '2', type: 'in', category: 'Gaji', amount: 90000 }, { id: '3', type: 'transfer', amount: 20000, account: 'a', to: 'b', date: '2026-02-01', note: '' }],
  budgets: { Belanja: 5000 },
  goals: [{ id: 'g', name: 'Laptop', target: 100000, saved: 0 }],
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
  const { goals, ...beforeGoals } = state;
  assert.deepEqual(parse(beforeGoals).goals, []);
  const { account, ...old } = t;
  assert.equal(parse([old]).transactions[0].account, 'tunai');
});

test('data tidak sah ditolak', () => {
  const withTransaction = change => ({ ...state, transactions: [{ ...t, ...change }] });
  for (const bad of [null, {}, [null], withTransaction({ amount: -1 }), withTransaction({ date: '2026-02-31' }),
    withTransaction({ account: 'x' }), withTransaction({ type: 'transfer', to: 'a' }), withTransaction({ type: 'lain' }),
    { ...state, accounts: [] }, { ...state, budgets: { Belanja: 0 } }, { ...state, transactions: [t, t] },
    { ...state, goals: [{ ...state.goals[0], saved: -1 }] }, { ...state, goals: [{ ...state.goals[0], target: 0 }] }]) {
    assert.throws(() => parse(bad));
  }
});
