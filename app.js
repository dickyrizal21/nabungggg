import { CATEGORIES, addDays, analytics, balances, budgetStatus, byCategory, emptyState, healthScore, inMonth, investmentSeries, isoDate, parseAmount, parseState, shiftMonth, sum } from './data.js';

const KEY = 'keuangan-v2';
const PRIVACY_KEY = 'keuangan-sembunyi';
const WELCOME_KEY = 'nabungggg-mulai';

// Ikon dan warna tetap per kategori; semua warna cukup kontras untuk ikon putih.
const LOOKS = {
  'Makan & minum': ['food', '#d97706'], Transportasi: ['car', '#2563eb'], Belanja: ['bag', '#059669'], Tagihan: ['bill', '#0e7490'],
  'Tempat tinggal': ['home', '#7c3aed'], Kesehatan: ['health', '#be185d'], Hiburan: ['play', '#6366f1'], Cicilan: ['card', '#dc2626'],
  Gaji: ['work', '#047857'], Usaha: ['work', '#047857'], Bonus: ['gift', '#047857'], Hadiah: ['gift', '#047857'], Transfer: ['swap', '#1e293b'],
};
const GOAL_LOOKS = [
  [/darurat/i, 'shield', '#d1fae5', '#047857'], [/libur|wisata|umroh|haji|travel/i, 'plane', '#e0f2fe', '#0369a1'],
  [/laptop|hp|komputer|gadget/i, 'laptop', '#e0e7ff', '#4338ca'], [/rumah|dp|kontrak/i, 'home', '#fef3c7', '#a16207'],
  [/didik|sekolah|kuliah|kursus/i, 'school', '#f3e8ff', '#7e22ce'], [/motor|mobil|kendara/i, 'car', '#e2e8f0', '#334155'], [/./, 'star', '#d1fae5', '#047857'],
];
const SUGGESTED = [
  { name: 'Dana Darurat', target: 15000000, text: 'Cadangan untuk kebutuhan mendadak.' },
  { name: 'Dana Pendidikan', target: 50000000, text: 'Biaya kursus atau sekolah lanjutan.' },
  { name: 'Servis Kendaraan', target: 6000000, text: 'Pajak dan perawatan rutin tahunan.' },
];
const SCREENS = {
  sambutan: ['Sambutan', 'sparkles', ''], beranda: ['Beranda', 'home', 'Dashboard'], analitik: ['Analitik', 'chart', 'Pengeluaran'],
  transaksi: ['Transaksi', 'swap', 'Riwayat'], anggaran: ['Anggaran', 'pie', 'Batas bulanan'], tabungan: ['Tabungan', 'piggy', 'Target & investasi'],
  rekening: ['Rekening', 'wallet', 'Saldo'], profil: ['Profil', 'user', 'Pengaturan'],
};
const BOTTOM = ['beranda', 'analitik', 'anggaran', 'tabungan', 'profil'];

const $ = id => document.getElementById(id);

// Template HTML: setiap nilai di-escape, kecuali hasil html`` sendiri.
class Html { constructor(text) { this.text = text; } }
const escape = v => v instanceof Html ? v.text
  : Array.isArray(v) ? v.map(escape).join('')
    : v == null || v === false ? ''
      : String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const html = (strings, ...values) => new Html(strings.reduce((out, s, i) => out + escape(values[i - 1]) + s));
