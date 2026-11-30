const $ = (s) => document.querySelector(s);
const cv = $('#cv');
$('#u').value = location.origin + '/';

function draw() {
  const url = $('#u').value.trim();
  $('#m').textContent = '';
  $('#info').textContent = '';
  if (!url) { cv.width = cv.height = 0; $('#dl').disabled = true; return; }
  try {
    const qr = qrcode(0, $('#ec').value);
    qr.addData(url);
    qr.make();
    const n = qr.getModuleCount(), q = 4, size = Number($('#sz').value);
    const cell = Math.max(1, Math.floor(size / (n + 2 * q)));
    const px = cell * (n + 2 * q);
    cv.width = cv.height = px;
    const g = cv.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, px, px);
    g.fillStyle = $('#co').value;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect((c + q) * cell, (r + q) * cell, cell, cell);
    $('#dl').disabled = false;
    $('#info').textContent = px + ' × ' + px + ' px';
  } catch {
    $('#m').textContent = 'Lien trop long pour ce code QR.';
    $('#dl').disabled = true;
  }
}

let t;
$('#u').addEventListener('input', () => { clearTimeout(t); t = setTimeout(draw, 250); });
['#sz', '#ec', '#co'].forEach((s) => $(s).addEventListener('change', draw));
$('#dl').onclick = () => cv.toBlob((b) => {
  let host = 'lien';
  try { host = new URL($('#u').value.trim()).hostname; } catch { /* lien invalide */ }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b);
  a.download = 'qr-' + host + '.png';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}, 'image/png');
draw();
