const $ = (s) => document.querySelector(s);
const el = (t, txt, cls) => { const e = document.createElement(t); if (txt !== undefined) e.textContent = txt; if (cls) e.className = cls; return e; };
const show = (ok) => { $('#lg').hidden = ok; $('#db').hidden = !ok; };
let page = 1, timer;

async function api(path, opt = {}) {
  const r = await fetch('/api/admin' + path, { ...opt, headers: { 'x-requested-with': 'fetch', 'content-type': 'application/json' } });
  if (r.status === 401) { show(false); throw new Error('401'); }
  return r.json();
}

async function loadStats() {
  const d = await api('/stats');
  $('#tot').textContent = '(' + d.total + ')';
  $('#stats').replaceChildren(
    el('span', 'Adventistes : ' + (d.split.a || 0), 'chip'),
    el('span', 'Non adventistes : ' + (d.split.n || 0), 'chip'),
    el('span', 'Étude biblique : ' + (d.split.s || 0), 'chip'),
    ...d.days.slice(0, 7).map((x) => el('span', x.day + ' : ' + x.n, 'chip')),
    ...d.churches.slice(0, 5).map((x) => el('span', x.church + ' : ' + x.n, 'chip alt')),
  );
}

const statut = (r) => (r.is_adventist === 0 ? 'Non adventiste' + (r.gift ? ' · ' + r.gift : '') : r.church || '');

async function loadRows() {
  const d = await api('/registrations?page=' + page + '&q=' + encodeURIComponent($('#q').value));
  $('#rows').replaceChildren(...d.rows.map((r) => {
    const tr = el('tr');
    [r.number, r.last_name + ' ' + r.first_name, r.phone_norm || '—', statut(r), r.created_at].forEach((v) => tr.append(el('td', v)));
    const b = el('button', 'Supprimer', 'ghost del');
    b.onclick = async () => {
      if (!confirm('Supprimer ' + r.first_name + ' ' + r.last_name + ' ?')) return;
      await api('/registrations/' + r.id, { method: 'DELETE' });
      loadRows(); loadStats();
    };
    const td = el('td'); td.append(b); tr.append(td);
    return tr;
  }));
  const pages = Math.max(1, Math.ceil(d.total / d.pageSize));
  $('#pg').textContent = page + ' / ' + pages;
  $('#pv').disabled = page <= 1;
  $('#nx').disabled = page >= pages;
}

function start() { show(true); loadStats(); loadRows(); }

$('#lg').onsubmit = async (e) => {
  e.preventDefault();
  const r = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-requested-with': 'fetch' },
    body: JSON.stringify({ password: $('#pw').value }),
  });
  const d = await r.json().catch(() => ({}));
  if (d.ok) { $('#pw').value = ''; $('#le').textContent = ''; start(); } else $('#le').textContent = d.error || 'Erreur.';
};
$('#q').oninput = () => { clearTimeout(timer); timer = setTimeout(() => { page = 1; loadRows(); }, 300); };
$('#pv').onclick = () => { page--; loadRows(); };
$('#nx').onclick = () => { page++; loadRows(); };
$('#out').onclick = async () => { await api('/logout', { method: 'POST' }).catch(() => {}); show(false); };

$('#xl').onclick = async () => {
  if (typeof XLSX === 'undefined') return alert('Fichier frontend/vendor/xlsx.full.min.js manquant.');
  const d = await api('/export?q=' + encodeURIComponent($('#q').value));
  const head = ['N° d’inscription', 'Nom', 'Prénom', 'Téléphone', 'E-mail', 'Sexe', 'Adventiste', 'Église de provenance', 'Religion', 'Étude biblique', 'Cadeau', 'Jours de disponibilité', 'Date d’inscription (heure de Lomé)'];
  const aoa = [head, ...d.rows.map((r) => [r.number, r.last_name, r.first_name, r.phone_norm, r.email || '', r.gender || '', r.is_adventist === 1 ? 'Oui' : r.is_adventist === 0 ? 'Non' : '', r.church || '', r.religion || '', r.wants_study === 1 ? 'Oui' : r.wants_study === 0 ? 'Non' : '', r.gift || '', r.days || '', r.created_at])];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [14, 20, 20, 18, 26, 6, 12, 24, 20, 14, 16, 34, 26].map((wch) => ({ wch }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Inscriptions');
  XLSX.writeFile(wb, 'inscriptions-' + d.code + '.xlsx');
};

api('/stats').then(start).catch(() => {});
