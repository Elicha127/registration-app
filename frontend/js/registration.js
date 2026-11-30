const $ = (s) => document.querySelector(s);
const val = (n) => (document.querySelector(`input[name="${n}"]:checked`) || {}).value || '';
let cfg, wid;

// --- Affiche en fenêtre au chargement
const dlg = $('#poster-dlg');
const openPoster = () => { if (typeof dlg.showModal === 'function' && !dlg.open) dlg.showModal(); };
const closePoster = () => { if (dlg.open) dlg.close(); };
$('#close').onclick = closePoster;
$('#cta').onclick = closePoster;
$('#see').onclick = openPoster;
dlg.addEventListener('click', (e) => { if (e.target === dlg) closePoster(); });
openPoster();

// --- Blocs conditionnels : adventiste ? étude biblique ?
function sync() {
  const adv = val('adventist'), study = val('study');
  $('#g-oui').hidden = adv !== 'oui';
  $('#g-non').hidden = adv !== 'non';
  $('#g-tel').hidden = !(adv === 'non' && study === 'oui');
  // Les champs masqués sont vidés : religion, étude et cadeau (non-adventistes), église (adventistes), contact
  if (adv !== 'non') {
    $('[name=religion]').value = '';
    $('#gift-other').hidden = true;
    $('#gift-other').value = '';
    document.querySelectorAll('input[name=study]').forEach((i) => (i.checked = false));
    const none = document.querySelector('input[name=gift][value=""]');
    if (none) none.checked = true;
  }
  if (adv !== 'oui') $('[name=church]').value = '';
  if ($('#g-tel').hidden) { $('[name=phone]').value = ''; $('[name=email]').value = ''; }
}
document.querySelectorAll('input[name=adventist], input[name=study]').forEach((i) => i.addEventListener('change', sync));
sync(); // état correct dès le chargement (le navigateur peut restaurer les réponses après un rafraîchissement)

const chip = (type, name, value, text, checked) => {
  const l = document.createElement('label');
  const i = document.createElement('input');
  i.type = type; i.name = name; i.value = value; i.checked = !!checked;
  l.append(i, ' ' + text);
  return l;
};

function buildGifts(gifts) {
  const box = $('#gifts');
  box.append(chip('radio', 'gift', '', 'Aucun', true));
  gifts.forEach((g) => box.append(chip('radio', 'gift', g, g)));
  box.addEventListener('change', () => { const o = $('#gift-other'); o.hidden = val('gift') !== 'Autres'; if (o.hidden) o.value = ''; });
}

function buildDays(days) {
  const box = $('#days');
  const all = document.createElement('label');
  all.className = 'all';
  const ca = document.createElement('input');
  ca.type = 'checkbox';
  all.append(ca, ' Tous les jours');
  box.append(all);
  const boxes = days.map((d) => { const l = chip('checkbox', 'days', d, d); box.append(l); return l.firstChild; });
  ca.onchange = () => boxes.forEach((b) => (b.checked = ca.checked));
  boxes.forEach((b) => (b.onchange = () => (ca.checked = boxes.every((x) => x.checked))));
}

// --- Contacts : WhatsApp (2 numéros) et TikTok
function buildContacts(c) {
  const box = $('#clinks');
  const add = (href, text) => {
    const a = document.createElement('a');
    a.href = href; a.textContent = text; a.target = '_blank'; a.rel = 'noopener noreferrer';
    box.append(a);
  };
  ((c && c.whatsapp) || []).forEach((n) => {
    const digits = String(n || '').replace(/\D/g, '');
    if (digits.length >= 8) add('https://wa.me/' + digits, '💬 WhatsApp ' + n);
  });
  const tk = String((c && c.tiktok) || '');
  if (/^https:\/\/(www\.)?tiktok\.com\//.test(tk)) add(tk, '🎵 TikTok');
  $('#contacts').hidden = !box.children.length;
}

function mount() {
  if (cfg && window.turnstile && wid === undefined) wid = turnstile.render('#ts', { sitekey: cfg.siteKey });
}
window.onTs = mount;

fetch('/api/config').then((r) => r.json()).then((c) => {
  cfg = c;
  document.title = c.title;
  $('#org').textContent = c.organization || '';
  $('#t').textContent = c.title;
  $('#s').textContent = c.subtitle;
  $('#d').textContent = c.dates;
  $('#p').textContent = c.place;
  $('#sp').textContent = c.speaker ? 'Orateur : ' + c.speaker : '';
  $('#intro').textContent = c.intro || '';
  $('#copy').textContent = c.copyright || '© ' + new Date().getFullYear() + ' ' + (c.organization || '') + ' · OneVoice27. Tous droits réservés.';
  if (!c.showGender) $('[data-opt=gender]').hidden = true;
  if (c.showDays && c.days && c.days.length) buildDays(c.days); else $('[data-opt=days]').hidden = true;
  buildGifts(c.gifts || []);
  buildContacts(c.contacts);
  mount();
});

function thanks(adv, study, gift, d) {
  let m = adv === 'oui'
    ? 'Merci ! Votre présence est enregistrée. Venez avec vos proches : il y a de la place pour tous.'
    : study === 'oui'
      ? 'Merci ! Votre présence est enregistrée. Nous pourrons vous contacter sur WhatsApp pour commencer l’étude biblique.'
      : 'Merci ! Votre présence est enregistrée. À très bientôt !';
  if (gift) m += ' Cadeau choisi : ' + gift + '.';
  if (d.pass) m += ' Téléchargez votre pass ci-dessous et présentez-le à l’accueil' + (gift ? ' pour recevoir votre cadeau' : '') + '.';
  if (d.mailed) m += ' Une copie vous est aussi envoyée par e-mail.';
  return m;
}

$('#f').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target, btn = $('#go');
  if (btn.disabled) return;
  document.querySelectorAll('[data-e]').forEach((n) => (n.textContent = ''));
  $('#err').textContent = '';
  const body = Object.fromEntries(new FormData(f));
  body.days = [...f.querySelectorAll('input[name=days]:checked')].map((i) => i.value);
  body.ts = window.turnstile && wid !== undefined ? turnstile.getResponse(wid) : '';
  btn.disabled = true;
  btn.textContent = 'Envoi…';
  try {
    const r = await fetch('/api/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-requested-with': 'fetch' },
      body: JSON.stringify(body),
    });
    const d = await r.json();
    if (d.ok) {
      $('#num').textContent = d.number;
      const giftLabel = body.gift === 'Autres' && body.gift_other ? 'Autres : ' + body.gift_other : body.gift;
      $('#okmsg').textContent = thanks(body.adventist, body.study, giftLabel, d);
      if (d.pass) { $('#pass').href = d.pass; $('#pass-box').hidden = false; }
      f.hidden = true;
      $('#ok').hidden = false;
      return;
    }
    if (d.errors) {
      for (const [k, v] of Object.entries(d.errors)) {
        const n = document.querySelector(`[data-e="${k}"]`);
        if (n) n.textContent = v;
      }
    } else $('#err').textContent = d.error || 'Une erreur est survenue.';
  } catch {
    $('#err').textContent = 'Connexion impossible, réessayez.';
  }
  btn.disabled = false;
  btn.textContent = 'Confirmer ma présence';
  if (window.turnstile && wid !== undefined) turnstile.reset(wid);
});
