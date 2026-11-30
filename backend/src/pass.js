// Pass PDF : PDF 1.4 minimal, polices standard (Helvetica), aucune dépendance. Très léger en CPU.
const CP1252 = { '’': 0x92, '‘': 0x91, '“': 0x93, '”': 0x94, '–': 0x96, '—': 0x97, '…': 0x85, 'œ': 0x9c, 'Œ': 0x8c, '€': 0x80, '•': 0x95 };

// Texte -> chaîne PDF ASCII (octal pour les accents), encodage WinAnsi
function enc(str) {
  let o = '';
  for (const ch of String(str ?? '')) {
    const c = ch.codePointAt(0);
    const b = CP1252[ch] ?? (c >= 32 && c <= 255 ? c : 63);
    if (b === 40 || b === 41 || b === 92) o += '\\' + String.fromCharCode(b);
    else if (b >= 32 && b < 127) o += String.fromCharCode(b);
    else o += '\\' + b.toString(8).padStart(3, '0');
  }
  return o;
}

const wrap = (t, n) => {
  const out = [];
  let line = '';
  for (const w of String(t).split(' ')) {
    if ((line + ' ' + w).trim().length > n) { out.push(line); line = w; } else line = (line + ' ' + w).trim();
  }
  if (line) out.push(line);
  return out;
};

export function buildPass(r, C) {
  const NAVY = '0.043 0.239 0.471', RED = '0.941 0.212 0.31', GREY = '0.35 0.4 0.5', LIGHT = '0.93 0.95 0.98', INK = '0.1 0.15 0.25', WHITE = '1 1 1';
  let s = '';
  const rect = (x, y, w, h, col) => { s += `${col} rg ${x} ${y} ${w} ${h} re f\n`; };
  const box = (x, y, w, h) => { s += `${NAVY} RG 1 w ${x} ${y} ${w} ${h} re S\n`; };
  const txt = (x, y, size, t, bold = false, col = INK) => { s += `BT ${col} rg /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${y} Td (${enc(t)}) Tj ET\n`; };

  // En-tête
  rect(0, 742, 595, 100, NAVY);
  txt(40, 815, 9, String(C.organization || '').toUpperCase(), true, WHITE);
  txt(40, 782, 26, 'PASS PARTICIPANT', true, WHITE);
  txt(40, 758, 12, `${C.title} · ${C.subtitle}`, false, WHITE);

  // Numéro + événement
  rect(40, 650, 515, 76, LIGHT);
  txt(55, 708, 9, 'N° D’INSCRIPTION', false, GREY);
  txt(55, 676, 26, r.number, true, NAVY);
  txt(330, 708, 9, 'ÉVÉNEMENT', false, GREY);
  txt(330, 693, 10.5, C.dates, true, INK);
  wrap(C.place, 42).slice(0, 2).forEach((l, i) => txt(330, 679 - i * 12, 9.5, l, false, INK));

  // Identité
  txt(40, 626, 12, 'IDENTITÉ', true, RED);
  let y = 602;
  [['Nom', r.last_name], ['Prénom', r.first_name], ['Téléphone', r.phone_norm], ['E-mail', r.email], ['Religion', r.religion]].forEach(([k, v]) => {
    if (!v) return;
    txt(40, y, 9, k.toUpperCase(), false, GREY);
    txt(150, y, 12, v, true, INK);
    y -= 22;
  });

  // Cadeau
  y -= 14;
  txt(40, y, 12, 'CADEAU CHOISI', true, RED);
  rect(40, y - 56, 515, 44, LIGHT);
  txt(55, y - 41, 18, r.gift || 'Aucun cadeau choisi', true, NAVY);
  txt(40, y - 74, 10, 'Présentez ce pass à l’accueil pour recevoir votre cadeau.', false, INK);

  // Jours
  y -= 108;
  txt(40, y, 12, 'JOURS DE PARTICIPATION', true, RED);
  txt(40, y - 16, 9, 'Les jours cochés sont ceux que vous avez choisis. Cochez les autres jours si vous souhaitez revenir.', false, GREY);
  const chosen = String(r.days || '').split(', ');
  (C.days || []).forEach((d, i) => {
    const x = 40 + (i % 3) * 172, by = y - 50 - Math.floor(i / 3) * 28;
    box(x, by, 15, 15);
    if (chosen.includes(d)) s += `${NAVY} RG 2 w ${x + 3} ${by + 8} m ${x + 6.5} ${by + 3.5} l ${x + 12.5} ${by + 12.5} l S\n`;
    txt(x + 24, by + 3.5, 11, d, chosen.includes(d), INK);
  });

  // Pied de page
  rect(0, 0, 595, 58, NAVY);
  const wa = ((C.contacts && C.contacts.whatsapp) || []).filter(Boolean);
  if (wa.length) txt(40, 36, 9.5, 'Contact WhatsApp : ' + wa.join('  ·  '), false, WHITE);
  txt(40, 20, 8, `© ${new Date().getFullYear()} ${C.organization || ''} · OneVoice27. Tous droits réservés.`, false, WHITE);

  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${s.length} >>\nstream\n${s}endstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  let out = '%PDF-1.4\n';
  const off = [];
  objs.forEach((o, i) => { off.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + off.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')
    + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}
