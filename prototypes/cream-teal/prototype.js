// Throwaway visual prototype: one Doc Keeper home screen using the supplied cream/teal/orange style.
// Sample data and all changes live in memory and reset on reload.
const documents = [
  { id: 1, title: 'Passport', space: 'Personal', note: 'Ready when you need it', status: 'Up to date', icon: 'id', owner: 'You', expires: '14 May 2030' },
  { id: 2, title: 'Driving licence', space: 'Personal', note: 'Renewal coming up', status: 'Due soon', icon: 'id', owner: 'You', expires: '22 Jan 2027' },
  { id: 3, title: 'Home insurance', space: 'Home', note: 'Renewal coming up', status: 'Due soon', icon: 'home', owner: 'Household', expires: '18 Feb 2027' },
  { id: 4, title: 'Travel insurance', space: 'Travel', note: 'Ready when you need it', status: 'Up to date', icon: 'file', owner: 'Family', expires: '30 Nov 2027' },
  { id: 5, title: 'Birth certificate', space: 'Family', note: 'Ready when you need it', status: 'Up to date', icon: 'file', owner: 'Maya', expires: 'No expiry' },
];

const state = { tab: 'Home', space: 'All', searchOpen: false, query: '', selected: null, toast: '' };
const app = document.getElementById('app');
const icon = (name, className = '') => `<svg class="icon ${className}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function summary() {
  const due = documents.filter((item) => item.status === 'Due soon').length;
  const spaces = new Set(documents.map((item) => item.space)).size;
  return `<section class="summary" aria-label="Library summary">
    <div class="summary-top"><div><p class="summary-label">In your private library</p><p class="summary-number">${documents.length} <span>documents</span></p></div>${icon('shield', 'summary-icon')}</div>
    <div class="summary-pills"><div class="summary-pill"><strong>${spaces} spaces</strong><small>Everything organised</small></div><div class="summary-pill urgent"><strong>${due} due soon</strong><small>Keep an eye on these</small></div></div>
  </section>`;
}

function chips() {
  return `<div class="chips" aria-label="Filter by space">${['All', 'Personal', 'Family', 'Home', 'Travel'].map((space) => `<button class="chip" data-space="${space}" aria-pressed="${state.space === space}">${space}</button>`).join('')}</div>`;
}

function rows() {
  const filtered = documents.filter((item) => (state.space === 'All' || item.space === state.space) && (`${item.title} ${item.space} ${item.owner}`).toLowerCase().includes(state.query.toLowerCase()));
  if (!filtered.length) return '<p class="empty">No documents match. Try another space or search.</p>';
  return filtered.map((item) => `<button class="document-row" data-open="${item.id}" aria-label="Open ${escapeHtml(item.title)}">
    <span class="icon-tile">${icon(item.icon)}</span>
    <span class="row-body"><span class="row-title">${escapeHtml(item.title)}</span><span class="row-meta">${escapeHtml(item.space)} · <strong class="${item.status === 'Due soon' ? 'due' : ''}">${escapeHtml(item.note)}</strong></span></span>
    <span class="row-end"><small>${item.status === 'Due soon' ? 'renewal' : 'status'}</small><strong class="${item.status === 'Due soon' ? 'due' : ''}">${escapeHtml(item.status)}</strong></span>
  </button>`).join('');
}

function navigation() {
  const tabs = [{ label: 'Home', icon: 'home' }, { label: 'Documents', icon: 'file' }, { label: 'Spaces', icon: 'grid' }, { label: 'People', icon: 'user' }];
  return `<nav class="bottom-nav" aria-label="Main navigation"><div class="tab-bar">${tabs.map(({ label, icon: name }) => `<button class="tab" data-tab="${label}" ${state.tab === label ? 'aria-current="page"' : ''}>${icon(name)}<span>${label}</span></button>`).join('')}</div><button class="fab" data-add aria-label="Add a sample document">${icon('plus')}</button></nav>`;
}

function home() {
  const title = state.tab === 'Home' ? 'Your essentials' : state.tab;
  const subtitle = state.tab === 'Home' ? 'Everything important, close at hand.' : state.tab === 'Documents' ? 'Find what you have saved.' : state.tab === 'Spaces' ? 'Documents grouped for everyday life.' : 'Keep everyone’s documents together.';
  const search = state.searchOpen ? `<input class="search" type="search" aria-label="Search documents" placeholder="Search documents" value="${escapeHtml(state.query)}">` : '';
  return `<div class="screen">
    <header class="topline"><div class="brand"><span class="brand-mark"><i></i><i></i><i></i><i></i><i></i></span><span>doc keeper</span></div><button class="round-button" data-search aria-label="${state.searchOpen ? 'Close search' : 'Search documents'}">${icon(state.searchOpen ? 'close' : 'search')}</button></header>
    <div class="intro"><h1>${title}</h1><p>${subtitle}</p></div>
    ${search}${state.tab === 'Home' ? summary() : ''}
    <section aria-label="Documents"><div class="section-heading"><h2>${state.tab === 'Home' ? 'Your documents' : state.tab === 'People' ? 'Family documents' : state.tab === 'Spaces' ? 'Browse spaces' : 'All documents'}</h2>${state.tab === 'Home' ? '<button class="text-button" data-tab="Documents">See all</button>' : ''}</div>${chips()}<div class="list">${rows()}</div></section>
  </div>${navigation()}${state.toast ? `<div class="toast" role="status">${escapeHtml(state.toast)}</div>` : ''}`;
}

function detail() {
  const item = documents.find((document) => document.id === state.selected);
  if (!item) { state.selected = null; return home(); }
  return `<div class="screen"><button class="detail-back" data-back>${icon('arrow')} Back to documents</button><div class="icon-tile detail-tile">${icon(item.icon)}</div><h1 class="detail-title">${escapeHtml(item.title)}</h1><p class="detail-meta">In ${escapeHtml(item.space)}</p><section class="detail-card" aria-label="Document details"><dl><div><dt>Status</dt><dd>${escapeHtml(item.status)}</dd></div><div><dt>Person</dt><dd>${escapeHtml(item.owner)}</dd></div><div><dt>Expires</dt><dd>${escapeHtml(item.expires)}</dd></div><div><dt>Space</dt><dd>${escapeHtml(item.space)}</dd></div></dl></section></div>${navigation()}`;
}

function render() { app.innerHTML = state.selected ? detail() : home(); }
function showToast(message) { state.toast = message; render(); clearTimeout(showToast.timer); showToast.timer = setTimeout(() => { state.toast = ''; render(); }, 2600); }

app.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.hasAttribute('data-add')) {
    documents.unshift({ id: Date.now(), title: 'New document', space: 'Personal', note: 'Ready when you need it', status: 'Up to date', icon: 'file', owner: 'You', expires: 'No expiry' });
    state.selected = null; state.tab = 'Home'; state.space = 'All'; state.query = '';
    showToast('New sample document added');
  } else if (button.hasAttribute('data-search')) {
    state.selected = null; state.searchOpen = !state.searchOpen; state.query = ''; render();
    if (state.searchOpen) app.querySelector('.search')?.focus();
  } else if (button.hasAttribute('data-space')) {
    state.space = button.dataset.space; render();
  } else if (button.hasAttribute('data-tab')) {
    state.tab = button.dataset.tab; state.selected = null; state.space = 'All'; state.query = ''; render();
  } else if (button.hasAttribute('data-open')) {
    state.selected = Number(button.dataset.open); render(); window.scrollTo(0, 0);
  } else if (button.hasAttribute('data-back')) {
    state.selected = null; render();
  }
});
app.addEventListener('input', (event) => { if (event.target.matches('.search')) { state.query = event.target.value; app.querySelector('.list').innerHTML = rows(); } });
render();