const icon = name => html`<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;

const rupiah = n => 'Rp ' + n.toLocaleString('id-ID').replace('-', '−');
const money = n => prefs.hidden ? 'Rp ••••••' : rupiah(n);
const compact = n => n.toLocaleString('id-ID', { notation: 'compact' });
const percent = n => n.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%';
const formatDate = (date, options) => new Date(date + 'T00:00').toLocaleDateString('id-ID', options);
const formatMonth = m => formatDate(m + '-01', { month: 'long', year: 'numeric' });
const moneyText = n => n ? n.toLocaleString('id-ID') : '';
const signed = n => (n > 0 ? '+' : '') + rupiah(n);

let state;
let month = isoDate().slice(0, 7);
let page;
const prefs = { hidden: false };
const ui = { range: 'month', period: null, filter: '', search: '', savings: 'goals', goals: 'mine', invest: 'ALL' };

function load() {
  try {
    prefs.hidden = localStorage.getItem(PRIVACY_KEY) === '1';
    const text = localStorage.getItem(KEY);
    state = text ? parseState(text) : emptyState();
  } catch (e) {
    // Berhenti di sini agar data yang rusak tidak tertimpa.
    document.body.textContent = 'Data tersimpan tidak bisa dibaca dan tidak diubah: ' + e.message;
    throw e;
  }
}
function save(changes, message = 'Berhasil disimpan') {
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
let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2400);
}
const upsert = (list, item) => list.some(x => x.id === item.id) ? list.map(x => x.id === item.id ? item : x) : [...list, item];
const newId = () => Date.now() + '-' + Math.random();
const newestFirst = list => [...list].reverse().sort((a, b) => b.date.localeCompare(a.date));
const accountName = id => state.accounts.find(a => a.id === id).name;
const totalBalance = () => [...balances(state).values()].reduce((a, b) => a + b, 0);
const total = (list, key) => list.reduce((n, item) => n + item[key], 0);

/* ---------- Bagian yang dipakai beberapa layar ---------- */

const tile = (name, background, color = '#fff') => html`<span class="tile" style="background:${background};color:${color}">${icon(name)}</span>`;
const categoryTile = name => tile(...(LOOKS[name] ?? ['dots', '#64748b']));
const colorOf = name => LOOKS[name]?.[1] ?? '#64748b';
const meter = (ratio, className, color) => html`<span class="meter"><i class="${className}" style="width:${Math.min(ratio, 1) * 100}%${color ? ';background:' + color : ''}"></i></span>`;
const bar = (title, right, back = 'beranda') => html`<div class="bar">
  ${back ? html`<a class="round" href="#${back}" aria-label="Kembali">${icon('back')}</a>` : html`<span></span>`}<h1>${title}</h1>${right ?? html`<span></span>`}</div>`;
const segments = (action, current, options, className = '') => html`<div class="segments ${className}">${Object.entries(options).map(([id, label]) =>
  html`<button data-do="${action}" data-id="${id}" aria-pressed="${id === current}">${label}</button>`)}</div>`;
const chips = (action, current, options, className = '') => html`<div class="chips">${Object.entries(options).map(([id, label]) =>
  html`<button class="chip ${className}" data-do="${action}" data-id="${id}" aria-pressed="${id === current}">${label}</button>`)}</div>`;
const monthPicker = () => html`<div class="months"><button data-do="month" data-id="-1" aria-label="Bulan sebelumnya">${icon('left')}</button>
  <span aria-live="polite">${formatMonth(month)}</span><button data-do="month" data-id="1" aria-label="Bulan berikutnya">${icon('right')}</button></div>`;

function transactionRow(t) {
  const name = t.type === 'transfer' ? 'Transfer' : t.category;
  const place = accountName(t.account) + (t.type === 'transfer' ? ' ke ' + accountName(t.to) : '');
  const day = formatDate(t.date, { day: 'numeric', month: 'short' });
  return html`<li><button class="item" data-do="transaction" data-id="${t.id}">${categoryTile(name)}
    <span class="body"><strong class="name">${t.note || name}</strong><span class="muted sub">${day} • ${t.note ? name + ' • ' : ''}${place}</span></span>
    <span class="amount ${t.type}">${{ in: '+ ', out: '- ', transfer: '' }[t.type]}${rupiah(t.amount)}</span></button></li>`;
}
function healthText(score) {
  if (score === null) return ['Belum ada data', 'Catat transaksi bulan ini untuk melihat skor.'];
  if (score >= 85) return ['Sangat Baik', 'Pertahankan! Sisa pemasukan Anda sehat.'];
  if (score >= 70) return ['Baik', 'Sudah baik, tinggal sedikit lagi.'];
  return ['Perlu Perhatian', 'Sisa pemasukan tipis atau ada anggaran yang terlewati.'];
}
function budgetTotals() {
  const spent = new Map(byCategory(inMonth(state.transactions, month)));
  const names = Object.keys(state.budgets);
  return { spent, names, limit: names.reduce((n, name) => n + state.budgets[name], 0), used: names.reduce((n, name) => n + (spent.get(name) ?? 0), 0) };
}

/* ---------- Layar ---------- */

const views = {
  sambutan: () => html`<div class="welcome enter">
    <div class="logo"><img src="icon-192.png" alt="" width="36" height="36">Nabungggg</div>
    <h1>Kendalikan<br>Keuangan Anda</h1>
    <p>Belanja cerdas, menabung terarah, dan raih target finansial Anda lebih cepat.</p>
    <div class="art"><img src="sambutan.jpg" alt=""></div>
    <button class="wide solid" data-do="start">Mulai Sekarang ${icon('next')}</button>
    <p class="restore">Sudah punya cadangan? <button data-do="import">Pulihkan</button></p>
  </div>`,

  beranda() {
    const now = isoDate().slice(0, 7), items = inMonth(state.transactions, now), net = sum(items, 'in') - sum(items, 'out');
    const hour = new Date().getHours(), score = healthScore(state, now);
    const greeting = hour < 4 ? 'Malam' : hour < 11 ? 'Pagi' : hour < 15 ? 'Siang' : hour < 18 ? 'Sore' : 'Malam';
    const recent = newestFirst(state.transactions).slice(0, 4);
    return html`
      <div class="hello"><div><p>Selamat ${greeting},</p><h1>${state.profile.name || 'Teman Nabung'} 👋</h1></div>${avatar()}</div>
      <div class="card">
        <div class="between"><div><p class="muted">Total Saldo</p>
          <span class="figure">${money(totalBalance())}</span>
          <button class="eye" data-do="privacy" aria-label="${prefs.hidden ? 'Tampilkan' : 'Sembunyikan'} saldo">${icon(prefs.hidden ? 'eye-off' : 'eye')}</button></div>
          <span class="sim" aria-hidden="true"></span></div>
        <span class="glass">${prefs.hidden ? money(0) : signed(net)} bulan ini</span>
        <div class="between card-foot"><span>${state.accounts.length} rekening</span><strong>NABUNGGGG</strong></div>
      </div>
      <div class="actions">
        <button data-do="add" data-id="out"><span>${icon('send')}</span>Keluar</button>
        <button data-do="add" data-id="in"><span>${icon('download')}</span>Masuk</button>
        <button data-do="add" data-id="bill"><span>${icon('bill')}</span>Tagihan</button>
        <button data-do="invest"><span>${icon('trend')}</span>Investasi</button>
      </div>
      <div class="banner">${tile('shield', '#fff', '#0b6b94')}<div><strong>Kesehatan Keuangan: ${score === null ? '–' : score + '%'}</strong><p>${healthText(score)[1]}</p></div><a class="link" href="#anggaran">Cek</a></div>
      <section class="section"><div class="between"><h2>Transaksi Terbaru</h2><a class="link" href="#transaksi">Lihat Semua ${icon('next')}</a></div>
        ${recent.length ? html`<ul class="list">${recent.map(transactionRow)}</ul>` : html`<p class="empty">Belum ada transaksi. Tekan Keluar atau Masuk untuk mulai mencatat.</p>`}</section>`;
  },

  analitik() {
    const data = analytics(state.transactions, ui.range, isoDate(), ui.period);
    const highest = Math.max(...data.bars.map(b => b.total)), unit = 10 ** Math.floor(Math.log10(Math.max(highest, 100000)));
    const top = [1, 2, 4, 6, 8, 10].find(n => n * unit >= highest) * unit;
    const label = key => ui.range === 'week' ? formatDate(key, { weekday: 'short' }) : ui.range === 'month' ? formatDate(key + '-01', { month: 'short' }) : key;
    const change = data.previous ? (data.total - data.previous) / data.previous * 100 : null;
    const before = { week: 'minggu lalu', month: 'bulan sebelumnya', year: 'tahun sebelumnya' }[ui.range];
    const period = ui.range === 'week' ? 'minggu ini' : ui.range === 'month' ? formatMonth(data.selected) : data.selected;
    return html`${bar('Analitik Pengeluaran', html`<a class="round" href="#transaksi" aria-label="Lihat transaksi">${icon('swap')}</a>`)}
      ${segments('range', ui.range, { week: 'Minggu', month: 'Bulan', year: 'Tahun' })}
      <section class="panel"><p class="muted">Total Pengeluaran ${period}</p>
        <div class="between"><span class="figure">${money(data.total)}</span></div>
        <span class="pill ${change > 0 && 'warn'}">${change === null ? 'Belum ada pembanding' : `${change > 0 ? '+' : ''}${percent(change)} dari ${before}`}</span>
        <div class="plot"><div class="grid" aria-hidden="true">${[0, .5, 1].map(part => html`<div style="bottom:${part * 100}%"><span>${compact(top * part)}</span></div>`)}</div>
          <div class="bars">${data.bars.map(b => {
            const on = ui.range === 'week' ? b.total > 0 && b.total === highest : b.key === data.selected;
            return html`<button class="column ${on && 'on'}" data-do="period" data-id="${b.key}" aria-label="${label(b.key)}: ${rupiah(b.total)}">
              <i style="height:${b.total / top * 100}%"></i><span>${label(b.key)}</span><b class="tip">${rupiah(b.total)}</b></button>`;
          })}</div></div></section>
      <section class="section"><div class="between"><h2>Kategori Pengeluaran Teratas</h2><a class="link" href="#anggaran">Anggaran ${icon('next')}</a></div>
        ${data.total ? html`<ul class="list">${byCategory(data.items).map(([name, amount]) => html`<li class="item">${categoryTile(name)}<div class="body">
          <div class="between"><strong>${name}</strong><span class="amount">${rupiah(amount)}</span></div>
          <div class="measure">${meter(amount / data.total, '', colorOf(name))}${Math.round(amount / data.total * 100)}%</div></div></li>`)}</ul>`
          : html`<p class="empty">Belum ada pengeluaran di periode ini.</p>`}</section>`;
  },

  transaksi: () => html`${bar('Transaksi', html`<button class="round solid" data-do="add" aria-label="Tambah transaksi">${icon('plus')}</button>`)}
    <div class="search">${icon('search')}<input id="search" type="search" value="${ui.search}" placeholder="Cari di semua bulan..." aria-label="Cari transaksi di semua bulan"></div>
    ${chips('filter', ui.filter, { '': 'Semua', in: 'Pemasukan', out: 'Pengeluaran', transfer: 'Transfer' })}
    <div id="found" class="section">${foundTransactions()}</div>`,

  anggaran() {
    const { spent, names, limit, used } = budgetTotals(), items = inMonth(state.transactions, month), expense = sum(items, 'out');
    const ratio = limit ? used / limit : 0;
    const ranked = byCategory(items).filter(([name]) => name !== 'Lainnya').slice(0, 5);
    const rest = expense - ranked.reduce((n, [, amount]) => n + amount, 0);
    const slices = rest ? [...ranked, ['Lainnya', rest]] : ranked;
    let offset = 0;
    const tip = !limit ? 'Atur batas untuk kategori yang paling sering dipakai, lalu pantau sisanya di sini.'
      : ratio > 1 ? 'Pengeluaran sudah melewati anggaran. Tahan dulu belanja yang tidak mendesak bulan ini.'
        : ratio > .7 ? 'Pengeluaran mendekati batas anggaran. Kurangi jajan yang tidak perlu supaya tetap aman.'
          : 'Kerja bagus! Pengeluaran masih di bawah 70% anggaran. Sisanya bisa Anda sisihkan ke target tabungan.';
    return html`${bar('Anggaran', html`<a class="round" href="#analitik" aria-label="Lihat analitik">${icon('chart')}</a>`)}
      ${monthPicker()}
      <div class="card"><div class="between"><div><p class="muted">Anggaran Bulanan${names.length > 0 && ` (${names.length} kategori)`}</p><span class="figure">${limit ? rupiah(limit) : 'Belum diatur'}</span></div>
        <button class="glass" data-do="budgets">${limit ? 'Ubah' : 'Atur'}</button></div>
        <div class="progress"><i class="${ratio > .85 && 'high'}" style="width:${Math.min(ratio, 1) * 100}%"></i></div>
        <div class="between muted"><span>${rupiah(used)} terpakai${limit > 0 && ` (${Math.round(ratio * 100)}%)`}</span><span>${used > limit ? 'Lewat ' + rupiah(used - limit) : 'Sisa ' + rupiah(limit - used)}</span></div></div>
      <section class="panel"><h2>Rincian Pengeluaran</h2>${expense ? html`<div class="donut"><div class="ring">
        <svg viewBox="0 0 40 40" aria-hidden="true">${slices.map(([name, amount]) => {
          const share = amount / expense * 100, gap = slices.length > 1 ? Math.min(.8, share / 2) : 0;
          const part = html`<circle cx="20" cy="20" r="15.9155" fill="none" stroke="${colorOf(name)}" stroke-width="5.5" stroke-dasharray="${share - gap} ${100 - share + gap}" stroke-dashoffset="${-offset}"/>`;
          offset += share;
          return part;
        })}</svg><div><strong>Rp ${compact(expense)}</strong><span class="muted">terpakai</span></div></div>
        <ul class="legend">${slices.map(([name, amount]) => html`<li><i style="background:${colorOf(name)}"></i><span>${name}</span><b>${Math.round(amount / expense * 100)}%</b></li>`)}</ul></div>`
        : html`<p class="muted">Belum ada pengeluaran di bulan ini.</p>`}</section>
      <section class="section" id="budgets"><h2>Batas per Kategori</h2><ul class="list">${CATEGORIES.out.map(name => {
        const amount = spent.get(name) ?? 0, max = state.budgets[name], status = max && budgetStatus(amount, max);
        const text = max && { ok: `Sisa ${rupiah(max - amount)}`, near: `Hampir habis, sisa ${rupiah(max - amount)}`, over: `Lewat ${rupiah(amount - max)}` }[status];
        return html`<li><button class="item" data-do="budget" data-id="${name}">${categoryTile(name)}<span class="body">
          <span class="between"><strong>${name}</strong><span class="amount">${rupiah(amount)}</span></span>
          ${max ? html`<span class="measure">${meter(amount / max, status)}${Math.round(amount / max * 100)}%</span><span class="muted ${status}">${text}</span>` : html`<span class="muted">Belum ada batas</span>`}
        </span></button></li>`;
      })}</ul></section>
      <div class="banner">${tile('bulb', '#fff', '#0b6b94')}<div><strong>Tips Keuangan</strong><p>${tip}</p></div></div>`;
  },

  tabungan() {
    const saved = total(state.goals, 'saved'), invested = total(state.investments, 'value'), goals = ui.savings === 'goals';
    return html`${bar('Tabungan', html`<button class="round" data-do="${goals ? 'goal' : 'investment'}" aria-label="Tambah ${goals ? 'target' : 'investasi'}">${icon('plus')}</button>`)}
      <div class="card"><p class="muted">Total Dana Tabungan & Investasi</p><span class="figure">${money(saved + invested)}</span>
        <div class="split"><div><span class="muted">Tabungan</span><strong>${money(saved)}</strong></div><div><span class="muted">Investasi</span><strong>${money(invested)}</strong></div></div></div>
      ${segments('savings', ui.savings, { goals: html`${icon('piggy')}Tabungan`, invest: html`${icon('trend')}Investasi` })}
      ${goals ? goalsView(saved) : investmentsView(invested)}`;
  },

  rekening() {
    const all = balances(state);
    return html`${bar('Rekening', html`<button class="round solid" data-do="account" aria-label="Tambah rekening">${icon('plus')}</button>`, 'profil')}
      <div class="card"><p class="muted">Total Saldo</p><span class="figure">${money(totalBalance())}</span></div>
      <ul class="list">${state.accounts.map(a => html`<li><button class="item" data-do="account" data-id="${a.id}">${tile('wallet', '#d6eef8', '#0b6b94')}
        <span class="body"><strong class="name">${a.name}</strong><span class="muted sub">Saldo awal ${money(a.opening)}</span></span><span class="amount">${money(all.get(a.id))}</span></button></li>`)}</ul>`;
  },

  profil() {
    const score = healthScore(state, isoDate().slice(0, 7)), [title, text] = healthText(score), length = 2 * Math.PI * 26;
    return html`${bar('Profil', html`<button class="round" data-do="profile" aria-label="Ubah profil">${icon('pencil')}</button>`, null)}
      <div class="between" style="justify-content:flex-start;gap:16px">${avatar('large')}<div><strong style="font-size:18px">${state.profile.name || 'Teman Nabung'}</strong><p class="muted">Data tersimpan di perangkat ini</p></div></div>
      <div class="card between"><div><p class="muted">Kesehatan Keuangan</p><strong style="font-size:20px">${title}</strong><p class="muted">${text}</p></div>
        <div class="gauge"><svg viewBox="0 0 64 64" aria-hidden="true" style="stroke-width:5"><circle cx="32" cy="32" r="26" stroke="rgb(255 255 255 / .75)"/>
          ${score > 0 && html`<circle cx="32" cy="32" r="26" stroke="#85440f" stroke-dasharray="${length * score / 100} ${length}"/>`}</svg>${score === null ? '–' : score + '%'}</div></div>
      <div class="menu">
        <button data-do="profile">${icon('user')}<span>Informasi Pribadi</span>${icon('right')}</button>
        <a href="#rekening">${icon('wallet')}<span>Rekening Saya</span>${icon('right')}</a>
        <button data-do="privacy" role="switch" aria-checked="${prefs.hidden}">${icon('eye-off')}<span>Sembunyikan Saldo</span><i class="switch"></i></button>
        <button data-do="export">${icon('download')}<span>Unduh Cadangan</span>${icon('right')}</button>
        <button data-do="import">${icon('upload')}<span>Pulihkan Cadangan</span>${icon('right')}</button>
      </div>
      <div class="banner">${tile('info', '#fff', '#0b6b94')}<div><strong>Cara skor dihitung</strong><p>Skor penuh kalau Anda menyisakan minimal 20% pemasukan bulan ini. Kalau ada anggaran, 40% skor berasal dari kategori yang tidak lewat batas.</p></div></div>
      <a class="wide soft" href="#sambutan" style="text-decoration:none">${icon('logout')}Lihat Layar Sambutan</a>`;
  },
};

const avatar = (className = '') => html`<a class="avatar ${className}" href="#profil" aria-label="Profil">${[...(state.profile.name || 'N')][0].toUpperCase()}</a>`;

function foundTransactions() {
  const query = ui.search.trim().toLowerCase();
  const items = newestFirst(query ? state.transactions : inMonth(state.transactions, month)).filter(t =>
    (!ui.filter || t.type === ui.filter)
    && (!query || [t.category ?? 'Transfer', t.note, accountName(t.account), t.to ? accountName(t.to) : '', String(t.amount), rupiah(t.amount)]
      .some(text => text.toLowerCase().includes(query))));
  const days = new Map(), today = isoDate();
  for (const t of items) days.set(t.date, [...(days.get(t.date) ?? []), t]);
  const dayName = date => date === today ? 'Hari Ini' : date === addDays(today, -1) ? 'Kemarin' : formatDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return html`${!query && monthPicker()}${[...days].map(([date, list]) => html`<div><p class="day">${dayName(date)}</p><ul class="list">${list.map(transactionRow)}</ul></div>`)}
    ${!items.length && html`<p class="empty">${query || ui.filter ? 'Transaksi tidak ditemukan. Coba ubah kata kunci atau filter.' : 'Belum ada transaksi di bulan ini.'}</p>`}`;
}

function goalsView(saved) {
  const look = name => GOAL_LOOKS.find(([pattern]) => pattern.test(name)), free = totalBalance() - saved;
  return html`<div class="photo"><img src="gunung.jpg" alt=""><div><h2>Bangun Masa<br>Depanmu</h2><p>Tetapkan target, pantau progres, dan wujudkan impian.</p></div></div>
    ${chips('goals', ui.goals, { mine: 'Target Saya', suggested: 'Rekomendasi' }, 'soft')}
    ${ui.goals === 'suggested' ? html`<ul class="list">${SUGGESTED.map((g, i) => html`<li class="item">${tile(look(g.name)[1], look(g.name)[2], look(g.name)[3])}
      <div class="body"><strong>${g.name}</strong><p class="muted">${g.text}</p><p class="muted up">Contoh target ${rupiah(g.target)}</p></div>
      <button class="chip soft" aria-pressed="true" data-do="suggested" data-id="${i}">+ Pakai</button></li>`)}</ul>`
      : html`<ul class="list">${state.goals.map(g => {
        const [, name, background, color] = look(g.name), ratio = g.saved / g.target;
        return html`<li><button class="item" data-do="goal" data-id="${g.id}">${tile(name, background, color)}<span class="body">
          <span class="between"><strong class="name">${g.name}</strong>${icon('right')}</span><span class="muted">${money(g.saved)} / ${money(g.target)}</span>
          <span class="measure">${meter(ratio, '', color)}${Math.floor(ratio * 100)}%</span></span></button></li>`;
      })}</ul>
      ${!state.goals.length && html`<p class="empty">Belum ada target. Tekan + atau pilih dari Rekomendasi.</p>`}
      <p class="muted">Target menandai bagian saldo yang Anda sisihkan, tanpa mengubah saldo rekening. ${free < 0 ? 'Jumlah target melebihi saldo sebesar ' + money(-free) : 'Saldo yang belum disisihkan: ' + money(free)}.</p>`}`;
}

function investmentsView(value) {
  const cost = total(state.investments, 'cost'), gain = value - cost;
  const days = { '1M': 30, '3M': 91, '6M': 182, '1Y': 365 }[ui.invest];
  const points = investmentSeries(state.investments, days ? addDays(isoDate(), -days) : '');
  return html`<section class="panel"><p class="muted">Total Nilai Investasi</p><span class="figure">${money(value)}</span>
      ${cost > 0 && html`<p class="${gain < 0 ? 'down' : 'up'}" style="font-weight:700;font-size:13px">${prefs.hidden ? money(0) : signed(gain)} (${percent(gain / cost * 100)}) dari modal</p>`}
      ${points.length > 1 ? lineChart(points) : html`<p class="muted" style="padding:22px 0 10px">Grafik muncul setelah nilai investasi dicatat di dua tanggal berbeda.</p>`}
      ${segments('invest-range', ui.invest, { '1M': '1B', '3M': '3B', '6M': '6B', '1Y': '1T', ALL: 'Semua' }, 'small')}</section>
    <section class="section"><h2>Portofolio Anda</h2>
      ${state.investments.length ? html`<ul class="list">${state.investments.map(i => {
        const change = (i.value - i.cost) / i.cost * 100;
        return html`<li><button class="item" data-do="investment" data-id="${i.id}">${tile('trend', '#d6eef8', '#0b6b94')}<span class="body"><strong class="name">${i.name}</strong><span class="muted sub">Modal ${money(i.cost)}</span></span>
          <span class="end"><strong class="num">${money(i.value)}</strong><br><span class="muted ${change < 0 ? 'down' : 'up'}">${change > 0 ? '+' : ''}${percent(change)}</span></span></button></li>`;
      })}</ul>` : html`<p class="empty">Belum ada investasi yang dicatat.</p>`}</section>
    <button class="wide solid" data-do="investment">${icon('plus')}Catat Investasi</button>
    <p class="muted">Nilai investasi Anda isi sendiri dan tidak termasuk dalam total saldo.</p>`;
}

function lineChart(points) {
  const time = p => new Date(p.date).getTime(), first = time(points[0]), span = time(points.at(-1)) - first;
  const values = points.map(p => p.value), low = Math.min(...values), room = Math.max(...values) - low || 1;
  const at = points.map(p => [8 + (time(p) - first) / span * 304, 112 - (p.value - low) / room * 96]);
  const path = at.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  const day = p => formatDate(p.date, { day: 'numeric', month: 'short', year: '2-digit' });
  return html`<svg class="line" viewBox="0 0 320 140" role="img" aria-label="Nilai investasi dari ${day(points[0])} sampai ${day(points.at(-1))}">
    <defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f94c2" stop-opacity=".28"/><stop offset="1" stop-color="#2f94c2" stop-opacity="0"/></linearGradient></defs>
    <path d="${path}L312 122L8 122Z" fill="url(#fade)" stroke="none"/><path d="${path}" stroke="#2389b8"/>
    ${at.map(([x, y], i) => html`<circle cx="${x}" cy="${y}" r="4" fill="#85440f" stroke="#fff"/><circle cx="${x}" cy="${y}" r="13" fill="transparent" stroke="none"><title>${day(points[i])}: ${money(values[i])}</title></circle>`)}
    <g fill="#655a50" stroke="none" font-size="12"><text x="0" y="138">${day(points[0])}</text><text x="320" y="138" text-anchor="end">${day(points.at(-1))}</text></g></svg>`;
}

/* ---------- Menggambar layar ---------- */

function render() {
  const hash = location.hash.slice(1), fallback = localStorage.getItem(WELCOME_KEY) || state.transactions.length ? 'beranda' : 'sambutan';
  const next = Object.hasOwn(SCREENS, hash) ? hash : fallback, moved = next !== page;
  page = next;
  const view = views[page]();
  $('screen').innerHTML = page === 'sambutan' ? view.text : html`<div class="view ${moved && 'enter'}">${view}</div>`.text;
  if (moved) $('screen').scrollTop = 0;
  const link = (id, content) => html`<a href="#${id}" ${new Html(id === page || (id === 'profil' && page === 'rekening' && content instanceof Html) ? 'aria-current="page"' : '')}>${content}</a>`;
  $('bottom-nav').hidden = page === 'sambutan';
  $('bottom-nav').innerHTML = html`${BOTTOM.map(id => link(id, html`<span>${icon(SCREENS[id][1])}</span>${SCREENS[id][0]}`))}`.text;
  $('rail-nav').innerHTML = html`${Object.entries(SCREENS).map(([id, [name, symbol, note]]) =>
    html`<a href="#${id}" ${new Html(id === page ? 'aria-current="page"' : '')}>${icon(symbol)}${name}<small>${note}</small></a>`)}`.text;

  const now = isoDate().slice(0, 7), score = healthScore(state, now), limit = Object.values(state.budgets).reduce((a, b) => a + b, 0);
  $('summary').innerHTML = html`${[
    ['Total Saldo', money(totalBalance())], ['Pengeluaran Bulan Ini', money(sum(inMonth(state.transactions, now), 'out'))],
    ['Batas Anggaran', limit ? rupiah(limit) : 'Belum diatur'], ['Tabungan', money(total(state.goals, 'saved'))],
    ['Investasi', money(total(state.investments, 'value'))], ['Skor Kesehatan', score === null ? '–' : score + '%'],
  ].map(([name, value]) => html`<div><dt>${name}</dt><dd>${value}</dd></div>`)}`.text;
  $('top-privacy').innerHTML = html`${icon(prefs.hidden ? 'eye-off' : 'eye')}${prefs.hidden ? 'Tampilkan' : 'Sembunyikan'} Saldo`.text;
}
function go(id) {
  if (location.hash === '#' + id) render();
  else location.hash = id;
}

/* ---------- Dialog ---------- */

const fields = id => $(id).querySelector('form').elements;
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
function filled(input) {
  if (input.value.trim()) return input.value.trim();
  alert('Isi namanya dulu.');
  return '';
}

function editTransaction(t, { type = 'out', category } = {}) {
  const f = fields('transaction-dialog');
  for (const select of [f.account, f.to]) select.replaceChildren(...state.accounts.map(a => new Option(a.name, a.id)));
  f.type.value = t?.type ?? type;
  f.amount.value = moneyText(t?.amount);
  f.account.value = t?.account ?? state.transactions.at(-1)?.account ?? state.accounts[0].id;
  f.to.value = t?.to ?? (state.accounts.find(a => a.id !== f.account.value) ?? state.accounts[0]).id;
  f.date.value = t?.date ?? isoDate();
  f.note.value = t?.note ?? '';
  updateType(t?.category ?? category);
  openDialog('transaction-dialog', t ? 'Ubah Transaksi' : 'Catat Transaksi Baru', {
    onSave() {
      const kind = f.type.value;
      if (kind === 'transfer' && f.account.value === f.to.value) {
        alert(state.accounts.length < 2 ? 'Transfer butuh dua rekening. Tambah rekening dulu di menu Profil, Rekening Saya.' : 'Pilih rekening tujuan yang berbeda.');
        return false;
      }
      const next = {
        id: t?.id ?? newId(), type: kind, amount: parseAmount(f.amount.value), account: f.account.value, date: f.date.value, note: f.note.value.trim(),
        ...(kind === 'transfer' ? { to: f.to.value } : { category: f.category.value }),
      };
      const previous = month;
      month = next.date.slice(0, 7);
      if (save({ transactions: upsert(state.transactions, next) }, `${{ in: 'Pemasukan', out: 'Pengeluaran', transfer: 'Transfer' }[kind]} ${rupiah(next.amount)} dicatat`)) return true;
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
  openDialog('account-dialog', a ? 'Ubah Rekening' : 'Tambah Rekening', {
    onSave() {
      const name = filled(f.name);
      return name && save({ accounts: upsert(state.accounts, { id: a?.id ?? newId(), name, opening: parseAmount(f.opening.value) }) });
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
    onSave() {
      const { [name]: _, ...budgets } = state.budgets, limit = parseAmount(f.limit.value);
      return save({ budgets: limit ? { ...budgets, [name]: limit } : budgets });
    },
  });
}

function editGoal(g, suggestion) {
  const f = fields('goal-dialog');
  f.name.value = (g ?? suggestion)?.name ?? '';
  f.target.value = moneyText((g ?? suggestion)?.target);
  f.saved.value = moneyText(g?.saved);
  openDialog('goal-dialog', g ? 'Tambah Dana atau Ubah Target' : 'Buat Target Baru', {
    onSave() {
      const name = filled(f.name);
      if (name) ui.goals = 'mine';
      return name && save({ goals: upsert(state.goals, { id: g?.id ?? newId(), name, target: parseAmount(f.target.value), saved: parseAmount(f.saved.value) }) });
    },
    onDelete: g && (() => confirm(`Hapus target ${g.name}?`) && save({ goals: state.goals.filter(x => x.id !== g.id) }, 'Target dihapus')),
  });
}

function editInvestment(i) {
  const f = fields('investment-dialog');
  f.name.value = i?.name ?? '';
  f.cost.value = moneyText(i?.cost);
  f.value.value = i ? i.value.toLocaleString('id-ID') : '';
  openDialog('investment-dialog', i ? 'Perbarui Investasi' : 'Catat Investasi', {
    onSave() {
      const name = filled(f.name), value = parseAmount(f.value.value), date = isoDate();
      const history = [...(i?.history ?? []).filter(p => p.date !== date), { date, value }];
      return name && save({ investments: upsert(state.investments, { id: i?.id ?? newId(), name, cost: parseAmount(f.cost.value), value, history }) });
    },
    onDelete: i && (() => confirm(`Hapus investasi ${i.name} beserta riwayat nilainya?`) && save({ investments: state.investments.filter(x => x.id !== i.id) }, 'Investasi dihapus')),
  });
}

function editProfile() {
  const f = fields('profile-dialog');
  f.name.value = state.profile.name;
  openDialog('profile-dialog', 'Informasi Pribadi', { onSave: () => save({ profile: { name: f.name.value.trim() } }) });
}

/* ---------- Cadangan ---------- */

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
  const url = URL.createObjectURL(file), a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
async function importData(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const next = parseState(await file.text());
    if (confirm(`Ganti ${state.transactions.length} transaksi saat ini dengan ${next.transactions.length} transaksi dari cadangan? Semua data lain juga diganti.`)
      && save(next, 'Cadangan dipulihkan') && page === 'sambutan') actions.start();
  } catch (err) {
    alert('File cadangan tidak bisa dipakai: ' + err.message);
  }
  e.target.value = '';
}

/* ---------- Tombol ---------- */

const find = (list, id) => list.find(item => item.id === id);
const choose = (name, value) => { ui[name] = value; render(); };
const actions = {
  start() { localStorage.setItem(WELCOME_KEY, '1'); go('beranda'); },
  add: id => editTransaction(undefined, id === 'bill' ? { category: 'Tagihan' } : { type: id }),
  transaction: id => editTransaction(find(state.transactions, id)),
  account: id => editAccount(find(state.accounts, id)),
  budget: editBudget,
  budgets: () => $('budgets').scrollIntoView({ behavior: 'smooth' }),
  goal: id => editGoal(find(state.goals, id)),
  suggested: id => editGoal(undefined, SUGGESTED[id]),
  investment: id => editInvestment(find(state.investments, id)),
  invest() { ui.savings = 'invest'; go('tabungan'); },
  profile: editProfile,
  privacy() { prefs.hidden = !prefs.hidden; localStorage.setItem(PRIVACY_KEY, prefs.hidden ? '1' : '0'); render(); },
  month(step) { month = shiftMonth(month, Number(step)); render(); },
  range(id) { ui.period = null; choose('range', id); },
  period: id => choose('period', id),
  filter: id => choose('filter', id),
  savings: id => choose('savings', id),
  goals: id => choose('goals', id),
  'invest-range': id => choose('invest', id),
  export: exportData,
  import: () => $('file').click(),
};
document.addEventListener('click', e => {
  const button = e.target.closest('[data-do]');
  if (!button) return;
  const { do: name, id } = button.dataset;
  actions[name](id);
  // Layar digambar ulang: kembalikan fokus ke tombol yang sama.
  if (!button.isConnected) document.querySelector(`#screen [data-do="${name}"]${id === undefined ? '' : `[data-id="${CSS.escape(id)}"]`}`)?.focus({ preventScroll: true });
});
$('screen').addEventListener('input', e => {
  if (e.target.id !== 'search') return;
  ui.search = e.target.value;
  $('found').innerHTML = foundTransactions().text;
});
for (const input of document.querySelectorAll('.money')) {
  input.oninput = () => {
    const n = parseAmount(input.value), digits = /\d/.test(input.value);
    input.value = digits && (n || input.name === 'value') ? n.toLocaleString('id-ID') : '';
    input.setCustomValidity(Number.isSafeInteger(n) ? '' : 'Jumlah terlalu besar');
  };
}
for (const radio of document.querySelectorAll('[name=type]')) radio.onchange = () => updateType();
for (const button of document.querySelectorAll('[data-add]')) {
  button.onclick = () => {
    const input = fields('goal-dialog').saved;
    input.value = moneyText(parseAmount(input.value) + Number(button.dataset.add));
    input.oninput();
  };
}
$('file').onchange = importData;
addEventListener('hashchange', render);
// Tab lain mengubah data: muat ulang agar tab ini tidak menimpanya.
addEventListener('storage', () => { load(); render(); });

load();
render();
navigator.serviceWorker?.register('sw.js');
