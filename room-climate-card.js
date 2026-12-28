/*
 * Room Climate Card – Raumklima nach Stockwerken für Home Assistant
 * Temperatur, Feuchte, Schimmelindikator, Taupunkt und Batterie je Raum, mit Farblogik, Favoriten und Verlauf.
 * Erstellt mit Claude (Anthropic). MIT-Lizenz.
 */
const RC_VERSION = '1.6.0';

// Pastelltöne der Designfarben für Zustände, Linien und Akzente
const RC_COL = {
  cold: '#9AC1E4', cool: '#CCFFFF', ok: '#C6E0B4', warn: '#FFE8A2', hot: '#FF9999', off: '#EDEDED',
  accent: '#5B9BD5', hum: '#EF8D4B', ink: '#000000',
};
// Zonenfarben: Temperatur von Blau (kalt) über Grün nach Rot, Feuchte grau (trocken), flieder (gut), orange und rot (zu feucht)
const RC_TC = { cold: '#5B9BD5', cool: '#99CCCC', ok: '#C6E0B4', warm: '#FFE8A2', hot: '#FF5B5B' };
const RC_HC = { dry: '#A6A6A6', dryish: '#D9D9D9', ok: '#CCCCFF', wet: '#FFCC99', wetter: '#FF9999' };
const RC_T = 840; // Spuren je Zeile im fortlaufenden Raster
const RC_DESIGNS = [['felder', 'Felder'], ['ringe', 'Ringe'], ['kompakt', 'Kompakt']];
const rcDesign = (v, d = 'felder') => (RC_DESIGNS.some(([k]) => k === v) ? v : d);
// Anzeigename mit selbst gesetztem Umbruch: | trennt die Zeile, mitten im Wort mit Bindestrich
const rcShy = (t) => t.replace(/([a-zäöüß]{3,})(zimmer|raum|keller|abgang|schrank|küche|haus|garten|boden|flur)/g, '$1&shy;$2');
const rcLabel = (t) => rcShy(rcEsc(t)).split('|').map((p) => p.trim()).reduce((o, p, i, a) => (i === 0 ? p : `${o}${/[A-Za-zÄÖÜäöüß]$/.test(a[i - 1]) && /^[a-zäöüß]/.test(p) ? '-' : ''}<br>${p}`), '');
const rcPlain = (t) => String(t || '').replace(/(.)?\s*\|\s*(.)?/g, (m, a, b) => `${a || ''}${a && b && /[A-Za-zÄÖÜäöüß]/.test(a) && /[a-zäöüß]/.test(b) ? '' : ' '}${b || ''}`).trim();
const RC_STOPS = [[0, '#9AC1E4'], [0.3, '#C6E0B4'], [0.55, '#FFE8A2'], [0.8, '#F8CBAD'], [1, '#FF9999']];

const RC_FIELDS = {
  temperature: 'Temperatur', humidity: 'Feuchte', mold: 'Schimmelindikator', dewpoint: 'Taupunkt', battery: 'Batterie',
};

const RC_DEFAULTS = {
  name: '',
  columns: 2,
  design: 'felder',
  fav_design: '',
  floors_on: true,
  show_range: true,
  range_rooms: [],
  range_split: false,
  range_rooms_h: [],
  color_mode: 'subtle',
  show_icons: true,
  icon_style: '3d-frei',
  head_icon: '',
  head_icon_style: '',
  head_tap: 'all',
  show_summary: true,
  summary: ['temp', 'hum', 'out'],
  summary_rooms: [],
  show_info: true,
  floor_layout: 'flow',
  floor_join: true,
  floor_tone: 'alt',
  floor_fold: true,
  floor_summary: true,
  fav_place: 'top',
  fav_cols: 0,
  fav_floor_keep: true,
  highlight_color: '#FFE8A2',
  highlight_strength: 50,
  fields: ['temperature', 'humidity'],
  history_hours: 24,
  accent_color: RC_COL.accent,
  tap_action: 'popup',
  comfort: { temp_min: 19, temp_max: 24, temp_tol: 1.5, hum_min: 40, hum_max: 60, hum_tol: 5 },
  gradient: { min: 15, max: 28 },
  mold: { warn: 60, crit: 80 },
  battery_warn: 20,
  floors: [],
  rooms: [],
};
// Symbolformen der Smart-Home-Icons; „Linie“ sind die einfarbigen Symbole (shi:) von Home Assistant
const RC_STYLES = [['3d-frei', '3D'], ['3d', '3D Sockel'], ['2d-frei', '2D'], ['2d', '2D Sockel'], ['icon-frei', 'Icon'], ['icon', 'Icon Sockel'], ['linie', 'Linie']];
const rcStyle = (v, d = '3d-frei') => (RC_STYLES.some(([k]) => k === v) ? v : d);
// Rahmen der Stockwerke: wechselnde Pastelltöne bzw. einheitlich, eigene Farbe je Stockwerk per Namen
// Raum in der Konfiguration wiederfinden, auch wenn sich die Reihenfolge ändert
const rcRoomKey = (r) => r?.temperature || r?.area || r?.humidity || '';
// Bausteine der Zusammenfassung in der Kopfzeile
const RC_SUMMARY = [['rooms', 'Ausgewählte Räume (bis 4)'], ['temp', 'Ø Temperatur'], ['hum', 'Ø Feuchte'], ['range', 'Temperatur von bis'], ['hum_max', 'Höchste Feuchte'], ['out', 'Räume außerhalb des Komfortbereichs'], ['bat', 'Batterie schwach']];
const RC_TONES = ['#9AC1E4', '#CCCCFF'];
const RC_TONE_SAME = '#8497B0';
const RC_FLOOR_COLORS = [['Blau', '#9AC1E4'], ['Lila', '#CCCCFF'], ['Gelb', '#FFE8A2'], ['Grün', '#C6E0B4'], ['Rosa', '#FFCCFF'], ['Orange', '#F8CBAD'], ['Türkis', '#CCFFFF'], ['Grau', '#EDEDED']];

// ---------- Hilfsfunktionen ----------
const rcIsObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
function rcMerge(a, b) {
  const o = { ...a };
  for (const [k, v] of Object.entries(b || {})) o[k] = rcIsObj(v) && rcIsObj(a?.[k]) ? rcMerge(a[k], v) : v;
  return o;
}
const rcEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rcColor = (v, d = RC_COL.accent) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v.toUpperCase() : d);
const rcNum = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };

function rcHex(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function rcMix(a, b, f) {
  const x = rcHex(a), y = rcHex(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * f).toString(16).padStart(2, '0')).join('')}`;
}
function rcGradient(t, min, max) {
  const f = Math.max(0, Math.min(1, (t - min) / ((max - min) || 1)));
  for (let i = 1; i < RC_STOPS.length; i++) {
    if (f <= RC_STOPS[i][0]) {
      const [p0, c0] = RC_STOPS[i - 1], [p1, c1] = RC_STOPS[i];
      return rcMix(c0, c1, (f - p0) / ((p1 - p0) || 1));
    }
  }
  return RC_STOPS[RC_STOPS.length - 1][1];
}
// Farbe für einen Wert im Komfortbereich: zu niedrig = blau, zu hoch = gelb bis rot
function rcBand(v, min, max, tol, low, lowNear, high, highNear) {
  if (v < min - tol) return low;
  if (v < min) return lowNear;
  if (v <= max) return RC_COL.ok;
  if (v <= max + tol) return highNear;
  return high;
}
const rcTempColor = (t, r) => (r.mode === 'gradient'
  ? rcGradient(t, r.gmin, r.gmax)
  : rcBand(t, r.tmin, r.tmax, r.ttol, RC_TC.cold, RC_TC.cool, RC_TC.hot, RC_TC.warm));
const rcHumColor = (h, r) => {
  if (h < r.hmin - r.htol) return RC_HC.dry;
  if (h < r.hmin) return RC_HC.dryish;
  if (h <= r.hmax) return RC_HC.ok;
  return h <= r.hmax + r.htol ? RC_HC.wet : RC_HC.wetter;
};
// Zonen eines Rings: [von, bis, Farbe]
const rcTZones = (r, lo, hi) => [[lo, r.tmin - r.ttol, RC_TC.cold], [r.tmin - r.ttol, r.tmin, RC_TC.cool], [r.tmin, r.tmax, RC_TC.ok], [r.tmax, r.tmax + r.ttol, RC_TC.warm], [r.tmax + r.ttol, hi, RC_TC.hot]];
const rcHZones = (r, lo, hi) => [[lo, r.hmin - r.htol, RC_HC.dry], [r.hmin - r.htol, r.hmin, RC_HC.dryish], [r.hmin, r.hmax, RC_HC.ok], [r.hmax, r.hmax + r.htol, RC_HC.wet], [r.hmax + r.htol, hi, RC_HC.wetter]];
const rcPt = (c, r, a) => [c + r * Math.cos(a * Math.PI / 180), c + r * Math.sin(a * Math.PI / 180)];
const rcArc = (c, r, a0, a1) => { const [x0, y0] = rcPt(c, r, a0), [x1, y1] = rcPt(c, r, a1); return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`; };
// Ein Ring in Abschnitten: die ganze Skala blass in ihren Farben, ein Punkt zeigt den aktuellen Wert
function rcSegRing(c, rad, w, zones, lo, hi, val, dash, grey, op) {
  const a0 = 120, span = 300, ang = (v) => a0 + span * Math.max(0, Math.min(1, (v - lo) / ((hi - lo) || 1)));
  let s = '';
  zones.forEach(([z0, z1, col]) => {
    const b0 = Math.max(z0, lo), b1 = Math.min(z1, hi);
    if (b1 <= b0) return;
    const A0 = ang(b0) + 1.5, A1 = ang(b1) - 1.5;
    if (A1 > A0) s += `<path d="${rcArc(c, rad, A0, A1)}" fill="none" stroke="${grey ? 'var(--secondary-text-color)' : col}" stroke-width="${w}" opacity="${grey ? 0.35 : op}"${dash ? ' stroke-dasharray="1.6 1.1"' : ''}/>`;
  });
  if (Number.isFinite(val)) {
    const [mx, my] = rcPt(c, rad, ang(val));
    s += `<circle class="mk" cx="${mx.toFixed(2)}" cy="${my.toFixed(2)}" r="${w / 2 + 1.2}"/>`;
  }
  return s;
}
// Skalen eines Raums: Bereich und Zonen für Temperatur und Feuchte
const rcScale = (s) => {
  const tlo = s.tmin - s.ttol - 4, thi = s.tmax + s.ttol + 4, hlo = Math.max(0, s.hmin - s.htol - 15), hhi = Math.min(100, s.hmax + s.htol + 20);
  return { t: [rcTZones(s, tlo, thi), tlo, thi], h: [rcHZones(s, hlo, hhi), hlo, hhi] };
};
// Waagerechte Mini-Skala: blasse Zonen, Punkt am Wert
function rcMiniBar([zones, lo, hi], val, op, grey) {
  const z = zones.map(([a, b, c]) => [Math.min(b, hi) - Math.max(a, lo), c]).filter(([w]) => w > 0);
  const f = Math.max(0, Math.min(1, (val - lo) / ((hi - lo) || 1)));
  return `<div class="mb"><i style="opacity:${grey ? 0.35 : op}">${z.map(([w, c]) => `<u style="flex:${w.toFixed(2)};background:${grey ? 'var(--secondary-text-color)' : c}"></u>`).join('')}</i>${Number.isFinite(val) ? `<em style="left:calc(3.5px + (100% - 7px) * ${f.toFixed(3)})"></em>` : ''}</div>`;
}
const rcMoldColor = (m, c) => (m >= c.mold.crit ? RC_COL.hot : m >= c.mold.warn ? RC_COL.warn : RC_COL.ok);

// Taupunkt nach Magnus
function rcDewpoint(t, h) {
  if (!Number.isFinite(t) || !Number.isFinite(h) || h <= 0) return NaN;
  const a = 17.62, b = 243.12;
  const g = Math.log(h / 100) + a * t / (b + t);
  return b * g / (a - g);
}

// Symbol aus dem Raumnamen ableiten (3D-Symbole der Smart-Home-Icons, shi:<name>)
const RC_GUESS = [
  [/waschk|wasch|hauswirt/, 'waschmaschine'], [/bad|dusche|wc|toilette/, 'badewanne'], [/küche|kueche|essen/, 'herd'], [/wohn|couch|sofa|tv|kino/, 'sofa'],
  [/schlaf|kind|gast|bett|zimmer/, 'bett'], [/büro|buero|arbeit|schreib/, 'schreibtisch'], [/treppe/, 'treppe'],
  [/flur|diele|vorraum|eingang|windfang/, 'haustuer'], [/garage|carport/, 'garage'], [/terrasse|balkon|garten|außen|aussen|draußen/, 'terrasse'],
  [/server|technik|netz/, 'serverschrank'], [/getränk|getraenk|vorrat|lager|speis/, 'flasche'],
  [/heizung|heizraum/, 'waermepumpe'], [/keller|abstell/, 'haus'],
];
const rcGuess = (name) => {
  const n = String(name || '').toLowerCase();
  const g = RC_GUESS.find(([re]) => re.test(n));
  return `shi:${g ? g[1] : 'temperatursensor'}`;
};
const RC_MDI_FALLBACK = 'mdi:home-thermometer-outline';

// Einstellungen eines Raums mit Vorgaben der Karte zusammenführen
function rcRoom(c, room) {
  const o = room || {};
  const num = (k, d) => rcNum(o[k], d);
  return {
    name: o.name || '',
    short: o.short || '',
    icon: o.icon || '',
    style: rcStyle(o.icon_style, c.icon_style),
    fav: !!o.favorite,
    keep: o.fav_keep !== false,
    mark: !!o.favorite && o.fav_highlight !== false,
    fields: Array.isArray(o.fields) && o.fields.length ? o.fields : c.fields,
    mode: ['gradient', 'comfort', 'subtle', 'off'].includes(o.color_mode) ? o.color_mode : c.color_mode,
    tmin: num('temp_min', c.comfort.temp_min), tmax: num('temp_max', c.comfort.temp_max), ttol: c.comfort.temp_tol,
    hmin: num('hum_min', c.comfort.hum_min), hmax: num('hum_max', c.comfort.hum_max), htol: c.comfort.hum_tol,
    gmin: c.gradient.min, gmax: c.gradient.max,
  };
}

// Räume in Stockwerke gruppieren: Reihenfolge der Karte zuerst, dann Etagenhöhe aus Home Assistant (oben zuerst)
function rcGroup(c, floorOf, levelOf) {
  const groups = new Map();
  c.rooms.forEach((r, i) => {
    const f = r.floor || floorOf(r) || 'Sonstige';
    if (!groups.has(f)) groups.set(f, []);
    groups.get(f).push(i);
  });
  const conf = c.floors.map((f) => f.name);
  const rest = [...groups.keys()].filter((f) => !conf.includes(f) && f !== 'Sonstige')
    .sort((a, b) => (levelOf(b) ?? -99) - (levelOf(a) ?? -99) || a.localeCompare(b));
  const order = [...conf.filter((f) => groups.has(f)), ...rest, ...(groups.has('Sonstige') && !conf.includes('Sonstige') ? ['Sonstige'] : [])];
  return order.map((name) => ({ name, rooms: groups.get(name), conf: c.floors.find((f) => f.name === name) || {} }));
}

// Räume aus Home Assistant übernehmen: Temperatursensoren mit Bereich, dazu Feuchte, Schimmel und Batterie desselben Geräts
function rcFind(hass, known = []) {
  const st = hass?.states || {}, reg = hass?.entities || {}, dev = hass?.devices || {}, areas = hass?.areas || {}, floors = hass?.floors || {};
  const have = new Set(known);
  const devOf = (id) => reg[id]?.device_id;
  const areaOf = (id) => reg[id]?.area_id || dev[devOf(id)]?.area_id;
  const sib = (id, cls, re) => Object.keys(st).find((e) => e.startsWith('sensor.') && e !== id && devOf(e) && devOf(e) === devOf(id)
    && !reg[e]?.entity_category
    && (cls ? st[e].attributes?.device_class === cls : re.test(`${e} ${st[e].attributes?.friendly_name || ''}`.toLowerCase())));
  const rooms = [], used = {};
  // je Bereich nur Raumfühler (mit Feuchte auf demselben Gerät), wenn es solche gibt; Gerätetemperaturen (z. B. Akku, NAS) bleiben dann außen vor
  const withHum = new Set();
  Object.keys(st).forEach((e) => { if (st[e].attributes?.device_class === 'temperature' && sib(e, 'humidity')) withHum.add(areaOf(e)); });
  Object.keys(st).filter((e) => e.startsWith('sensor.') && st[e].attributes?.device_class === 'temperature' && !reg[e]?.entity_category
    && /°[CF]/.test(st[e].attributes?.unit_of_measurement || '') && !have.has(e)).sort().forEach((e) => {
    const aid = areaOf(e);
    if (!aid || !areas[aid]) return;
    if (withHum.has(aid) && !sib(e, 'humidity')) return;
    const a = areas[aid];
    const n = (used[aid] = (used[aid] || 0) + 1);
    const r = { name: n > 1 ? `${a.name} ${n}` : a.name, area: aid, temperature: e };
    if (!a.floor_id || !floors[a.floor_id]) Object.assign(r, { floor: 'Außen', color_mode: 'off', hum_min: 0, hum_max: 100 });
    const h = sib(e, 'humidity'); if (h) r.humidity = h;
    const m = sib(e, null, /schimmel|mold/); if (m) r.mold = m;
    const b = sib(e, 'battery'); if (b) r.battery = b;
    rooms.push(r);
  });
  const fl = [];
  rooms.forEach((r) => {
    const fid = areas[r.area]?.floor_id;
    const name = fid && floors[fid] ? floors[fid].name : 'Außen';
    if (!fl.find((f) => f.name === name)) fl.push({ name, level: fid && floors[fid] ? (floors[fid].level ?? 0) : 99 });
  });
  fl.sort((a, b) => b.level - a.level);
  return { rooms, floors: fl.map((f) => ({ name: f.name })) };
}

// Verlaufsdiagramm: zwei Linien mit eigener Achse links (Temperatur) und rechts (Feuchte)
function rcTicks(min, max) {
  let lo = Math.floor(min - 0.3), hi = Math.ceil(max + 0.3);
  if (hi - lo < 2) { lo -= 1; hi += 1; }
  return [lo, (lo + hi) / 2, hi];
}
function rcPath(pts, X, Y) {
  const step = Math.max(1, Math.ceil(pts.length / 400));
  const out = [];
  for (let i = 0; i < pts.length; i += step) out.push(pts[i]);
  if (out[out.length - 1] !== pts[pts.length - 1]) out.push(pts[pts.length - 1]);
  return out.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('');
}

// Bereichsweises Aktualisieren ohne Neuaufbau, damit nichts flackert oder springt
function rcPatch(el, html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  rcMorph(el, t.content);
}
function rcMorph(a, b) {
  const an = [...a.childNodes], bn = [...b.childNodes];
  bn.forEach((y, i) => {
    const x = an[i];
    if (!x) { a.appendChild(y); return; }
    if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName) { a.replaceChild(y, x); return; }
    if (x.nodeType !== 1) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; return; }
    for (const at of [...x.attributes]) if (!y.hasAttribute(at.name)) x.removeAttribute(at.name);
    for (const at of [...y.attributes]) if (x.getAttribute(at.name) !== at.value) x.setAttribute(at.name, at.value);
    // Eingaben: Zustand als Eigenschaft übernehmen (Attribute allein ändern ein benutztes Feld nicht), Feld mit Fokus nicht überschreiben
    if (x.nodeName === 'INPUT') {
      if (x.type === 'checkbox') x.checked = y.hasAttribute('checked');
      else if (x.getRootNode().activeElement !== x && x.value !== (y.getAttribute('value') ?? '')) x.value = y.getAttribute('value') ?? '';
    }
    if (x.hasAttribute('data-keep')) return; // Inhalt wird per Skript gefüllt (Sensorauswahl, Scrollrad)
    rcMorph(x, y);
  });
  for (let i = an.length - 1; i >= bn.length; i--) an[i].remove();
}

// ---------- Gemeinsame Bausteine (gleicher Code wie bei Shutter Plan) ----------
// Umriss aus Rechtecken in aufeinanderfolgenden Zeilen (oben nach unten, jedes überlappt das darüber) als gerundeter SVG-Pfad
function rcOutline(rs) {
  const pts = [[rs[0].l, rs[0].t]];
  rs.forEach((q, i) => {
    const n = rs[i + 1];
    pts.push([q.r, q.t], [q.r, q.b]);
    if (n) { const x = Math.min(q.r, n.r); pts.push([x, q.b], [x, n.t]); }
  });
  for (let i = rs.length - 1; i >= 0; i--) {
    const q = rs[i], u = rs[i - 1];
    pts.push([q.l, q.b], [q.l, q.t]);
    if (u) { const x = Math.max(q.l, u.l); pts.push([x, q.t], [x, u.b]); }
  }
  // doppelte und auf einer Linie liegende Punkte entfernen
  let v = pts.filter((p, i) => { const o = pts[(i + pts.length - 1) % pts.length]; return Math.hypot(p[0] - o[0], p[1] - o[1]) > 0.01; });
  v = v.filter((p, i) => { const a = v[(i + v.length - 1) % v.length], c = v[(i + 1) % v.length]; return Math.abs((p[0] - a[0]) * (c[1] - p[1]) - (p[1] - a[1]) * (c[0] - p[0])) > 0.01; });
  const n = v.length, f = (x) => Math.round(x * 100) / 100, seg = [];
  for (let i = 0; i < n; i++) {
    const a = v[i], c = v[(i + 1) % n], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    seg.push({ len, dx: (c[0] - a[0]) / len, dy: (c[1] - a[1]) / len });
  }
  const corner = (i) => {
    const pi = seg[(i + n - 1) % n], po = seg[i], cross = pi.dx * po.dy - pi.dy * po.dx, cv = cross > 0;
    const r = Math.max(0, Math.min(cv ? 16 : 12, pi.len / 2, po.len / 2));
    const p = v[i];
    return { r, cv, a: [p[0] - pi.dx * r, p[1] - pi.dy * r], b: [p[0] + po.dx * r, p[1] + po.dy * r] };
  };
  const cs = v.map((_, i) => corner(i));
  let d = `M${f(cs[0].b[0])} ${f(cs[0].b[1])}`;
  for (let k = 1; k <= n; k++) {
    const c = cs[k % n];
    d += `L${f(c.a[0])} ${f(c.a[1])}A${f(c.r)} ${f(c.r)} 0 0 ${c.cv ? 1 : 0} ${f(c.b[0])} ${f(c.b[1])}`;
  }
  return `${d}Z`;
}

// Eine Berührung, die scrollt (oder ein laufendes Scrollen anhält), öffnet nichts
const rcCalm = (host, root) => {
  let start = null, moved = false, scrolled = 0;
  const onScroll = () => { scrolled = Date.now(); if (start) moved = true; };
  const nodes = [];
  for (let n = host; n; n = n.parentNode || n.host) nodes.push(n);
  nodes.push(window);
  nodes.forEach((n) => n.addEventListener('scroll', onScroll, { passive: true }));
  root.addEventListener('scroll', (e) => { if (!e.target.classList?.contains('wheel')) onScroll(); }, { capture: true, passive: true });
  root.addEventListener('pointerdown', (e) => { start = { x: e.clientX, y: e.clientY }; moved = Date.now() - scrolled < 250; }, true);
  root.addEventListener('pointermove', (e) => { if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) moved = true; }, true);
  root.addEventListener('pointercancel', () => { moved = true; }, true);
  root.addEventListener('click', (e) => {
    const block = moved && e.detail !== 0;
    start = null;
    moved = false;
    if (block) { e.stopPropagation(); e.preventDefault(); }
  }, true);
};

// Slider reagiert nur auf eine Bewegung zur Seite, Scrollen oder Tippen verstellt nichts.
// Weit über oder unter den Slider bzw. über ein Ende hinaus ziehen bricht ab (die Blase zeigt es an).
const RC_CANCEL = 60;
const RC_SPAN = 200;
const rcSwipe = (input) => {
  if (input.disabled || input.closest('.swipe')) return;
  const box = document.createElement('span');
  box.className = 'swipe';
  input.replaceWith(box);
  box.append(input);
  const bub = document.createElement('span');
  bub.className = 'bub';
  box.append(bub);
  input.style.pointerEvents = 'none';
  let start = null;
  const show = () => {
    const v = Number(input.value);
    bub.style.left = `${v}%`;
    bub.textContent = start?.off ? 'Abbrechen' : `${v} %`;
    box.classList.toggle('off', !!start?.off);
  };
  const finish = () => { box.classList.remove('on', 'off'); start = null; };
  box.addEventListener('pointerdown', (e) => { start = { x: e.clientX, y: e.clientY, v: Number(input.value), on: false, off: false }; });
  box.addEventListener('pointermove', (e) => {
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!start.on) {
      if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) { start = null; return; }
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      start.on = true;
      start.x = e.clientX;
      box.setPointerCapture?.(e.pointerId);
      box.classList.add('on');
    }
    const r = box.getBoundingClientRect(), min = Number(input.min) || 0, max = Number(input.max) || 100;
    start.off = Math.abs(e.clientY - start.y) > RC_CANCEL || e.clientX < r.left - RC_CANCEL || e.clientX > r.right + RC_CANCEL;
    input.value = start.off ? start.v : Math.round(Math.max(min, Math.min(max, start.v + ((e.clientX - start.x) / Math.max(box.clientWidth, RC_SPAN)) * (max - min))));
    show();
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  box.addEventListener('pointerup', () => { if (start?.on) input.dispatchEvent(new Event(start.off ? 'cancel' : 'change', { bubbles: true })); finish(); });
  box.addEventListener('pointercancel', () => {
    if (start?.on) { input.value = start.v; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('cancel', { bubbles: true })); }
    finish();
  });
};

// Scrollrad für Zahlen mit natürlichem Ende (Prozent): stoppt an beiden Enden, läuft nicht endlos
function rcWheelN(el, min, max, value, onChange) {
  const row = 36, count = max - min + 1;
  el.innerHTML = [...Array(count)].map((_, i) => `<button type="button" data-n="${min + i}">${min + i}</button>`).join('');
  let cur = value;
  const mark = (n) => { el.querySelector('.sel')?.classList.remove('sel'); el.children[n - min]?.classList.add('sel'); };
  el.scrollTop = (value - min) * row;
  mark(value);
  el.addEventListener('scroll', () => {
    const n = Math.max(min, Math.min(max, min + Math.round(el.scrollTop / row)));
    if (n !== cur) { cur = n; mark(n); onChange(n); }
  });
  [...el.children].forEach((b, i) => b.addEventListener('click', (e) => { e.stopPropagation(); el.scrollTo({ top: i * row, behavior: 'smooth' }); }));
  el.set = (n) => { cur = n; mark(n); el.scrollTop = (n - min) * row; };
}
// Prozenteingabe: Scrollrad und freies Zahlenfeld, beide laufen mit
const rcPctPanel = (w) => `<div class="wpe" role="dialog" aria-label="${rcEsc(w.label)}"><div class="ph"><b>${rcEsc(w.label)}</b><button class="x" data-pcancel aria-label="Abbrechen">&times;</button></div>
  <div class="pnum"><input type="text" inputmode="numeric" maxlength="3" value="${w.value}" data-pnum aria-label="Prozent"><span>%</span></div>
  <div class="wheels pw"><div class="wheel" data-pwheel data-keep aria-label="Prozent"></div></div><button class="xd" data-pdone>Fertig</button></div>`;
const rcPctBind = (root, w) => {
  const wheel = root.querySelector('[data-pwheel]'), num = root.querySelector('[data-pnum]');
  if (!wheel || !num || wheel._bound) return;
  wheel._bound = true;
  rcWheelN(wheel, 0, 100, Number(w.value), (n) => { w.value = n; num.value = String(n); });
  num.addEventListener('input', () => {
    const digits = num.value.replace(/\D/g, '').slice(0, 3);
    if (digits !== num.value) num.value = digits;
    if (digits === '') return;
    const n = Math.max(0, Math.min(100, Number(digits)));
    if (n !== Number(digits)) num.value = String(n);
    w.value = n;
    wheel.set(n);
  });
  num.addEventListener('change', () => { num.value = String(w.value); });
  num.addEventListener('keydown', (e) => { if (e.key === 'Enter') root.querySelector('[data-pdone]')?.click(); });
};
const rcChev = (up, size = 16) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="${up ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'}" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const rcStar = (size = 12) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" fill="currentColor"/></svg>`;

// Symbol als HTML: farbiges Bild der Smart-Home-Icons in der gewählten Form, „Linie“ und Home-Assistant-Symbole als ha-icon
function rcSymHtml(icon, style, cls, size = 22) {
  if (String(icon).startsWith('shi:')) {
    const n = icon.slice(4);
    if (style !== 'linie' && window.shiBild) {
      const alt = style === 'icon' ? 'icon-frei' : '';
      const u = window.shiBild(n, style) || (alt && window.shiBild(n, alt)) || window.shiBild(n, '3d-frei');
      if (u) return `<img class="${cls}" src="${u}" alt="" draggable="false">`;
    }
    const has = window.customIcons?.shi || window.shiBild;
    return `<span class="${cls} ln"><ha-icon icon="${has ? rcEsc(icon) : RC_MDI_FALLBACK}" style="--mdc-icon-size:${size}px"></ha-icon></span>`;
  }
  return `<span class="${cls} ln"><ha-icon icon="${rcEsc(icon)}" style="--mdc-icon-size:${size}px"></ha-icon></span>`;
}

// ---------- Karte ----------
class RoomClimateCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    rcCalm(this, this.shadowRoot);
    this._html = '';
    this._hist = {};
  }

  static getConfigElement() { return document.createElement('room-climate-card-editor'); }

  static getStubConfig(hass) {
    const f = rcFind(hass);
    return { name: 'Raumklima', rooms: f.rooms.slice(0, 6), floors: f.floors };
  }

  setConfig(config) {
    if (!config) throw new Error('Keine Konfiguration');
    this._c = rcMerge(RC_DEFAULTS, config);
    this._c.rooms = Array.isArray(config.rooms) ? config.rooms : [];
    this._c.floors = Array.isArray(config.floors) ? config.floors : [];
    this._c.fields = Array.isArray(config.fields) && config.fields.length ? config.fields : RC_DEFAULTS.fields;
    this._c.summary = Array.isArray(config.summary) ? config.summary : RC_DEFAULTS.summary;
    this._c.summary_rooms = Array.isArray(config.summary_rooms) ? config.summary_rooms.slice(0, 4) : [];
    ['range_rooms', 'range_rooms_h'].forEach((k) => { this._c[k] = Array.isArray(config[k]) ? config[k] : []; });
    this._c.design = rcDesign(this._c.design);
    this._c.fav_design = rcDesign(this._c.fav_design, '');
    // ältere Einstellungen: Liste = flache Zeilen (höchstens 2 je Zeile), Stockwerke nebeneinander = fortlaufend
    if (config.layout === 'list') this._c.columns = Math.min(2, Number(config.columns) || 1);
    if (!['flow', 'stacked'].includes(this._c.floor_layout)) this._c.floor_layout = 'flow';
    this._c.icon_style = rcStyle(this._c.icon_style);
    this._key = `room-climate-card:${this._c.name || 'karte'}`;
    this._open = this._load('open', true);
    this._mini = this._load('mini', false);
    this._favHid = this._load('favs', false);
    this._html = '';
    this._render();
  }

  set hass(h) {
    this._hass = h;
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = null; this._render(); if (this._dlg) this._dlg.update(); });
  }

  get hass() { return this._hass; }

  getCardSize() {
    if (this._c && this._isMini()) return 1;
    return Math.max(3, Math.ceil((this._c?.rooms.length || 3) / (this._c?.columns || 3)) * 2);
  }
  getGridOptions() { return { columns: 12, min_columns: 6, rows: 'auto' }; }

  connectedCallback() {
    if (!this._bound) this._bind();
    // Breite beobachten: auf schmalen Bildschirmen weniger Felder je Zeile, damit nichts abgeschnitten wird
    if (!this._ro && window.ResizeObserver) {
      this._ro = new ResizeObserver((e) => {
        const w = Math.round(e[0].contentRect.width);
        if (w && Math.abs(w - (this._w || 0)) > 4) { this._w = w; this._render(); }
      });
      this._ro.observe(this);
    }
  }
  disconnectedCallback() {
    if (this._dlg) this._dlg.close();
    if (this._ro) { this._ro.disconnect(); this._ro = null; }
    if (this._fro) { this._fro.disconnect(); this._fro = null; this._froEl = null; }
  }

  // ---------- Felder je Zeile ----------
  _want(n) { const v = Number(n); return v >= 1 && v <= 8 ? Math.round(v) : 0; }
  // Gewünschte Zahl begrenzt durch die Breite; Mindestbreite je Darstellung (Felder: ab 3 Kacheln, bei 1 oder 2 flache Zeilen)
  _fit(k, d = this._c.design) {
    if (!this._w) return k;
    const W = this._w - 28, gap = this._gap(d);
    for (; k > 1; k--) {
      const min = d === 'kompakt' ? 36 : d === 'ringe' ? 60 : k >= 3 ? 44 : 120;
      if ((W + gap) / k - gap >= min) break;
    }
    return Math.max(1, k);
  }
  _gap(d) { return d === 'kompakt' ? 4 : d === 'ringe' ? 6 : 12; }
  _cols() { return this._fit(this._want(this._c.columns) || 2); }
  _favDesign() { return this._c.fav_design || this._c.design; }

  // ---------- Werte ----------
  _st(id) { return id ? this._hass?.states?.[id] : undefined; }
  _val(id) { const s = this._st(id); return s ? parseFloat(s.state) : NaN; }
  _unit(id, d) { return this._st(id)?.attributes?.unit_of_measurement || d; }
  _fmt(x, d = 1) {
    const lang = this._hass?.locale?.language || this._hass?.language || 'de';
    try { return Number(x).toLocaleString(lang, { minimumFractionDigits: d, maximumFractionDigits: d }); } catch (e) { return Number(x).toFixed(d); }
  }
  _floorOf(r) {
    const a = this._hass?.areas?.[r.area];
    return a?.floor_id ? this._hass?.floors?.[a.floor_id]?.name : '';
  }
  _levelOf(name) {
    const f = Object.values(this._hass?.floors || {}).find((x) => x.name === name);
    return f ? (f.level ?? 0) : undefined;
  }
  _roomName(r) { return r.name || this._hass?.areas?.[r.area]?.name || this._st(r.temperature)?.attributes?.friendly_name || 'Raum'; }

  _info(r, i) {
    const s = rcRoom(this._c, r);
    const t = this._val(r.temperature), h = this._val(r.humidity);
    const m = this._val(r.mold), b = this._val(r.battery);
    const has = (k) => s.fields.includes(k);
    const dp = rcDewpoint(t, h);
    return {
      i, s, name: rcPlain(this._roomName(r)), label: s.short || this._roomName(r), t, h, m, b, dp, fav: s.fav, keep: s.keep, mark: s.mark,
      tU: this._unit(r.temperature, '°C'), hU: this._unit(r.humidity, '%'),
      showT: has('temperature') && r.temperature, showH: has('humidity') && r.humidity,
      showM: has('mold') && r.mold, showD: has('dewpoint') && r.temperature && r.humidity, showB: has('battery') && r.battery,
      tc: Number.isFinite(t) ? rcTempColor(t, s) : RC_COL.off,
      hc: Number.isFinite(h) ? rcHumColor(h, s) : RC_COL.off,
      mc: Number.isFinite(m) ? rcMoldColor(m, this._c) : RC_COL.off,
      lowBat: Number.isFinite(b) && b <= this._c.battery_warn,
      full: s.mode === 'comfort' || s.mode === 'gradient', dots: s.mode === 'subtle',
      // außerhalb des Komfortbereichs (nur Räume mit Farblogik zählen)
      out: s.mode !== 'off' && ((Number.isFinite(t) && (t < s.tmin || t > s.tmax)) || (Number.isFinite(h) && (h < s.hmin || h > s.hmax))),
    };
  }
  _avg(infos) {
    const ts = infos.map((x) => x.t).filter(Number.isFinite), hs = infos.map((x) => x.h).filter(Number.isFinite);
    const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
    return [ts.length ? `Ø ${this._fmt(avg(ts))} °C` : '', hs.length ? `${this._fmt(avg(hs), 0)} %` : ''].filter(Boolean).join(' · ');
  }

  // ---------- Auf-/Zuklappen (je Gerät gemerkt) ----------
  _load(k, d) { try { const v = localStorage.getItem(`${this._key}:@${k}`); return v === null ? d : v === '1'; } catch (e) { return d; } }
  _save(k, v) { try { localStorage.setItem(`${this._key}:@${k}`, v ? '1' : '0'); } catch (e) { /* Speicher gesperrt */ } }
  _closed(f) { try { return localStorage.getItem(`${this._key}:${f}`) === '1'; } catch (e) { return !!this[`_c_${f}`]; } }
  _toggleFloor(f) {
    const nv = !this._closed(f);
    try { localStorage.setItem(`${this._key}:${f}`, nv ? '1' : '0'); } catch (e) { this[`_c_${f}`] = nv; }
    this._render();
  }
  // ohne Kopfzeile lässt sich nichts zurückholen, daher gilt der gemerkte Zustand dann nicht
  _hasHead() { const c = this._c; return !!(c.name || c.show_info || c.show_summary || c.show_range); }
  _isMini() { return this._c.head_tap === 'all' && this._mini && this._hasHead(); }
  _favsHidden() { return this._c.head_tap === 'favs' && this._favHid && this._hasHead(); }
  _tapHead() {
    if (this._c.head_tap === 'favs') { this._favHid = !this._favHid; this._save('favs', this._favHid); }
    else if (this._c.head_tap === 'all') { this._mini = !this._mini; this._save('mini', this._mini); }
    this._render();
  }

  // ---------- Rendern ----------
  _icon(i, size = 18, extra = '') { return `<ha-icon icon="${rcEsc(i)}" style="--mdc-icon-size:${size}px${extra}"></ha-icon>`; }

  _render() {
    if (!this._c || !this._hass) return;
    const c = this._c;
    const groups = rcGroup(c, (r) => this._floorOf(r), (n) => this._levelOf(n));
    const infos = c.rooms.map((r, i) => this._info(r, i));
    const cols = this._cols();
    const str = Math.max(0, Math.min(100, rcNum(c.highlight_strength, 50)));
    let body = this._headHtml(infos);
    if (this._legend) body += this._legendHtml();
    if (!c.rooms.length) body += '<div class="leer">Noch keine Räume. Im Karteneditor Räume übernehmen oder hinzufügen.</div>';
    else if (!this._isMini()) body += this._roomsHtml(groups, infos, cols);
    if (body === this._html) return;
    this._html = body;
    if (!this._sc) {
      this.shadowRoot.innerHTML = `<style>${RC_CSS}</style><ha-card><div class="rc"></div></ha-card>`;
      this._sc = this.shadowRoot.querySelector('.rc');
    }
    this._sc.classList.toggle('dark', !!this._hass.themes?.darkMode);
    const st = this._sc.style;
    st.setProperty('--acc', rcColor(c.accent_color));
    st.setProperty('--hl', rcColor(c.highlight_color, '#FFE8A2'));
    st.setProperty('--hla', `${Math.round(0.44 * str)}%`);
    st.setProperty('--hlb', `${Math.round(0.1 * str)}%`);
    st.setProperty('--hlc', `${Math.min(100, Math.round(1.5 * str))}%`);
    rcPatch(this._sc, body);
    this._frames();
  }

  _headHtml(infos) {
    const c = this._c;
    if (!this._hasHead()) return '';
    const [lt, lh] = this._rangeLists(infos);
    const ts = lt.map((x) => x.t).filter(Number.isFinite), hs = lh.map((x) => x.h).filter(Number.isFinite);
    const avg = (l) => l.reduce((v, n) => v + n, 0) / l.length;
    const out = infos.filter((x) => x.out).length, bat = infos.filter((x) => x.showB && x.lowBat).length;
    // ausgewählte Räume (Schlüssel: Temperatursensor bzw. Bereich) mit ihren Werten
    const picked = c.summary_rooms.map((k) => infos.find((x) => rcRoomKey(c.rooms[x.i]) === k)).filter(Boolean);
    const part = {
      rooms: () => picked.map((x) => [x.name, Number.isFinite(x.t) ? `${this._fmt(x.t)} °C` : '', Number.isFinite(x.h) ? `${this._fmt(x.h, 0)} %` : ''].filter(Boolean).join(' ')).join(' · '),
      temp: () => (ts.length ? `Ø ${this._fmt(avg(ts))} °C` : ''),
      hum: () => (hs.length ? `${ts.length && c.summary.includes('temp') ? '' : 'Ø '}${this._fmt(avg(hs), 0)} %` : ''),
      range: () => (ts.length ? `${this._fmt(Math.min(...ts))} bis ${this._fmt(Math.max(...ts))} °C` : ''),
      hum_max: () => (hs.length ? `bis ${this._fmt(Math.max(...hs), 0)} %` : ''),
      out: () => (out ? `${out} außerhalb` : 'alle im Komfortbereich'),
      bat: () => (bat ? `${bat} Batterie schwach` : ''),
    };
    const sum = c.show_summary && infos.length ? RC_SUMMARY.map(([k]) => k).filter((k) => c.summary.includes(k)).map((k) => part[k]()).filter(Boolean).join(' · ') : '';
    const tap = c.head_tap !== 'none';
    const sym = c.show_icons ? `<span class="ksym">${rcSymHtml(c.head_icon || 'shi:temperatursensor', rcStyle(c.head_icon_style, c.icon_style), 'hsym', 26)}</span>` : '';
    return `<div class="kopf${tap ? ' tap' : ''}"${tap ? ' data-act="head" role="button"' : ''}>${sym}<div class="kt">${c.name ? `<div class="kn ell">${rcEsc(c.name)}</div>` : ''}${sum ? `<div class="ks ell">${rcEsc(sum)}</div>` : ''}</div>${this._rangeHtml(lt, lh)}${c.show_info
      ? `<button class="chip tap${this._legend ? ' an' : ''}" data-act="info" title="Farben erklären" aria-label="Farben erklären">${this._icon('mdi:information-outline', 18)}</button>` : ''}</div>`;
  }

  // Räume für Balken und Ø: ohne Auswahl alle mit Farben, Feuchte wahlweise mit eigener Auswahl
  _rangeLists(infos) {
    const c = this._c, on = c.show_range;
    const pick = (keys) => {
      const l = on && keys.length ? infos.filter((x) => keys.includes(rcRoomKey(c.rooms[x.i]))) : infos.filter((x) => x.s.mode !== 'off');
      return l.length ? l : infos;
    };
    const lt = pick(c.range_rooms);
    return [lt, on && c.range_split && c.range_rooms_h.length ? pick(c.range_rooms_h) : lt];
  }

  // Balken rechts in der Kopfzeile: je Wert Komfortbereich und Striche für Min, Ø und Max; Ø als Zahl nur, wenn er nicht schon links steht
  _rangeHtml(lt, lh) {
    const c = this._c;
    if (!c.show_range || !lt.length) return '';
    const avg = (l) => l.reduce((v, n) => v + n, 0) / l.length;
    const bar = (list, key, d, unit, cmin, cmax, col, padd) => {
      const l = list.filter((x) => Number.isFinite(x[key]));
      if (!l.length) return '';
      const vs = l.map((x) => x[key]), mn = Math.min(...vs), mx = Math.max(...vs), av = avg(vs);
      const lo = Math.min(mn, cmin) - padd, hi = Math.max(mx, cmax) + padd, P = (v) => ((v - lo) / ((hi - lo) || 1) * 100).toFixed(1);
      const who = (v) => rcPlain(l.find((x) => x[key] === v).s.short || l.find((x) => x[key] === v).name);
      const mk = (v, t) => `<span class="m" style="left:${P(v)}%;background:${col(v, l.find((x) => x[key] === v)?.s || l[0].s)}" title="${t}"></span>`;
      const own = c.show_summary && c.summary.includes(key === 't' ? 'temp' : 'hum') ? '' : `<b class="bo">Ø ${this._fmt(av, d)} ${unit}</b>`;
      return `<div class="bw">${own}<div class="bar"><span class="z" style="left:${P(cmin)}%;width:${(P(cmax) - P(cmin)).toFixed(1)}%;background:${col((cmin + cmax) / 2, l[0].s)}"></span>${mk(mn, 'Min')}<span class="m" style="left:${P(av)}%;background:${col(av, l[0].s)}" title="Ø"></span>${mk(mx, 'Max')}
        <small class="bl ell">${this._fmt(mn, d)} ${unit}<i> · ${rcEsc(who(mn))}</i></small><small class="br ell">${this._fmt(mx, d)} ${unit}<i> · ${rcEsc(who(mx))}</i></small></div></div>`;
    };
    const k = c.comfort;
    const bt = bar(lt, 't', 1, '°C', k.temp_min, k.temp_max, rcTempColor, 1);
    const bh = bar(lh, 'h', 0, '%', k.hum_min, k.hum_max, rcHumColor, 5);
    if (!bt && !bh) return '';
    return `<div class="rng"><div class="rbars">${bt}${bh}</div></div>`;
  }

  _legendHtml() {
    const c = this._c, k = c.comfort, u = '°C';
    const full = c.color_mode === 'comfort' || c.color_mode === 'gradient';
    const sw = (col, t) => `<div class="lz"><span class="lf" style="background:${col}${full ? '' : ';width:4px;height:16px;border-radius:2px'}"></span><span>${t}</span></div>`;
    if (c.color_mode === 'off') return '<div class="leg"><div class="lh">Keine Farben aktiv.</div></div>';
    const temp = c.color_mode === 'gradient'
      ? sw(RC_COL.cold, `Farbverlauf von ${c.gradient.min} ${u} (blau) bis ${c.gradient.max} ${u} (rot)`)
      : [[RC_TC.ok, `Im Komfortbereich (${k.temp_min} bis ${k.temp_max} ${u})`], [RC_TC.warm, `Knapp darüber (bis ${this._fmt(k.temp_tol, 1)} ${u})`], [RC_TC.hot, 'Deutlich zu warm'], [RC_TC.cool, 'Knapp darunter'], [RC_TC.cold, 'Deutlich zu kalt']].map((x) => sw(x[0], x[1])).join('');
    const hum = [[RC_HC.ok, `Im Komfortbereich (${k.hum_min} bis ${k.hum_max} %)`], [RC_HC.wet, `Knapp darüber (bis ${k.hum_tol} %)`], [RC_HC.wetter, 'Deutlich zu feucht'], [RC_HC.dryish, 'Knapp darunter'], [RC_HC.dry, 'Deutlich zu trocken']].map((x) => sw(x[0], x[1])).join('');
    const ring = c.design === 'ringe' || this._favDesign() === 'ringe' ? '<div class="lh">Ringe: außen die Temperatur in feinen Abschnitten, innen die Feuchte. Blass ist die Skala, kräftig der Bereich bis zum aktuellen Wert.</div>' : '';
    return `<div class="leg"><div class="lt">Temperatur</div>${temp}<div class="lt">Feuchte</div>${hum}
      <div class="lt">Hinweis</div>${ring}<div class="lh">Komfortbereiche lassen sich je Raum im Editor ändern. Hervorgehobene Favoriten sind farbig umrandet. Antippen öffnet den Verlauf.</div></div>`;
  }

  // Favoritenbereich, Klappleiste „Alle Räume“ und Stockwerke (untereinander oder fortlaufend in der Reihe)
  _roomsHtml(groups, infos, cols) {
    const c = this._c;
    const favs = infos.filter((x) => x.fav), kept = new Set(favs.filter((x) => x.keep).map((x) => x.i));
    const floorFav = favs.length > 0 && c.fav_place === 'floor';
    const topList = c.fav_place === 'floor' ? [] : favs.filter((x) => kept.has(x.i));
    const fd = this._favDesign(), favK = this._fit(this._want(c.fav_cols) || this._want(c.columns) || 2, fd);
    if (c.floors_on === false) {
      // ohne Stockwerke: alle Räume in einem Raster, Favoriten nur ganz oben
      const top = favs.filter((x) => kept.has(x.i));
      let o = '';
      if (top.length && !this._favsHidden()) o += `<div class="favs">${this._grid(top, favK, fd, true)}</div>`;
      if (top.length) o += `<button class="fold tap" data-act="open" aria-expanded="${this._open}"><span></span>Alle Räume ${rcChev(this._open, 14)}<span></span></button>`;
      if (this._open || !top.length) o += `<div class="all">${this._grid(infos, cols)}</div>`;
      return o;
    }
    const shut = c.floor_fold ? groups.filter((g) => this._closed(g.name)).map((g) => g.name) : [];
    const idsOf = (g, only) => {
      const mine = g.rooms.filter((i) => infos[i].fav), closed = shut.includes(g.name) && !only;
      if (only) return mine.filter((i) => kept.has(i));
      if (closed) return floorFav && c.fav_floor_keep ? mine.filter((i) => kept.has(i)) : [];
      return floorFav ? [...mine, ...g.rooms.filter((i) => !infos[i].fav)] : g.rooms;
    };
    const kOf = (g) => this._fit(this._want(g.conf.cols) || this._want(c.columns) || 2);
    const des = c.design;
    const flow = c.floor_layout === 'flow';
    const draw = (list) => (flow ? this._flow(list, infos, cols, kOf) : list.map(([g, ids, only, fi]) => this._section(g, ids, only, fi, infos, kOf(g))).join(''));
    const all = groups.map((g, fi) => [g, idsOf(g, false), false, fi]);
    const withFav = groups.map((g, fi) => [g, idsOf(g, true), true, fi]).filter((x) => x[1].length);
    const hasFavs = topList.length > 0 || floorFav;
    let out = '';
    if (!this._favsHidden()) {
      if (topList.length) out += `<div class="favs">${this._grid(topList, favK, fd, true)}</div>`;
      if (!this._open && floorFav) out += draw(withFav);
    }
    if (hasFavs) out += `<button class="fold tap" data-act="open" aria-expanded="${this._open}"><span></span>Alle Räume ${rcChev(this._open, 14)}<span></span></button>`;
    if (this._open || !hasFavs) out += draw(all);
    return out;
  }

  // Eine Zeile Felder: bei 1 oder 2 je Zeile flache Zeilen, ab 3 Kacheln
  // Ein Raster Räume in der gewählten Darstellung; hl: alle Favoriten hervorheben (Favoritenbereich)
  _grid(list, k, d = this._c.design, hl = false) {
    if (d === 'felder' && k <= 2) return `<div class="frs" style="--n:${k}">${list.map((x) => this._flat(x, '', hl)).join('')}</div>`;
    return `<div class="grid g-${d}" style="--cols:${k}">${list.map((x, n) => this._item(d, k, x, '', Math.floor(n / k), hl)).join('')}</div>`;
  }
  _item(d, k, x, place, row, hl) {
    if (d === 'ringe') return this._ring(x, place, hl);
    if (d === 'kompakt') return this._cell(x, place, hl);
    return k <= 2 ? this._flat(x, place, hl) : this._tile(x, place, hl);
  }

  _tone(g, fi) { return rcColor(g.conf.color, '') || (this._c.floor_tone === 'same' ? RC_TONE_SAME : RC_TONES[fi % RC_TONES.length]); }
  _floorLabel(g, infos, fold, closed, sub = true, text = null) {
    const c = this._c, ic = g.conf.icon ? `<span class="fi">${rcSymHtml(g.conf.icon, rcStyle(g.conf.icon_style, c.icon_style), 'fsym', 16)}</span>` : '';
    const sum = text ?? (sub && c.floor_summary ? this._avg(g.rooms.map((i) => infos[i])) : '');
    return `${ic}<span class="fn ell">${rcEsc(g.conf.label || g.name)}</span>${sum ? `<span class="fs">${rcEsc(sum)}</span>` : ''}${fold ? `<span class="fc">${rcChev(!closed, 14)}</span>` : ''}`;
  }

  // Untereinander: jedes Stockwerk in voller Breite mit Kopfzeile
  _section(g, ids, only, fi, infos, k) {
    const c = this._c, fold = c.floor_fold && !only, closed = fold && this._closed(g.name);
    const tint = rcColor(g.conf.color, '');
    return `<section class="fl${tint ? ' tint' : ''}"${tint ? ` style="--t:${tint}"` : ''}><div class="fk${fold ? ' tap' : ''}"${fold ? ` data-act="floor" data-f="${rcEsc(g.name)}" role="button" aria-expanded="${!closed}"` : ''}>${this._floorLabel(g, infos, fold, closed)}</div>${ids.length ? this._grid(ids.map((i) => infos[i]), k, this._c.design, only) : ''}</section>`;
  }

  // Fortlaufend: 840 Spuren je Zeile (teilbar durch 1 bis 8), jedes Stockwerk hat eigene Felder je Zeile und kann eine Zeile mit anderen teilen.
  // Teile eines Stockwerks in aufeinanderfolgenden Zeilen werden zu einem Rahmen verbunden (_frames).
  _flow(list, infos, cols, kOf) {
    const c = this._c, des = c.design, gap = des === 'felder' ? (cols > 4 ? 10 : 12) : this._gap(des), join = c.floor_join !== false;
    let row = 0, o = 0, lim = RC_T, out = '', gid = 0;
    // Zeilen, in denen ein Stockwerk beginnt, bekommen oben Platz für den Namen; sonst bleiben die Zeilen eng
    const tall = new Set();
    const nextRow = () => { row += 1; o = 0; lim = RC_T; };
    const room = (w) => { if (o + w > lim) nextRow(); };
    list.forEach(([g, ids, only, fi], pos) => {
      const k = kOf(g), w = RC_T / k;
      if (pos > 0 && g.conf.new_row && (o || lim < RC_T)) nextRow();
      const fold = c.floor_fold && !only, closed = fold && this._closed(g.name), tone = this._tone(g, fi);
      // Durchschnitt im Schild nur so ausführlich, wie das Teilstück breit ist (nie angeschnitten): alles, nur Temperatur oder nur der Name
      const avgs = c.floor_summary && ids.length ? this._avg(g.rooms.map((i) => infos[i])) : '';
      const texts = [...new Set([avgs, avgs.split(' · ')[0], ''])];
      const lvl = (seg, first) => {
        const px = this._w ? (this._w - 28 + gap) * (seg.end - seg.start) / RC_T - gap - 12 : 1e4;
        const fix = 20 + String(g.conf.label || g.name).length * 6.8 + (g.conf.icon ? 20 : 0) + (fold && first ? 19 : 0);
        return texts.findIndex((t) => !t || fix + 5 + t.length * 5.9 <= px);
      };
      const legend = (first, text = '') => `<span class="lg${first ? '' : ' again'}${fold && first ? ' tap' : ''}"${fold && first ? ` data-act="floor" data-f="${rcEsc(g.name)}" role="button" aria-expanded="${!closed}"` : ''}>${this._floorLabel(g, infos, fold && first, closed, false, text)}</span>`;
      if (!ids.length) {
        // zugeklappt: ein Feld mit dem Durchschnitt des Stockwerks
        const cw = RC_T / k;
        room(cw);
        gid += 1;
        const sum = this._avg(g.rooms.map((i) => infos[i])) || 'zugeklappt';
        tall.add(row);
        out += `<div class="ff only@R${row}:1@" data-g="${gid}" style="--t:${tone};grid-row:${row + 1};grid-column:${o + 1} / span ${cw}">${legend(true)}<div class="fz${fold ? ' tap' : ''}"${fold ? ` data-act="floor" data-f="${rcEsc(g.name)}"` : ''}>${rcEsc(sum)}</div></div>`;
        o += cw;
        return;
      }
      const segs = [];
      let rest = ids;
      // unvollständige Zeile oben: nimmt das rechte Ende des freien Platzes, die Zeilen darunter sind voll
      const rem = g.conf.lead === 'start' && ids.length > k ? ids.length % k : 0;
      if (rem) {
        const pw = rem * w;
        room(pw);
        const st = lim - pw;
        segs.push({ row, start: st, end: lim, ids: ids.slice(0, rem).map((id, j) => [id, st + j * w]) });
        nextRow();
        rest = ids.slice(rem);
      }
      rest.forEach((id) => {
        room(w);
        const last = segs[segs.length - 1];
        if (last && last.row === row) { last.end = o + w; last.ids.push([id, o]); } else segs.push({ row, start: o, end: o + w, ids: [[id, o]] });
        o += w;
      });
      // letzte Zeile rechtsbündig: der freie Platz links bleibt in dieser Zeile für das nächste Stockwerk
      if (g.conf.right && segs.length > 1) {
        const last = segs[segs.length - 1], edge = Math.max(...segs.slice(0, -1).map((x) => x.end)), shift = edge - last.end;
        if (shift > 0) {
          last.start += shift; last.end += shift; last.ids.forEach((x) => { x[1] += shift; });
          if (last.start > 0) { o = 0; lim = last.start; } else o = last.end;
        }
      }
      segs.forEach((sg, i) => {
        const up = segs[i - 1];
        sg.up = join && !only && up && up.row === sg.row - 1 && Math.min(up.end, sg.end) > Math.max(up.start, sg.start);
      });
      // der Durchschnitt steht am ersten Teilstück, in das am meisten davon passt
      const lv = segs.map((sg, si) => (sg.up ? 9 : lvl(sg, si === 0))), at0 = lv.indexOf(Math.min(...lv));
      segs.forEach((sg, si) => {
        if (!sg.up) { gid += 1; tall.add(sg.row); }
        out += `<div class="ff@R${sg.row}:${sg.up ? 0 : 1}@" data-g="${gid}" style="--t:${tone};grid-row:${sg.row + 1};grid-column:${sg.start + 1} / ${sg.end + 1}">${sg.up ? '' : legend(si === 0, si === at0 ? texts[lv[si]] : '')}</div>`;
        sg.ids.forEach(([i, at]) => {
          const place = `grid-row:${sg.row + 1};grid-column:${at + 1} / span ${w};`;
          out += this._item(des, k, infos[i], place, sg.row, only).replace(/^<div class="(fr|t|ro|cp) /, `<div class="$1@R${sg.row}:${sg.up ? 0 : 1}@ `);
        });
      });
    });
    out = out.replace(/@R(\d+):(\d)@/g, (m, r, st) => (tall.has(Number(r)) ? (st === '1' ? ' lr' : ' up') : ''));
    return `<div class="flow d-${des}" style="--g:${gap}px"><svg class="fsvg" aria-hidden="true"></svg>${out}</div>`;
  }

  // Ein Umriss je Gruppe verbundener Teile (Ecken gerundet)
  _frames() {
    const flow = this.shadowRoot?.querySelector('.flow');
    if (!flow) { if (this._fro) { this._fro.disconnect(); this._fro = null; this._froEl = null; } return; }
    const draw = () => {
      const svg = flow.querySelector('.fsvg');
      if (!svg) return;
      const base = flow.getBoundingClientRect(), groups = new Map();
      flow.querySelectorAll('.ff').forEach((el) => {
        const b = el.getBoundingClientRect(), g = el.dataset.g;
        if (!groups.has(g)) groups.set(g, { tone: el.style.getPropertyValue('--t'), rects: [] });
        groups.get(g).rects.push({ l: b.left - base.left + 0.5, r: b.right - base.left - 0.5, t: b.top - base.top + 0.5, b: b.bottom - base.top - 0.5 });
      });
      const html = [...groups.values()].filter((g) => g.rects.every((r) => r.r > r.l)).map((g) => `<path class="fp" style="--t:${g.tone}" d="${rcOutline(g.rects)}"/>`).join('');
      if (svg.innerHTML !== html) svg.innerHTML = html;
    };
    draw();
    if (this._froEl !== flow && window.ResizeObserver) {
      if (this._fro) this._fro.disconnect();
      this._fro = new ResizeObserver(draw);
      this._fro.observe(flow);
      this._froEl = flow;
    }
  }

  _v(x) { return Number.isFinite(x); }

  _sym(x, size) { return this._c.show_icons ? rcSymHtml(x.s.icon || rcGuess(x.name), x.s.style, 'sym', size) : ''; }

  // Ein Wert mit Farbstreifen (Temperatur und Feuchte gleich groß, weitere Werte kleiner)
  _vb(x, col, num, unit, cls = '', ic = '', title = '') {
    const sp = x.dots && col && col !== RC_COL.off ? ` style="--s:${col}"` : '';
    return `<span class="v ${cls}${sp ? ' sp' : ''}"${sp}${title ? ` title="${title}"` : ''}>${ic ? this._icon(ic, 13) : ''}<b>${num}</b>${unit ? `<small>${rcEsc(unit)}</small>` : ''}</span>`;
  }
  _vals(x) {
    const o = [], f = (v, d) => (this._v(v) ? this._fmt(v, d) : '–');
    if (x.showT) o.push(this._vb(x, x.full ? '' : x.tc, f(x.t, 1), x.tU, '', '', 'Temperatur'));
    if (x.showH) o.push(this._vb(x, x.hc, f(x.h, 0), x.hU, '', '', 'Luftfeuchte'));
    const k = [];
    if (x.showM) k.push(this._vb(x, x.mc, f(x.m, 0), '%', 'k', 'mdi:mushroom-outline', 'Schimmelindikator'));
    if (x.showD) k.push(this._vb(x, '', f(x.dp, 1), '°C', 'k', 'mdi:water-thermometer-outline', 'Taupunkt'));
    return { main: o.join(''), extra: k.join('') };
  }
  _bg(x) { return x.full && x.showT && this._v(x.t) ? `background:${x.tc};` : ''; }
  _cls(x, hl) { return `${this._v(x.t) || this._v(x.h) ? '' : ' na'}${x.full && x.showT && this._v(x.t) ? ' col' : ''}${(hl ? x.fav : x.mark) ? ' hl' : ''}`; }
  _style(x, place) { const s = place + this._bg(x); return s ? ` style="${s}"` : ''; }

  _bat(x) {
    return x.showB && x.lowBat ? `<span class="bat" title="Batterie schwach: ${this._fmt(x.b, 0)} %">${this._icon('mdi:battery-low', 16)}</span>` : '';
  }

  _tile(x, place = '', hl = false) {
    const v = this._vals(x), br = x.label.includes('|');
    return `<div class="t tap${this._cls(x, hl)}${this._c.show_icons ? ' si' : ''}" data-act="room" data-r="${x.i}"${this._style(x, place)} role="button" tabindex="0"><div class="ti">
      ${this._sym(x, 22)}<div class="tn"><span class="${br ? 'two' : 'ell'}">${rcLabel(x.label)}</span>${this._bat(x)}</div>
      <div class="vs">${v.main}</div>${v.extra ? `<div class="vk">${v.extra}</div>` : ''}</div></div>`;
  }

  // Flache Zeile (bei 1 oder 2 Feldern je Zeile): Symbol, Name, Werte
  _flat(x, place = '', hl = false) {
    const v = this._vals(x);
    return `<div class="fr tap${this._cls(x, hl)}" data-act="room" data-r="${x.i}"${this._style(x, place)} role="button" tabindex="0">
      <div class="fw">${this._sym(x, 20)}<span class="zn"><span class="ell">${rcEsc(rcPlain(x.label))}</span>${this._bat(x)}</span>${v.extra ? `<span class="zx">${v.extra}</span>` : ''}<span class="zv">${v.main}</span></div></div>`;
  }

  // Ring: außen breiter die Temperatur (in feinen Abschnitten), innen schmal die Feuchte, beide Werte in der Mitte
  _ring(x, place = '', hl = false) {
    const s = x.s, S = 64, C = S / 2, grey = s.mode === 'off';
    const sc = rcScale(s);
    const T = this._v(x.t), H = this._v(x.h);
    let g = '';
    if (x.showH || x.showT) {
      if (x.showH) g += rcSegRing(C, x.showT ? 22.5 : 28, 3, ...sc.h, x.h, false, grey, 0.5);
      if (x.showT) g += rcSegRing(C, 28, 5.5, ...sc.t, x.t, true, grey, 0.7);
    }
    const tv = x.showT ? `<text x="${C}" y="${x.showH ? C + 1 : C + 4.5}" text-anchor="middle" class="rt">${T ? this._fmt(x.t) : '–'}<tspan class="ru" dx=".5" dy="-4.5">°C</tspan></text>` : '';
    const hv = x.showH ? `<text x="${C}" y="${x.showT ? C + 13 : C + 4.5}" text-anchor="middle" class="${x.showT ? 'rh' : 'rt'}">${H ? this._fmt(x.h, 0) : '–'} %</text>` : '';
    return `<div class="ro tap${this._cls(x, hl).replace(' col', '')}" data-act="room" data-r="${x.i}"${place ? ` style="${place}"` : ''} role="button" tabindex="0"><svg viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" aria-hidden="true">${g}${tv}${hv}</svg><div class="rn"><span>${rcLabel(x.label)}</span>${this._bat(x)}</div></div>`;
  }

  // Kompakt: Kachel mit Name, Temperatur, zwei Mini-Skalen (oben Temperatur, unten Feuchte) und Feuchte
  _cell(x, place = '', hl = false) {
    const sc = rcScale(x.s), off = x.s.mode === 'off';
    return `<div class="cp tap${this._cls(x, hl).replace(' col', '')}" data-act="room" data-r="${x.i}"${place ? ` style="${place}"` : ''} role="button" tabindex="0"><div class="ci"><div class="cn"><span>${rcLabel(x.label)}</span></div>${
      x.showT ? `<b>${this._v(x.t) ? this._fmt(x.t) : '–'}<small>°</small></b>` : ''}${x.showT ? rcMiniBar(sc.t, x.t, 0.75, off) : ''}${x.showH ? rcMiniBar(sc.h, x.h, 0.55, off) : ''}${
      x.showH ? `<span class="ch">${this._v(x.h) ? this._fmt(x.h, 0) : '–'} %</span>` : ''}${this._bat(x)}</div></div>`;
  }

  // ---------- Bedienung ----------
  _bind() {
    this._bound = true;
    const act = (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      const a = el.dataset.act;
      if (a === 'floor') this._toggleFloor(el.dataset.f);
      else if (a === 'info') { this._legend = !this._legend; this._render(); }
      else if (a === 'head') this._tapHead();
      else if (a === 'open') { this._open = !this._open; this._save('open', this._open); this._render(); }
      else if (a === 'room') this._openRoom(Number(el.dataset.r));
    };
    this.shadowRoot.addEventListener('click', act);
    this.shadowRoot.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(e); } });
  }

  _openRoom(i) {
    const r = this._c.rooms[i];
    if (!r || this._c.tap_action === 'none') return;
    if (this._c.tap_action === 'more-info') {
      const id = r.temperature || r.humidity;
      if (id) this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: id } }));
      return;
    }
    if (this._dlg) this._dlg.close();
    const dlg = document.createElement('room-climate-dialog');
    dlg.spec = {
      title: this._roomName(r),
      render: (d) => this._dlgHtml(i, d),
      act: (a, d, el) => {
        if (a === 'hours') { this._dlgHours = Number(el.dataset.h); d.update(); }
        if (a === 'more') { const id = r.temperature || r.humidity; this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: id } })); }
      },
      tip: (d, ev) => this._dlgTip(d, ev),
    };
    dlg.style.setProperty('--acc', rcColor(this._c.accent_color));
    dlg.onclose = () => { this._dlg = null; };
    this._dlgHours = Number(this._c.history_hours) || 24;
    this._dlg = dlg;
    document.body.appendChild(dlg);
  }

// ---------- Verlauf ----------
  async _fetchHistory(ids, hours) {
    const end = new Date(), start = new Date(end.getTime() - hours * 3600000);
    const r = await this._hass.callWS({
      type: 'history/history_during_period', start_time: start.toISOString(), end_time: end.toISOString(),
      entity_ids: ids, minimal_response: true, no_attributes: true, significant_changes_only: false,
    });
    return ids.map((id) => (r?.[id] || []).map((e) => [((e.lu ?? e.lc) || 0) * 1000, parseFloat(e.s)]).filter((p) => Number.isFinite(p[1])));
  }
  _histData(key, ids, hours) {
    const h = this._hist[key];
    const same = h && h.hours === hours && h.ids === ids.join();
    if (!(same && Date.now() - h.ts < 300000) && !(h && h.loading) && this._hass) {
      this._hist[key] = { ...(h || {}), loading: true };
      this._fetchHistory(ids, hours).then((data) => {
        this._hist[key] = { data, ts: Date.now(), hours, ids: ids.join(), loading: false };
        if (this._dlg) this._dlg.update();
      }).catch(() => { this._hist[key] = { ...(this._hist[key] || {}), loading: false, ts: Date.now(), hours, ids: ids.join(), data: ids.map(() => []) }; if (this._dlg) this._dlg.update(); });
    }
    return same ? h.data : null;
  }

  _dlgHtml(i, d) {
    const r = this._c.rooms[i];
    const x = this._info(r, i);
    const hours = this._dlgHours;
    const ids = [r.temperature, r.humidity].filter(Boolean);
    const data = ids.length ? this._histData(`${i}`, ids, hours) : [];
    const w = d.width();
    const chips = [[6, '6 h'], [24, '24 h'], [72, '3 T'], [168, '7 T']].map(([h, t]) => `<button class="pc tap${h === hours ? ' an' : ''}" data-act="hours" data-h="${h}">${t}</button>`).join('');
    const cur = `<div class="wz">${x.showT || r.temperature ? `<div class="wb" style="background:${x.tc}"><div class="wl">Temperatur</div><div class="ww">${this._v(x.t) ? `${this._fmt(x.t)} ${rcEsc(x.tU)}` : '–'}</div></div>` : ''}${r.humidity ? `<div class="wb" style="background:${x.hc}"><div class="wl">Feuchte</div><div class="ww">${this._v(x.h) ? `${this._fmt(x.h, 0)} ${rcEsc(x.hU)}` : '–'}</div></div>` : ''}${r.mold ? `<div class="wb" style="background:${x.mc}"><div class="wl">Schimmel</div><div class="ww">${this._v(x.m) ? `${this._fmt(x.m, 0)} %` : '–'}</div></div>` : ''}${this._v(x.dp) ? `<div class="wb neutral"><div class="wl">Taupunkt</div><div class="ww">${this._fmt(x.dp)} °C</div></div>` : ''}</div>`;
    let chart;
    if (!ids.length) chart = '<div class="cb leer">Keine Sensoren eingestellt.</div>';
    else if (!data) chart = '<div class="cb leer">Verlauf wird geladen …</div>';
    else chart = this._chart(r, data, w, hours);
    return `${cur}<div class="pz">${chips}</div><div class="tip" data-tip>&nbsp;</div>${chart}<button class="mi tap" data-act="more">Weitere Details</button>`;
  }

  _chart(r, data, w, hours) {
    const ts = r.temperature ? data[0] : [], hs = r.humidity ? data[r.temperature ? 1 : 0] : [];
    if (!ts.length && !hs.length) return '<div class="cb leer">Keine Verlaufsdaten.</div>';
    const H = 190, pl = 34, pr = 34, pt = 8, pb = 22, W = Math.max(240, w);
    const now = Date.now(), x0 = now - hours * 3600000;
    const X = (t) => pl + (Math.max(x0, t) - x0) / (now - x0) * (W - pl - pr);
    const span = (a) => (a.length ? [Math.min(...a.map((p) => p[1])), Math.max(...a.map((p) => p[1]))] : null);
    const tr = span(ts), hr = span(hs);
    const tt = tr ? rcTicks(tr[0], tr[1]) : null, ht = hr ? rcTicks(hr[0], hr[1]) : null;
    const Yt = (v) => pt + (1 - (v - tt[0]) / ((tt[2] - tt[0]) || 1)) * (H - pt - pb);
    const Yh = (v) => pt + (1 - (v - ht[0]) / ((ht[2] - ht[0]) || 1)) * (H - pt - pb);
    const acc = this._c.accent_color || RC_COL.accent;
    const ext = (a) => (a.length ? [...a, [now, a[a.length - 1][1]]] : a);
    const lang = this._hass?.locale?.language || 'de';
    const lab = (t) => new Date(t).toLocaleString(lang, hours > 48 ? { day: '2-digit', month: '2-digit' } : { hour: '2-digit', minute: '2-digit' });
    let g = '';
    (tt || ht).forEach((_, k) => {
      const y = pt + k / 2 * (H - pt - pb);
      g += `<line x1="${pl}" x2="${W - pr}" y1="${y}" y2="${y}" class="gl"/>`;
      const nf = (v) => this._fmt(v, Number.isInteger(v) ? 0 : 1);
      if (tt) g += `<text x="${pl - 4}" y="${y + 4}" text-anchor="end" class="ax" fill="${acc}">${nf(tt[2 - k])}</text>`;
      if (ht) g += `<text x="${W - pr + 4}" y="${y + 4}" class="ax" fill="${RC_COL.hum}">${nf(ht[2 - k])}</text>`;
    });
    [0, 0.5, 1].forEach((f, k) => { g += `<text x="${pl + f * (W - pl - pr)}" y="${H - 6}" text-anchor="${k === 0 ? 'start' : k === 2 ? 'end' : 'middle'}" class="ax">${lab(x0 + f * (now - x0))}</text>`; });
    if (ts.length) g += `<path d="${rcPath(ext(ts), X, Yt)}" fill="none" stroke="${acc}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    if (hs.length) g += `<path d="${rcPath(ext(hs), X, Yh)}" fill="none" stroke="${RC_COL.hum}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    g += `<line class="cur" data-cur x1="0" x2="0" y1="${pt}" y2="${H - pb}" style="opacity:0"/>`;
    this._cd = { ts, hs, x0, now, pl, pr, W, X };
    return `<div class="cb"><svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" data-chart style="touch-action:pan-y">${g}</svg></div>`;
  }

  _dlgTip(d, ev) {
    const cd = this._cd; if (!cd) return;
    const svg = d.shadowRoot.querySelector('[data-chart]');
    const tip = d.shadowRoot.querySelector('[data-tip]');
    const cur = d.shadowRoot.querySelector('[data-cur]');
    if (!svg || !tip) return;
    const rect = svg.getBoundingClientRect();
    if (ev.type === 'pointerleave' || ev.type === 'pointercancel') { tip.innerHTML = '&nbsp;'; if (cur) cur.style.opacity = 0; return; }
    const px = (ev.clientX - rect.left) / rect.width * cd.W;
    const t = cd.x0 + (px - cd.pl) / (cd.W - cd.pl - cd.pr) * (cd.now - cd.x0);
    if (t < cd.x0 || t > cd.now) return;
    const at = (a) => { let b = null; for (const p of a) { if (p[0] <= t) b = p; else break; } return b; };
    const a = at(cd.ts), b = at(cd.hs);
    const lang = this._hass?.locale?.language || 'de';
    tip.textContent = `${new Date(t).toLocaleString(lang, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}${a ? ` · ${this._fmt(a[1])} °C` : ''}${b ? ` · ${this._fmt(b[1], 0)} %` : ''}`;
    if (cur) { cur.setAttribute('x1', cd.X(t)); cur.setAttribute('x2', cd.X(t)); cur.style.opacity = 1; }
  }
}

// ---------- Pop-up ----------
class RoomClimateDialog extends HTMLElement {
  connectedCallback() {
    if (this._ready) return;
    this._ready = true;
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `<style>${RC_CSS}${RC_DLG_CSS}</style><div class="hg"></div><div class="box" role="dialog" aria-modal="true">
      <div class="dk"><span class="dt"></span><button class="zu" title="Schließen" aria-label="Schließen"><ha-icon icon="mdi:close"></ha-icon></button></div><div class="inhalt"></div></div>`;
    this.shadowRoot.querySelector('.dt').textContent = this.spec.title || '';
    this.shadowRoot.querySelector('.hg').addEventListener('click', () => this.close());
    this.shadowRoot.querySelector('.zu').addEventListener('click', () => this.close());
    this._esc = (e) => { if (e.key === 'Escape') this.close(); };
    window.addEventListener('keydown', this._esc);
    const inh = this.shadowRoot.querySelector('.inhalt');
    inh.addEventListener('click', (e) => { const el = e.target.closest('[data-act]'); if (el) this.spec.act(el.dataset.act, this, el); });
    ['pointermove', 'pointerdown', 'pointerleave', 'pointercancel'].forEach((n) => inh.addEventListener(n, (e) => { if (e.target.closest('[data-chart]') || n.endsWith('leave') || n.endsWith('cancel')) this.spec.tip(this, e); }));
    this._html = '';
    this.update();
  }

  width() { return this.shadowRoot?.querySelector('.inhalt')?.clientWidth || 320; }

  update() {
    if (!this._ready) return;
    const html = this.spec.render(this);
    if (html !== this._html) { this._html = html; rcPatch(this.shadowRoot.querySelector('.inhalt'), html); }
  }

  close() {
    window.removeEventListener('keydown', this._esc);
    this.remove();
    if (this.onclose) this.onclose();
  }
}

const RC_CSS = `
  :host { display:block; }
  ha-card { padding:12px 14px; }
  .rc { display:flex; flex-direction:column; color:var(--primary-text-color); font-size:12px; --acc:#5B9BD5; --hl:#FFE8A2; --soft:var(--secondary-background-color, #EDEDED); }
  .tap { cursor:pointer; -webkit-tap-highlight-color:transparent; user-select:none; -webkit-user-select:none; }
  .ell { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0; }
  .leer { opacity:.6; padding:12px 0; text-align:center; }
  .kt:has(+ .rng) { flex:0 1 auto; max-width:52%; }
  .kopf { display:flex; align-items:center; gap:10px; min-height:40px; }
  .ksym { display:flex; flex:none; width:38px; height:38px; align-items:center; justify-content:center; }
  .ksym .hsym { width:38px; height:38px; object-fit:contain; } .ksym .ln { color:var(--acc); }
  .kt { flex:1 1 auto; min-width:0; display:flex; flex-direction:column; }
  .kn { font-size:16px; font-weight:600; line-height:1.25; }
  .ks { font-size:12px; color:var(--secondary-text-color); font-variant-numeric:tabular-nums; }
  .chip { background:none; border:1px solid var(--divider-color); border-radius:50%; width:32px; height:32px; padding:0; display:flex; align-items:center; justify-content:center; color:var(--primary-text-color); cursor:pointer; flex:none; }
  .chip.an { border-color:var(--acc); color:var(--acc); }
  .leg { border:1px solid var(--divider-color); border-radius:10px; padding:8px 10px; margin:8px 0 2px; font-size:12px; }
  .lt { font-weight:500; margin:6px 0 3px; } .lt:first-child { margin-top:0; }
  .lz { display:flex; align-items:center; gap:8px; margin:2px 0; } .lf { width:14px; height:14px; border-radius:4px; flex:none; }
  .lh { opacity:.75; }
  .favs { margin-top:10px; }
  .fold { width:100%; margin-top:10px; background:none; border:0; padding:4px 0; display:flex; align-items:center; gap:6px; color:var(--secondary-text-color); font:inherit; font-size:12px; font-weight:600; }
  .fold span { flex:1; height:1px; background:linear-gradient(90deg,transparent,#8888884d,transparent); }
  .fold svg { flex:none; }
  /* Untereinander */
  .fl { margin-top:10px; padding:2px 6px 6px; border-radius:16px; box-shadow:inset 0 0 0 1px var(--divider-color); }
  .fl.tint { background:color-mix(in srgb,var(--t) 12%,transparent); box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--t) 55%,transparent); }
  .fk { display:flex; align-items:center; gap:8px; min-height:34px; padding:0 4px; color:var(--secondary-text-color); }
  .fi { display:flex; flex:none; } .fi .fsym { width:18px; height:18px; object-fit:contain; } .fi .ln { color:var(--acc); }
  .fn { font-size:13px; font-weight:600; color:var(--primary-text-color); }
  .fs { flex:1; text-align:right; font-size:12px; white-space:nowrap; font-variant-numeric:tabular-nums; }
  .fc { display:flex; flex:none; }
  .grid { display:grid; grid-template-columns:repeat(var(--cols,3), minmax(0,1fr)); gap:8px; }
  .frs { display:grid; grid-template-columns:repeat(var(--n,1), minmax(0,1fr)); gap:6px 8px; }
  /* Fortlaufend: 840 Spuren je Zeile, Rahmen als ein Umriss je Stockwerk */
  .flow { position:relative; display:grid; grid-template-columns:repeat(840,minmax(0,1fr)); column-gap:0; row-gap:10px; margin:4px calc(var(--g,12px) / -2) 4px; }
  .flow .t, .flow .fr, .flow .ro, .flow .cp { z-index:1; margin:0 calc(var(--g,12px) / 2); }
  .flow .lr { margin-top:22px; }
  .flow.d-kompakt { row-gap:8px; } .flow.d-ringe { row-gap:8px; }
  .flow .up { margin-bottom:22px; }
  .flow .ff.up { margin-bottom:18px; }
  .ff { position:relative; margin:-4px calc(var(--g,12px) / 2 - 4px); }
  .ff.lr { margin-top:18px; }
  .fsvg { position:absolute; left:0; top:0; width:100%; height:100%; overflow:visible; pointer-events:none; z-index:0; }
  .fp { fill:color-mix(in srgb,var(--t) 12%,transparent); stroke:color-mix(in srgb,var(--t) 60%,transparent); stroke-width:1; }
  .lg { position:absolute; left:10px; top:-16px; z-index:2; max-width:calc(100% - 12px); display:flex; align-items:center; gap:4px; box-sizing:border-box; height:20px; padding:0 7px; border-radius:10px;
    background:color-mix(in srgb,var(--t) 45%,var(--card-background-color,#fff)); color:var(--primary-text-color); font-size:11px; font-weight:700; white-space:nowrap; overflow:hidden; }
  .lg .fn { flex:none; font-size:11px; font-weight:700; } .lg .fs { flex:0 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; text-align:left; font-size:11px; font-weight:500; opacity:.8; } .lg .fi .fsym { width:15px; height:15px; }
  .lg.again { opacity:.65; font-weight:600; }
  .ff.only { align-self:stretch; display:flex; margin:0 calc(var(--g,12px) / 2); min-height:44px; }
  .ff.only.lr { margin-top:22px; }
  .fz { flex:1; display:flex; align-items:center; justify-content:center; padding:10px 8px 6px; font-size:12px; color:var(--secondary-text-color); font-variant-numeric:tabular-nums; position:relative; z-index:1; text-align:center; }
  /* Kachel */
  .t { container-type:inline-size; position:relative; border-radius:12px; background:var(--soft); color:var(--primary-text-color); min-width:0; box-sizing:border-box; }
  .t.col, .fr.col { color:#000; } .t.na, .fr.na { opacity:.6; }
  .ti { display:grid; grid-template-columns:auto minmax(0,1fr); grid-template-areas:"s n" "v v" "k k"; align-items:center; gap:4px 8px; padding:8px 10px 9px; }
  .t:not(.si) .ti { grid-template-areas:"n n" "v v" "k k"; }
  .sym { grid-area:s; width:28px; height:28px; object-fit:contain; flex:none; display:flex; align-items:center; justify-content:center; pointer-events:none; }
  .ln { color:var(--acc); } .col .ln { color:#000; }
  .tn { grid-area:n; display:flex; align-items:center; gap:4px; font-size:13px; font-weight:500; min-width:0; }
  .vs { grid-area:v; display:flex; gap:4px 12px; }
  .vk { grid-area:k; display:flex; flex-wrap:wrap; gap:2px 10px; }
  @container (min-width: 190px) {
    .t.si .ti { grid-template-areas:"s n" "s v" "s k"; column-gap:10px; }
    .t.si .sym { width:46px; height:46px; }
  }
  .v { display:inline-flex; align-items:baseline; gap:2px; white-space:nowrap; font-variant-numeric:tabular-nums; }
  .v b { font-size:19px; font-weight:600; line-height:1.15; } .v small { font-size:11px; opacity:.75; }
  .v.sp { padding-left:7px; box-shadow:inset 3px 0 0 0 var(--s); border-radius:1px; }
  .v.k { align-items:center; gap:3px; opacity:.85; } .v.k b { font-size:12px; font-weight:500; }
  .bat { display:flex; flex:none; color:var(--error-color, #c33); }
  /* Flache Zeile */
  .fr { container-type:inline-size; position:relative; border-radius:12px; background:var(--soft); min-width:0; box-sizing:border-box; }
  .fw { display:flex; align-items:center; gap:8px; padding:0 12px 0 10px; min-height:46px; box-sizing:border-box; }
  .fr .sym { width:30px; height:30px; }
  .zn { flex:1; min-width:0; display:flex; align-items:center; gap:4px; font-size:13.5px; font-weight:500; }
  .zx { display:flex; align-items:center; gap:8px; flex:none; }
  .zv { display:flex; align-items:center; gap:10px; flex:none; }
  .zv .v b { font-size:16px; }
  /* schmale flache Zeile: Name oben, Werte darunter, damit der Name lesbar bleibt */
  @container (max-width: 230px) { .fw { flex-wrap:wrap; align-content:center; row-gap:1px; padding:6px 10px 7px 9px; } .fr .sym { width:24px !important; height:24px !important; } .zn { flex:1 1 calc(100% - 34px); font-size:13px; } .zv { flex:1 1 100%; gap:10px; } }
  @container (max-width: 250px) { .fr .zx { display:none; } .fw { gap:6px; padding-left:8px; padding-right:10px; } .zv { gap:7px; } .zv .v b { font-size:15px; } .fr .sym { width:26px; height:26px; } }
  /* Favoriten: Hervorhebung wie bei Shutter Plan */
  .t.hl, .fr.hl { box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--hl) var(--hlc,75%),transparent); }
  .t.hl:not(.col), .fr.hl:not(.col) { background:linear-gradient(165deg,color-mix(in srgb,var(--hl) var(--hla,22%),var(--soft)),color-mix(in srgb,var(--hl) var(--hlb,5%),var(--soft))); }
  .tn .two { display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; line-height:1.2; }
  /* Balken rechts in der Kopfzeile */
  .rng { container-type:inline-size; flex:1 1 0; min-width:96px; }
  .rng + .chip { margin-left:4px; }
  .rbars { display:flex; flex-direction:column; gap:22px; padding:4px 3px 14px; }
  .bw { display:flex; align-items:center; gap:8px; height:7px; } .bw .bar { flex:1; min-width:0; }
  .bo { flex:none; min-width:52px; font-size:12px; font-weight:600; font-variant-numeric:tabular-nums; white-space:nowrap; }
  .bar { position:relative; height:7px; border-radius:4px; background:color-mix(in srgb,var(--secondary-text-color) 18%,transparent); }
  .bar .z { position:absolute; top:0; bottom:0; border-radius:4px; opacity:.45; }
  .bar .m { position:absolute; top:-4px; width:5px; height:15px; margin-left:-2.5px; border-radius:3px; box-shadow:0 0 0 2px var(--card-background-color, #fff); }
  .bar small { position:absolute; top:11px; font-size:10px; color:var(--secondary-text-color); max-width:50%; font-variant-numeric:tabular-nums; }
  .bar small i { font-style:normal; }
  @container (max-width: 235px) { .bar small i { display:none; } }
  .bar .bl { left:0; } .bar .br { right:0; text-align:right; }
  /* Ringe */
  .grid.g-ringe { gap:8px 6px; } .grid.g-kompakt { gap:6px 4px; }
  .ro { display:flex; flex-direction:column; align-items:center; min-width:0; border-radius:12px; }
  .ro svg { display:block; flex:none; }
  .ro .mk { fill:var(--primary-text-color); } .dark .ro .mk { fill:#fff; }
  .rt { font-size:12.5px; font-weight:600; fill:var(--primary-text-color); font-variant-numeric:tabular-nums; }
  .rt .ru { font-size:7px; font-weight:400; fill:var(--secondary-text-color); }
  .rh { font-size:9.5px; fill:var(--secondary-text-color); font-variant-numeric:tabular-nums; }
  .rn { display:flex; align-items:flex-start; justify-content:center; gap:2px; max-width:100%; min-height:24px; margin-top:1px; font-size:10.5px; font-weight:600; line-height:12px; text-align:center; }
  .rn span { display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; overflow-wrap:anywhere; }
  .rn .bat ha-icon { --mdc-icon-size:12px !important; }
  .ro.hl .rn { color:color-mix(in srgb,var(--hl) 55%,#000); } .dark .ro.hl .rn { color:color-mix(in srgb,var(--hl) var(--hlc,75%),var(--primary-text-color)); }
  .ro.hl svg { border-radius:50%; background:radial-gradient(circle,color-mix(in srgb,var(--hl) var(--hla,22%),transparent) 0 48%,transparent 70%); }
  /* Kompakt */
  .cp { container-type:inline-size; min-width:0; border-radius:10px; background:var(--soft); }
  .ci { position:relative; display:flex; flex-direction:column; align-items:center; padding:5px 4px 6px; font-variant-numeric:tabular-nums; }
  .cn { display:flex; align-items:center; justify-content:center; width:calc(100% + 6px); height:22px; font-size:9.6px; line-height:10.5px; letter-spacing:-.1px; text-align:center; color:color-mix(in srgb,var(--primary-text-color) 80%,transparent); }
  .cn span { display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; overflow-wrap:anywhere; }
  .ci b { font-size:13px; font-weight:600; line-height:16px; } .ci small { font-size:.65em; font-weight:400; opacity:.75; margin-left:1px; }
  .ch { font-size:10.5px; line-height:13px; color:var(--secondary-text-color); }
  .mb { position:relative; align-self:stretch; height:4px; margin:3px 1px; }
  .mb i { position:absolute; inset:0; display:flex; gap:1px; border-radius:2px; overflow:hidden; } .mb u { min-width:0; }
  .mb em { position:absolute; top:-1.5px; width:7px; height:7px; margin-left:-3.5px; border-radius:50%; background:var(--primary-text-color); } .dark .mb em { background:#fff; }
  .ci .bat { position:absolute; right:1px; top:1px; } .ci .bat ha-icon { --mdc-icon-size:12px !important; }
  .cp.hl { box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--hl) var(--hlc,75%),transparent); }
  @container (max-width: 44px) { .ci { padding-left:3px; padding-right:3px; } .cn { font-size:8.6px; letter-spacing:-.25px; } .ci b { font-size:12.5px; line-height:15px; } .ch { font-size:10px; } }
  @container (min-width: 72px) { .ci { padding:7px 8px 8px; } .cn { font-size:12px; line-height:13px; height:27px; letter-spacing:0; } .ci b { font-size:17px; line-height:21px; } .ch { font-size:12.5px; line-height:16px; } .mb { height:5px; margin:3px 0; } .mb em { width:8px; height:8px; } }
  .all { margin-top:8px; }
  /* schmale Kacheln (viele je Zeile): kleiner, bei sehr schmalen Werte untereinander */
  @container (max-width: 165px) { .vs { flex-direction:column; gap:1px; } }
  @container (max-width: 130px) {
    .ti { padding:6px 7px 7px; gap:3px 6px; } .tn { font-size:11.5px; } .sym { width:22px; height:22px; }
    .v b { font-size:15px; } .v small { font-size:10px; } .vk { gap:1px 6px; } .v.k b { font-size:11px; }
  }
  @container (max-width: 92px) { .t.si .ti { grid-template-areas:"s s" "n n" "v v" "k k"; } .ti { padding:5px 5px 6px; } .v b { font-size:13px; } .v small { font-size:9px; } .v.sp { padding-left:5px; } .vk { display:none; } }
`;

const RC_DLG_CSS = `
  :host { position:fixed; inset:0; z-index:9999; display:flex; align-items:center; justify-content:center; font-family:var(--paper-font-body1_-_font-family, Roboto, sans-serif); --acc:#5B9BD5; }
  .hg { position:absolute; inset:0; background:rgba(0,0,0,.5); }
  .box { position:relative; background:var(--card-background-color, #fff); color:var(--primary-text-color); border-radius:16px; width:min(94vw, 460px); max-height:88vh; overflow:auto; padding:12px 14px 14px; box-sizing:border-box; font-size:13px; }
  .dk { display:flex; align-items:center; gap:8px; margin-bottom:8px; } .dt { flex:1; font-size:16px; font-weight:500; }
  .zu { background:none; border:none; color:var(--primary-text-color); cursor:pointer; width:36px; height:36px; display:flex; align-items:center; justify-content:center; padding:0; }
  .wz { display:flex; gap:6px; margin-bottom:8px; }
  .wb { flex:1; border-radius:10px; padding:6px 8px; color:#000; min-width:0; }
  .wb.neutral { background:var(--secondary-background-color, #EDEDED); color:var(--primary-text-color); }
  .wl { font-size:11px; } .ww { font-size:16px; font-weight:500; white-space:nowrap; font-variant-numeric:tabular-nums; }
  .pz { display:flex; gap:6px; margin-bottom:4px; }
  .pc { background:none; border:1px solid var(--divider-color); color:var(--primary-text-color); border-radius:16px; padding:4px 12px; font-size:12px; cursor:pointer; min-height:30px; }
  .pc.an { border-color:var(--acc); color:var(--acc); font-weight:500; }
  .tip { font-size:12px; min-height:18px; opacity:.85; font-variant-numeric:tabular-nums; }
  .cb { min-height:190px; } .cb.leer { display:flex; align-items:center; justify-content:center; opacity:.6; }
  .gl { stroke:var(--divider-color); stroke-width:1; } .ax { font-size:10px; fill:var(--secondary-text-color); }
  .cur { stroke:var(--primary-text-color); stroke-width:1; opacity:.5; }
  .mi { width:100%; margin-top:8px; background:none; border:1px solid var(--divider-color); color:var(--primary-text-color); border-radius:8px; padding:8px; font-size:13px; cursor:pointer; }
`;

// ---------- Editor (Aufbau wie bei Shutter Plan: Reiter, Gruppen, Auswahlknöpfe, Schalter) ----------
const RC_COLORS = ['#FFE8A2', '#FFC20D', '#FFFFCC', '#CC9900', '#EF8D4B', '#F8CBAD', '#FF9999', '#FFCCFF', '#CCCCFF', '#CCFFFF', '#BCDFCE', '#C6E0B4', '#9AC1E4', '#5B9BD5', '#8497B0', '#EDEDED'];
const RC_COLORS_MORE = ['#F2F2F2', '#D9D9D9', '#BFBFBF', '#A6A6A6', '#808080', '#FFFFFF', '#FFF3B0', '#FFD54F', '#FFB300', '#FF8A65', '#E57373', '#81C784', '#4DD0E1', '#9575CD'];
const rcHue = (h) => `#${[0, 8, 4].map((n) => Math.round(255 * (0.75 - 0.25 * Math.max(-1, Math.min((n + h / 30) % 12 - 3, 9 - (n + h / 30) % 12, 1)))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
const RC_MODES = [['subtle', 'Streifen'], ['comfort', 'Kachel: Komfort'], ['gradient', 'Kachel: Verlauf'], ['off', 'Keine']];
const RC_HEAD = [['none', 'Nichts'], ['favs', 'Favoriten'], ['all', 'Alles darunter']];

class RoomClimateCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    rcCalm(this, this.shadowRoot);
    this._config = {}; this._tab = 'rooms'; this._open = { rooms: -1, floors: -1 }; this._fold = '';
    this._grp = new Set(['karte', 'werte']); this._infos = new Set(); this._symTab = {};
  }

  setConfig(config) {
    const j = JSON.stringify(config || {});
    if (j === this._last) return; // eigenes Echo nicht neu zeichnen, sonst verliert ein Eingabefeld den Fokus
    const c = JSON.parse(j);
    // ältere Einstellungen beim nächsten Speichern umstellen
    if (c.layout === 'list') c.columns = Math.min(2, Number(c.columns) || 1);
    delete c.layout;
    if (c.floor_layout && !['flow', 'stacked'].includes(c.floor_layout)) delete c.floor_layout;
    this._config = c;
    this._render();
  }

  set hass(h) {
    const first = !this._hass;
    this._hass = h;
    this.shadowRoot.querySelectorAll('ha-form').forEach((f) => { f.hass = h; });
    if (first) { this._loadHa(); this._loadLines(); this._render(); }
  }

  async _loadHa() {
    if (customElements.get('ha-form') && customElements.get('ha-entity-picker')) return;
    try {
      const helpers = await window.loadCardHelpers();
      const card = await helpers.createCardElement({ type: 'entities', entities: [] });
      await card.constructor.getConfigElement();
      this._render();
    } catch (e) { /* ignorieren */ }
  }
  // Namen der Liniensymbole (shi:) aus den Smart-Home-Icons
  async _loadLines() {
    try {
      const l = await window.customIcons?.shi?.getIconList?.();
      if (Array.isArray(l) && l.length) { this._lines = l.map((x) => x.name).sort(); if (this._fold.startsWith('sym')) this._render(); }
    } catch (e) { /* ohne Liste die Namen der Bilder nehmen */ }
  }

  get _c() { return rcMerge(RC_DEFAULTS, this._config); }

  // ---------- Bausteine ----------
  _chips(attr, current, options, wrap) {
    return `<div class="chips${wrap ? ' wrap' : ''}">${options.map(([v, t]) => `<button ${attr} data-v="${rcEsc(v)}" class="${String(current) === String(v) ? 'sel' : ''}" aria-pressed="${String(current) === String(v)}">${t}</button>`).join('')}</div>`;
  }
  _switch(attr, on, label) { return `<label class="sw"><span>${label}</span><input type="checkbox" ${attr} ${on ? 'checked' : ''}><b></b></label>`; }
  _num(attr, value, label, ph = '', step = 1) {
    return `<label class="num"><span>${label}</span><input type="number" inputmode="decimal" step="${step}" ${attr} value="${value ?? ''}" placeholder="${ph}"></label>`;
  }
  // Textfeld mit X zum Leeren
  _text(attr, value, ph = '') {
    return `<div class="tf"><input type="text" ${attr} value="${rcEsc(value || '')}" placeholder="${rcEsc(ph || ' ')}"><button class="clr" data-clr aria-label="Leeren">&times;</button></div>`;
  }
  _info(key) { return `<button class="info" data-info="${key}" aria-label="Erklärung" aria-expanded="${this._infos.has(key)}">i</button>`; }
  _help(key, html) { return this._infos.has(key) ? `<p class="help">${html}</p>` : ''; }
  _group(key, title, summary, body) {
    const open = this._grp.has(key);
    return `<div class="card grp"><button class="gh" data-grp="${key}" aria-expanded="${open}"><span><strong>${title}</strong><small>${rcEsc(summary)}</small></span>${rcChev(open)}</button>${open ? `<div class="gb">${body}</div>` : ''}</div>`;
  }
  _foldBox(key, label, inner, right = '') {
    const open = this._fold === key;
    return `<button class="fold" data-fold="${key}" aria-expanded="${open}"><span>${label}</span>${right}${rcChev(open)}</button>${open ? `<div class="foldin">${inner}</div>` : ''}`;
  }

  // Farbauswahl: Palette, Farbtonregler und Hex-Feld (gleicher Aufbau wie bei Shutter Plan)
  _colorPicker(key, label, cur, d) {
    const c = rcColor(cur, d);
    return this._foldBox(`color-${key}`, label, `<div class="swatches">${[...RC_COLORS, ...RC_COLORS_MORE].map((x) => `<button data-color="${key}" data-v="${x}" style="background:${x}" class="${c === x ? 'on' : ''}" aria-label="${x}"></button>`).join('')}</div>
      <em>Frei wählen</em><div class="range"><input class="hue" type="range" min="0" max="100" value="12" data-hue="${key}" aria-label="Farbton"></div>
      <div class="hex"><s style="background:${c}"></s><input type="text" data-hex="${key}" value="${c}" maxlength="7" aria-label="Farbcode"></div>`, `<s style="background:${c}"></s>`);
  }

  // Prozentwert neben einem Slider: Tippen öffnet Scrollrad mit Zahlenfeld, der Slider bleibt
  _pct(key, value, label) {
    const open = this._pctw?.key === key;
    return `<div class="range"><input type="range" min="0" max="100" value="${value}" class="int" style="--p:${value}%" data-slide="${key}" aria-label="${rcEsc(label)}"><button class="pv" data-epct="${key}" data-value="${value}" data-label="${rcEsc(label)}" aria-label="${rcEsc(label)}: Zahl eingeben">${value} %</button></div>${open ? `<div class="anchor">${rcPctPanel(this._pctw)}</div>` : ''}`;
  }

  // Symbolbild für die Editor-Vorschau
  _symImg(name, style) {
    const st = style || this._c.icon_style;
    if (st === 'linie') return `<ha-icon icon="shi:${rcEsc(name)}" style="--mdc-icon-size:26px"></ha-icon>`;
    const u = window.shiBild ? (window.shiBild(name, st) || window.shiBild(name, '3d-frei')) : '';
    return u ? `<img src="${u}" alt="">` : '';
  }
  _symOf(icon, style, fallbackName) {
    const ic = icon || (fallbackName === undefined ? '' : rcGuess(fallbackName));
    if (!ic) return '';
    return rcSymHtml(ic, rcStyle(style, this._c.icon_style), 'pv-sym', 24);
  }
  _names(style) {
    if (!window.shiBilder) return [];
    if (style === 'linie') return this._lines || [...new Set([...window.shiBilder('3d-frei'), ...window.shiBilder('icon-frei')])].sort();
    return window.shiBilder(style);
  }

  // Symbolauswahl: Reiter je Form, Raster aller Symbole dieser Form; die Auswahl legt Symbol und Form fest
  _picker(kind, i, icon, style, auto) {
    const key = `${kind}${i}`, card = this._c.icon_style;
    const tab = this._symTab[key] || (String(icon || '').startsWith('shi:') ? rcStyle(style, card) : card);
    const names = this._names(tab);
    const a = `data-pick="${kind}" data-i="${i}" data-st="${tab}"`;
    const sel = (n) => (String(icon || '') === `shi:${n}` && rcStyle(style, card) === tab ? ' sel' : '');
    return `<div class="stabs">${RC_STYLES.map(([v, t]) => `<button data-symtab="${key}" data-v="${v}" class="${tab === v ? 'sel' : ''}">${t}</button>`).join('')}</div>
      <div class="syms"><button ${a} data-v="" class="auto${icon ? '' : ' sel'}">${auto}</button>${names.map((n) => `<button ${a} data-v="shi:${n}" class="${sel(n)}" title="${n}">${this._symImg(n, tab)}</button>`).join('')}</div>
      ${window.shiBild ? '' : '<p>Für die Bildsymbole die Smart-Home-Icons (ab 1.6.0) über den Marketplace installieren.</p>'}
      <em>Oder Symbol aus Home Assistant, z. B. mdi:sofa</em>${this._text(`data-pick-text="${kind}" data-i="${i}"`, icon && !String(icon).startsWith('shi:') ? icon : '', 'mdi:…')}`;
  }

  // ---------- Reiter Anzeige ----------
  _tabView() {
    const c = this._c;
    const want = [1, 2, 3, 4, 5, 6, 7, 8].includes(Number(c.columns)) ? Number(c.columns) : 2;
    const des = rcDesign(c.design);
    const style = RC_STYLES.find(([v]) => v === c.icon_style)?.[1] || '3D';
    const rooms = this._config.rooms || [];
    const favN = rooms.filter((r) => r.favorite).length;
    const str = Math.max(0, Math.min(100, rcNum(c.highlight_strength, 50)));

    const karte = `<em>Titel</em>${this._text('data-cfg-text="name"', this._config.name, 'ohne Titel')}
      <em>Darstellung ${this._info('design')}</em>${this._help('design', '<b>Felder:</b> Kacheln mit Temperatur und Feuchte untereinander, bei 1 oder 2 je Zeile flache Zeilen.<br><b>Ringe:</b> ein Ring je Raum, außen breiter die Temperatur, innen schmal die Feuchte, beide Werte in der Mitte.<br><b>Kompakt:</b> Name, Temperatur und Feuchte, dazwischen zwei Mini-Skalen mit Punkt am aktuellen Wert, bis zu 8 je Zeile.<br>Die Favoriten können eine eigene Darstellung haben (unter Favoriten).')}
      ${this._chips('data-cfg="design"', des, RC_DESIGNS)}
      <em>Felder je Zeile</em>${this._chips('data-cfg="columns" data-n', want, [1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, String(n)]), true)}
      <p>Auf schmalen Bildschirmen werden es nur dann weniger, wenn die Felder sonst nicht lesbar wären.</p>
      
      <em>Kopfzeile antippen ${this._info('head')}</em>${this._help('head', '<b>Alles darunter:</b> ein Tipp lässt nur die Kopfzeile stehen, der nächste holt die vorige Ansicht zurück.<br><b>Favoriten:</b> ein Tipp klappt nur den Favoritenbereich auf und zu.<br><b>Nichts:</b> die Kopfzeile reagiert nicht.<br>Die Leiste Alle Räume (nur mit Favoriten) klappt die Stockwerke. Jedes Gerät merkt sich seine Ansicht.')}
      ${this._chips('data-cfg="head_tap"', c.head_tap, RC_HEAD)}
      ${this._switch('data-cfg-bool="show_summary"', c.show_summary, 'Zusammenfassung in der Kopfzeile')}
      ${c.show_summary ? `<div class="sub">${RC_SUMMARY.map(([k, t]) => this._switch(`data-sum="${k}"`, this._sumItems().includes(k), t) + (k === 'rooms' && this._sumItems().includes('rooms') ? this._sumRooms() : '')).join('')}</div><p>Die Zusammenfassung bleibt einzeilig; was nicht passt, wird mit … gekürzt.</p>` : ''}
      ${this._switch('data-cfg-bool="show_range"', c.show_range, 'Balken in der Kopfzeile (Min, Ø und Max)')}
      ${c.show_range ? `<div class="sub"><em>Räume für Balken und Ø ${this._info('range')}</em>${this._help('range', 'Ohne Auswahl fließen alle Räume mit Farben ein (z. B. ohne Außen). Der Ø in der Zusammenfassung gilt für dieselben Räume. Die Striche im Balken zeigen Min, Ø und Max, der getönte Bereich den Komfortbereich.')}
        ${this._rangeRooms('range_rooms')}
        ${this._switch('data-cfg-bool="range_split"', c.range_split, 'Feuchte mit eigener Raumauswahl')}
        ${c.range_split ? this._rangeRooms('range_rooms_h') : ''}</div>` : ''}
      ${this._switch('data-cfg-bool="show_info"', c.show_info, 'Info-Symbol mit Farberklärung')}
      ${c.show_icons ? this._foldBox('symhead', 'Symbol der Kopfzeile', this._picker('head', 0, c.head_icon, c.head_icon_style, 'Standard'), `<span class="mini">${this._symOf(c.head_icon || 'shi:temperatursensor', c.head_icon_style)}</span>`) : ''}`;

    const symbole = `${this._switch('data-cfg-bool="show_icons"', c.show_icons, 'Symbole anzeigen')}
      ${c.show_icons ? `<em>Form (Standard für alle Räume)</em><div class="styles">${RC_STYLES.map(([v, t]) => `<button data-cfg="icon_style" data-v="${v}" class="${c.icon_style === v ? 'sel' : ''}">${this._symImg('sofa', v)}<span>${t}</span></button>`).join('')}</div>
      <p>Symbol und Form je Raum unter Räume, je Stockwerk unter Stockwerke.</p>` : ''}`;

    const flow = c.floor_layout === 'flow';
    const fon = c.floors_on !== false;
    const etagen = `${this._switch('data-cfg-bool="floors_on"', fon, 'Nach Stockwerken gruppieren')}${fon ? '' : '<p>Alle Räume stehen in einem Raster ohne Rahmen, in der Reihenfolge der Raumliste.</p>'}${fon ? `<em>Anordnung ${this._info('floors')}</em>${this._help('floors', '<b>Fortlaufend in der Reihe:</b> ein Stockwerk beginnt nicht in einer neuen Zeile, sondern setzt die Reihe des vorigen fort. Jedes Stockwerk hat einen eigenen Rahmen mit seinem Namen, auch wenn es mitten in der Zeile endet oder in der nächsten weitergeht.<br><b>Verbinden:</b> geht ein Stockwerk über mehrere Zeilen, bilden die Teile einen durchgehenden Rahmen, soweit sie übereinanderliegen.<br><b>Wechselnd:</b> benachbarte Stockwerke haben abwechselnd andere Pastelltöne. <b>Einheitlich:</b> alle Rahmen im gleichen Ton.<br><b>Untereinander:</b> jedes Stockwerk in voller Breite.<br>Je Stockwerk unter Stockwerke: Reihenfolge, Felder je Zeile, Rahmenfarbe, unvollständige und letzte Zeile, Beginn in neuer Zeile.')}
      ${this._chips('data-cfg="floor_layout"', c.floor_layout, [['flow', 'Fortlaufend in der Reihe'], ['stacked', 'Untereinander']])}
      ${flow ? this._switch('data-cfg-bool="floor_join"', c.floor_join, 'Rahmen eines Stockwerks über mehrere Zeilen verbinden') : ''}
      ${flow ? `<em>Farbe der Rahmen</em>${this._chips('data-cfg="floor_tone"', c.floor_tone, [['alt', 'Wechselnd'], ['same', 'Einheitlich']])}` : ''}
      ${this._switch('data-cfg-bool="floor_fold"', c.floor_fold, 'Antippen des Stockwerknamens klappt auf und zu')}
      ${this._switch('data-cfg-bool="floor_summary"', c.floor_summary, 'Durchschnitt beim Stockwerk anzeigen')}
      <em>Je Stockwerk (Reihenfolge am Griff &#8801;, antippen zum Einstellen)</em>${this._floorList()}` : ''}`;

    const top = c.fav_place !== 'floor' || !fon;
    const favs = `<em>Favoriten ${this._info('favs')}</em>${this._help('favs', 'Favoriten sind Räume, die du schnell im Blick haben willst. Sie sind immer farbig hervorgehoben (Stärke 0 % schaltet die Farbe ab).<br><b>Ganz oben:</b> eigener Bereich unter der Kopfzeile mit eigener Zahl Felder je Zeile; je Favorit wählbar, ob er dort steht, sonst ist er nur in seinem Stockwerk hervorgehoben.<br><b>Im Stockwerk oben:</b> Favoriten stehen vor den anderen Räumen ihres Stockwerks; je Favorit wählbar, ob er bei zugeklappter Karte bzw. zugeklapptem Stockwerk sichtbar bleibt.<br>Gibt es Favoriten, klappt die Leiste Alle Räume die Stockwerke ein und aus.')}
      ${fon ? this._chips('data-cfg="fav_place"', c.fav_place, [['top', 'Ganz oben'], ['floor', 'Im Stockwerk oben']]) : ''}
      ${top ? `<em>Darstellung</em>${this._chips('data-cfg="fav_design"', rcDesign(c.fav_design, ''), [['', 'Wie Karte'], ...RC_DESIGNS])}
      <em>Felder je Zeile</em>${this._chips('data-cfg="fav_cols" data-n', [1, 2, 3, 4, 5, 6, 7, 8].includes(Number(c.fav_cols)) ? Number(c.fav_cols) : 0, [[0, 'Wie Karte'], ...[1, 2, 3, 4, 5, 6, 7, 8].map((x) => [x, String(x)])], true)}`
    : this._switch('data-cfg-bool="fav_floor_keep"', c.fav_floor_keep, 'Auch bei zugeklapptem Stockwerk zeigen')}
      <em>${top ? 'Favoriten und Favoritenbereich' : 'Favoriten und zugeklappt sichtbar'}</em>
      ${rooms.length ? rooms.map((r, i) => this._switch(`data-room-fav="${i}"`, !!r.favorite, rcEsc(this._roomTitle(r))) + (r.favorite ? `<div class="sub">${this._favSubs(r, i, top)}</div>` : '')).join('') : '<p>Noch keine Räume.</p>'}
      ${this._colorPicker('highlight_color', 'Farbe der Hervorhebung', c.highlight_color, '#FFE8A2')}
      <em>Stärke der Hervorhebung</em>${this._pct('highlight_strength', str, 'Stärke der Hervorhebung')}`;

    const tippen = `<em>Antippen eines Raums</em>${this._chips('data-cfg="tap_action"', c.tap_action, [['popup', 'Verlauf'], ['more-info', 'Details'], ['none', 'Nichts']])}
      ${c.tap_action === 'popup' ? `<em>Verlauf startet mit</em>${this._chips('data-cfg="history_hours" data-n', c.history_hours, [[6, '6 h'], [24, '24 h'], [72, '3 Tage'], [168, '7 Tage']])}` : ''}
      ${this._colorPicker('accent_color', 'Akzentfarbe (Temperaturlinie, aktive Knöpfe)', c.accent_color, RC_COL.accent)}`;

    return this._group('karte', 'Karte', `${RC_DESIGNS.find(([v]) => v === des)[1]}, ${want} je Zeile, Kopfzeile: ${RC_HEAD.find(([v]) => v === c.head_tap)?.[1].toLowerCase() || 'alles darunter'}`, karte)
      + this._group('symbole', 'Symbole', c.show_icons ? `Form ${style}` : 'aus', symbole)
      + this._group('etagen', 'Stockwerke', !fon ? 'aus' : flow ? 'fortlaufend in der Reihe' : 'untereinander', etagen)
      + this._group('favoriten', 'Favoriten', `${favN ? `${favN} Favoriten` : 'keine Favoriten'}, ${top ? 'ganz oben' : 'im Stockwerk'}, Hervorhebung ${str} %`, favs)
      + this._group('tippen', 'Antippen und Verlauf', { popup: 'Verlauf', 'more-info': 'Details', none: 'nichts' }[c.tap_action] || '', tippen);
  }

  _favSubs(r, i, top) {
    return this._switch(`data-room-keep="${i}"`, r.fav_keep !== false, top ? 'Im Favoritenbereich' : 'Zugeklappt sichtbar')
      + this._switch(`data-room-mark="${i}"`, r.fav_highlight !== false, 'In der Hauptkarte hervorheben');
  }
  // Räume für die Spanne (beliebig viele, leer = alle mit Farben)
  _rangeRooms(key) {
    const sel = Array.isArray(this._config[key]) ? this._config[key] : [], rooms = (this._config.rooms || []).filter((r) => rcRoomKey(r));
    return `<div class="chips wrap pick">${rooms.map((r) => { const k = rcRoomKey(r), on = sel.includes(k); return `<button data-rangeroom="${rcEsc(k)}" data-set="${key}" class="${on ? 'sel' : ''}" aria-pressed="${on}">${rcEsc(this._roomTitle(r))}</button>`; }).join('')}</div><p>${key === 'range_rooms_h' ? 'Feuchte: ' : ''}${sel.length ? `${sel.length} gewählt` : 'alle Räume mit Farben'}</p>`;
  }
  _sumItems() { return Array.isArray(this._config.summary) ? this._config.summary : RC_DEFAULTS.summary; }
  // bis zu 4 Räume für die Kopfzeile, Reihenfolge der Auswahl gilt
  _sumRooms() {
    const sel = (this._config.summary_rooms || []).slice(0, 4), rooms = (this._config.rooms || []).filter((r) => rcRoomKey(r));
    return `<div class="chips wrap pick">${rooms.map((r) => {
      const k = rcRoomKey(r), n = sel.indexOf(k);
      return `<button data-sumroom="${rcEsc(k)}" class="${n >= 0 ? 'sel' : ''}" ${n < 0 && sel.length >= 4 ? 'disabled' : ''} aria-pressed="${n >= 0}">${n >= 0 ? `${n + 1}. ` : ''}${rcEsc(this._roomTitle(r))}</button>`;
    }).join('')}</div><p>${sel.length}/4 gewählt, in der Reihenfolge der Auswahl.</p>`;
  }

  // ---------- Reiter Werte ----------
  _tabValues() {
    const c = this._c, k = c.comfort;
    const werte = `${Object.entries(RC_FIELDS).map(([f, t]) => this._switch(`data-field="${f}"`, c.fields.includes(f), t)).join('')}`;
    const farben = `${this._chips('data-cfg="color_mode"', c.color_mode, RC_MODES, true)}
      <p>${{ subtle: 'Neutrale Felder, ein farbiger Streifen an jedem Wert zeigt, ob er im Komfortbereich liegt.', comfort: 'Das ganze Feld wird nach dem Komfortbereich eingefärbt.', gradient: 'Das ganze Feld wird als Verlauf von kalt (blau) nach warm (rot) eingefärbt.', off: 'Keine Farben, nur Werte.' }[c.color_mode] || ''}</p>
      <p>Temperatur: grün im Komfortbereich, gelb und rot zu warm, petrol und blau zu kalt. Feuchte: hellblau im Komfortbereich, orange und rot zu feucht, grau zu trocken.</p>
      ${c.color_mode === 'gradient' ? `<div class="grid2">${this._num('data-cfg-num="gradient.min"', c.gradient.min, 'Blau bei °C')}${this._num('data-cfg-num="gradient.max"', c.gradient.max, 'Rot bei °C')}</div>` : ''}`;
    const komfort = `<div class="grid2">${this._num('data-cfg-num="comfort.temp_min"', k.temp_min, 'Temperatur von °C', '', 0.5)}${this._num('data-cfg-num="comfort.temp_max"', k.temp_max, 'bis °C', '', 0.5)}
      ${this._num('data-cfg-num="comfort.hum_min"', k.hum_min, 'Feuchte von %')}${this._num('data-cfg-num="comfort.hum_max"', k.hum_max, 'bis %')}
      ${this._num('data-cfg-num="comfort.temp_tol"', k.temp_tol, 'Knapp daneben bis ± °C', '', 0.5)}${this._num('data-cfg-num="comfort.hum_tol"', k.hum_tol, 'Knapp daneben bis ± %')}</div>
      <p>Innerhalb der Toleranz gilt ein Wert als knapp daneben, darüber hinaus deutlich. Je Raum unter Räume änderbar.</p>`;
    const weitere = `<div class="grid2">${this._num('data-cfg-num="mold.warn"', c.mold.warn, 'Schimmel gelb ab %')}${this._num('data-cfg-num="mold.crit"', c.mold.crit, 'Schimmel rot ab %')}
      ${this._num('data-cfg-num="battery_warn"', c.battery_warn, 'Batterie-Warnsymbol unter %')}</div>`;
    const names = c.fields.map((f) => RC_FIELDS[f]).join(', ');
    return this._group('werte', 'Angezeigte Werte', names || 'keine', werte)
      + this._group('farben', 'Farben', RC_MODES.find(([v]) => v === c.color_mode)?.[1] || '', farben)
      + this._group('komfort', 'Komfortbereich', `${k.temp_min} bis ${k.temp_max} °C, ${k.hum_min} bis ${k.hum_max} %`, komfort)
      + this._group('weitere', 'Schimmel und Batterie', `Schimmel ab ${c.mold.warn} %, Batterie unter ${c.battery_warn} %`, weitere);
  }

  // ---------- Reiter Räume ----------
  _floorNames() {
    const c = this._c;
    const st = this._hass || {};
    return rcGroup(c, (r) => (st.areas?.[r.area]?.floor_id ? st.floors?.[st.areas[r.area].floor_id]?.name : ''),
      (n) => { const f = Object.values(st.floors || {}).find((x) => x.name === n); return f ? (f.level ?? 0) : undefined; }).map((g) => g.name);
  }
  // Stockwerke der Karte: eingetragene zuerst, dann die aus den Räumen, die noch keine Einstellungen haben
  _floorsAll() {
    const conf = (this._config.floors || []).map((f) => ({ ...f }));
    return [...conf, ...this._floorNames().filter((n) => !conf.some((f) => f.name === n)).map((name) => ({ name }))];
  }

  _roomTitle(r) { return r.name || this._hass?.areas?.[r.area]?.name || this._hass?.states?.[r.temperature]?.attributes?.friendly_name || 'Neuer Raum'; }

  _undoBar(k) {
    const u = this._undo;
    return u && u.k === k ? `<div class="undo"><span>${rcEsc(u.label)} entfernt</span><button data-undo>Rückgängig</button></div>` : '';
  }

  _tabRooms() {
    const c = this._c, rooms = this._config.rooms || [];
    const floors = this._floorsAll().map((f) => f.name);
    const top = c.fav_place !== 'floor' || c.floors_on === false;
    const list = rooms.map((r, i) => {
      const open = this._open.rooms === i;
      const s = rcRoom(c, r);
      const own = Array.isArray(r.fields) && r.fields.length;
      const body = open ? `<div class="body">
        <em>Name</em>${this._text(`data-room-text="name" data-i="${i}"`, r.name, this._hass?.areas?.[r.area]?.name || '')}
        <em>Kurzname in der Karte ${this._info(`short${i}`)}</em>${this._help(`short${i}`, 'Steht nur in den Feldern, Ringen und der kompakten Ansicht, z. B. HWR statt Hauswirtschaftsraum. Ein senkrechter Strich | setzt den Zeilenumbruch selbst: Hauswirt|schaftsraum ergibt Hauswirt- und schaftsraum, Kleines|Zimmer zwei Zeilen ohne Bindestrich. Kopfzeile und Verlauf zeigen den Namen.')}
        ${this._text(`data-room-text="short" data-i="${i}"`, r.short, rcPlain(this._roomTitle(r)))}
        <em>Stockwerk</em>${this._chips(`data-room="floor" data-i="${i}"`, r.floor || '', [['', 'Aus Home Assistant'], ...floors.map((f) => [f, rcEsc(f)])], true)}
        <div class="haf" data-i="${i}" data-keep></div>
        ${this._foldBox(`symr${i}`, 'Symbol', this._picker('rooms', i, r.icon, r.icon_style, 'Auto'), `<span class="mini">${this._symOf(r.icon, r.icon_style, this._roomTitle(r))}</span>`)}
        ${this._switch(`data-room-fav="${i}"`, !!r.favorite, 'Favorit (hervorgehoben)')}
        ${r.favorite ? `<div class="sub">${this._favSubs(r, i, top)}</div>` : ''}
        ${this._switch(`data-room-own="${i}"`, own, 'Eigene Auswahl der Werte')}
        ${own ? `<div class="sub">${Object.entries(RC_FIELDS).map(([f, t]) => this._switch(`data-room-field="${f}" data-i="${i}"`, s.fields.includes(f), t)).join('')}</div>` : ''}
        <em>Farben</em>${this._chips(`data-room="color_mode" data-i="${i}"`, r.color_mode || '', [['', 'Wie Karte'], ...RC_MODES], true)}
        <em>Komfortbereich (leer = wie Karte)</em><div class="grid2">
        ${this._num(`data-room-num="temp_min" data-i="${i}"`, r.temp_min, 'Temperatur von °C', c.comfort.temp_min, 0.5)}${this._num(`data-room-num="temp_max" data-i="${i}"`, r.temp_max, 'bis °C', c.comfort.temp_max, 0.5)}
        ${this._num(`data-room-num="hum_min" data-i="${i}"`, r.hum_min, 'Feuchte von %', c.comfort.hum_min)}${this._num(`data-room-num="hum_max" data-i="${i}"`, r.hum_max, 'bis %', c.comfort.hum_max)}</div>
        <div class="acts"><button data-del="rooms" data-i="${i}" class="del">Raum entfernen</button></div></div>` : '';
      const fl = r.floor || this._hass?.floors?.[this._hass?.areas?.[r.area]?.floor_id]?.name || '';
      return `<div class="card${open ? ' open' : ''}${r.favorite ? ' hl' : ''}" data-row="${i}" data-k="rooms"><div class="line"><button class="grip" aria-label="Verschieben">&#8801;</button>
        <button class="main" data-openrow="rooms" data-i="${i}"><span class="mini">${c.show_icons ? this._symOf(r.icon, r.icon_style, this._roomTitle(r)) : ''}</span><span>${rcEsc(this._roomTitle(r))}<small>${r.favorite ? `<i class="star">${rcStar(11)}</i>` : ''}${rcEsc(fl)}</small></span>${rcChev(open)}</button></div>${body}</div>`;
    }).join('');
    return `${this._undoBar('rooms')}<div class="list">${list || '<p>Noch keine Räume.</p>'}</div>
      <button class="add" data-find>Räume aus Home Assistant übernehmen</button>${this._msg ? `<p class="msg">${rcEsc(this._msg)}</p>` : ''}<button class="add" data-new="rooms">Raum hinzufügen</button>
      <p>Reihenfolge am Griff &#8801; ziehen. Das Stockwerk kommt aus dem Bereich in Home Assistant und lässt sich je Raum überschreiben.</p>`;
  }

  // ---------- Reiter Stockwerke ----------
  _tabFloors() {
    const flow = this._c.floor_layout === 'flow';
    return `<p>Reihenfolge am Griff &#8801; ziehen, antippen zum Einstellen. ${flow ? 'Fortlaufend teilen sich Stockwerke eine Zeile, solange Platz ist.' : ''}</p>${this._floorList()}`;
  }
  // Liste der Stockwerke mit allen Einstellungen je Stockwerk (Reiter Stockwerke und Gruppe Stockwerke unter Anzeige)
  _floorList() {
    const c = this._c, fl = this._floorsAll(), used = this._floorNames(), flow = c.floor_layout === 'flow';
    const list = fl.map((f, i) => {
      const open = this._open.floors === i;
      const col = rcColor(f.color, '');
      const shown = col || (c.floor_tone === 'same' ? RC_TONE_SAME : RC_TONES[i % RC_TONES.length]);
      const colorName = col ? (RC_FLOOR_COLORS.find(([, hex]) => hex === col)?.[0] || 'eigene Farbe') : 'Standardfarbe';
      const sum = [`${f.cols || 'Standard'} je Zeile`, colorName, flow && f.lead === 'start' ? 'Teilzeile oben' : '', flow && f.right ? 'rechtsbündig' : '', flow && f.new_row && i > 0 ? 'neue Zeile' : '', used.includes(f.name) ? '' : 'ohne Räume'].filter(Boolean).join(' · ');
      const body = open ? `<div class="body">
        <em>Name (wie in Home Assistant bzw. beim Raum)</em>${this._text(`data-floor-text="name" data-i="${i}"`, f.name)}
        <em>Anzeigename</em>${this._text(`data-floor-text="label" data-i="${i}"`, f.label, f.name || '')}
        <em>Felder je Zeile</em>${this._chips(`data-floor="cols" data-n data-i="${i}"`, f.cols || 0, [[0, 'Standard'], ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, String(n)])], true)}
        ${this._foldBox(`fcol${i}`, 'Farbe des Rahmens', `<div class="fsw">${[['Standard', ''], ...RC_FLOOR_COLORS].map(([name, hex]) => `<button data-floor="color" data-i="${i}" data-v="${hex}" class="${col === hex ? 'on' : ''}" ${hex ? `style="background:${hex}"` : ''} aria-label="${name}">${name}</button>`).join('')}</div>`, `<s style="background:${shown}"></s>`)}
        ${flow ? `<em>Unvollständige Zeile</em>${this._chips(`data-floor="lead" data-i="${i}"`, f.lead === 'start' ? 'start' : '', [['', 'Unten'], ['start', 'Oben, rechts']])}
        <em>Letzte Zeile</em>${this._chips(`data-floor="right" data-i="${i}"`, f.right ? '1' : '', [['', 'Linksbündig'], ['1', 'Rechtsbündig']])}
        ${i > 0 ? `<em>Beginn</em>${this._chips(`data-floor="new_row" data-i="${i}"`, f.new_row ? '1' : '', [['', 'Fortlaufend'], ['1', 'Neue Zeile']])}` : ''}` : ''}
        ${this._foldBox(`symf${i}`, 'Symbol neben dem Namen', this._picker('floors', i, f.icon, f.icon_style, 'Keins'), f.icon ? `<span class="mini">${this._symOf(f.icon, f.icon_style)}</span>` : '')}
        <div class="acts"><button data-del="floors" data-i="${i}" class="del">${used.includes(f.name) ? 'Einstellungen zurücksetzen' : 'Stockwerk entfernen'}</button></div></div>` : '';
      return `<div class="card${open ? ' open' : ''}" data-row="${i}" data-k="floors"><div class="line"><button class="grip" aria-label="Verschieben">&#8801;</button>
        <button class="main" data-openrow="floors" data-i="${i}"><span class="tone" style="background:${shown}"></span><span>${rcEsc(f.label || f.name || 'Neues Stockwerk')}<small>${rcEsc(sum)}</small></span>${rcChev(open)}</button></div>${body}</div>`;
    }).join('');
    return `${this._undoBar('floors')}<div class="list">${list || '<p>Noch keine Stockwerke. Sie entstehen aus den Räumen.</p>'}</div>
      <button class="add" data-new="floors">Stockwerk hinzufügen</button>`;
  }

  _render() {
    if (!this._hass) return;
    const tabs = [['rooms', 'Räume'], ['floors', 'Stockwerke'], ['values', 'Werte'], ['view', 'Anzeige']];
    const body = { rooms: () => this._tabRooms(), floors: () => this._tabFloors(), values: () => this._tabValues(), view: () => this._tabView() }[this._tab]();
    // Abgleich statt Neuaufbau: Höhe, Scrollstand und Fokus bleiben, nichts springt
    if (!this._root) {
      this.shadowRoot.innerHTML = `<style>${RC_EDIT_CSS}</style><div class="root"></div>`;
      this._root = this.shadowRoot.querySelector('.root');
      this._bind();
    }
    this.style.setProperty('--acc', rcColor(this._c.accent_color));
    this.style.setProperty('--hl', rcColor(this._c.highlight_color, '#FFE8A2'));
    rcPatch(this._root, `<div class="tabs">${tabs.map(([k, t]) => `<button data-tab="${k}" class="${this._tab === k ? 'sel' : ''}">${t}</button>`).join('')}</div>
      ${body}<div class="foot"><a href="https://github.com/LinnFidelius/room-climate-card/issues/new/choose" target="_blank" rel="noopener">Fehler melden oder Wunsch äußern</a><span>Room Climate Card ${RC_VERSION}</span></div>`);
    // Sensorauswahl mit der Suche von Home Assistant (bleibt erhalten, solange derselbe Raum offen ist)
    this.shadowRoot.querySelectorAll('.haf').forEach((el) => {
      const i = Number(el.dataset.i), r = (this._config.rooms || [])[i] || {};
      let f = el.querySelector('ha-form');
      if (!f || f._i !== i) {
        el.innerHTML = '';
        f = document.createElement('ha-form');
        f._i = i;
        f.schema = RC_ROOM_SCHEMA;
        f.computeLabel = (x) => RC_LABELS[x.name] || x.name;
        f.addEventListener('value-changed', (e) => {
          e.stopPropagation();
          const v = { ...((this._config.rooms || [])[f._i] || {}), ...e.detail.value };
          Object.keys(v).forEach((x) => { if (v[x] === '' || v[x] === undefined || v[x] === null) delete v[x]; });
          this._room(f._i, v, false);
        });
        el.appendChild(f);
      }
      f.hass = this._hass;
      if (JSON.stringify(f.data) !== JSON.stringify(r)) f.data = r;
    });
    this.shadowRoot.querySelectorAll('.range input').forEach(rcSwipe);
    if (this._pctw) rcPctBind(this.shadowRoot, this._pctw);
  }

  // ---------- Ändern ----------
  _setPath(path, v) {
    const cfg = JSON.parse(JSON.stringify(this._config));
    const ks = path.split('.');
    let o = cfg;
    ks.slice(0, -1).forEach((k) => { o[k] = rcIsObj(o[k]) ? o[k] : {}; o = o[k]; });
    if (v === '' || v === undefined || v === null) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = v;
    this._config = cfg;
    this._fire(); this._render();
  }
  _room(i, v, render = true) {
    const l = [...(this._config.rooms || [])]; l[i] = v;
    this._config = { ...this._config, rooms: l };
    this._fire(); if (render) this._render();
  }
  _roomSet(i, k, v) {
    const r = { ...((this._config.rooms || [])[i] || {}) };
    if (v === '' || v === undefined || v === null || v === false || (Array.isArray(v) && !v.length)) delete r[k]; else r[k] = v;
    this._room(i, r);
  }
  _floorSet(i, k, v) {
    const l = this._floorsAll(), f = l[i] || {};
    if (v === '' || v === undefined || v === null || v === false || v === 0) delete f[k]; else f[k] = v;
    if (k === 'cols' || k === 'new_row') delete f.width; // ältere Breite entfällt mit der neuen Einstellung
    l[i] = f; this._config = { ...this._config, floors: l };
    this._fire(); this._render();
  }
  // Symbol wählen: Form nur speichern, wenn sie vom Kartenstil abweicht
  _setIcon(kind, i, icon, style) {
    const st = icon && String(icon).startsWith('shi:') && style && style !== this._c.icon_style ? style : '';
    if (kind === 'head') {
      const cfg = { ...this._config };
      if (icon) cfg.head_icon = icon; else delete cfg.head_icon;
      if (st) cfg.head_icon_style = st; else delete cfg.head_icon_style;
      this._config = cfg; this._fire(); this._render();
    } else if (kind === 'rooms') {
      const r = { ...((this._config.rooms || [])[i] || {}) };
      if (icon) r.icon = icon; else delete r.icon;
      if (st) r.icon_style = st; else delete r.icon_style;
      this._room(i, r);
    } else {
      const l = this._floorsAll(), f = l[i] || {};
      if (icon) f.icon = icon; else delete f.icon;
      if (st) f.icon_style = st; else delete f.icon_style;
      l[i] = f; this._config = { ...this._config, floors: l }; this._fire(); this._render();
    }
  }

  // Ereignisse einmal am Editor anmelden (die Elemente bleiben beim Abgleich erhalten)
  _bind() {
    const hs = {};
    const q = (sel, ev, fn) => { (hs[ev] = hs[ev] || []).push([sel, fn]); };
    const num = (el) => { const v = parseFloat(String(el.value).replace(',', '.')); return Number.isFinite(v) ? v : ''; };
    q('[data-tab]', 'click', (el) => { this._tab = el.dataset.tab; this._fold = ''; this._undo = null; this._msg = ''; this._pctw = null; this._render(); });
    q('[data-grp]', 'click', (el) => { const g = el.dataset.grp; if (this._grp.has(g)) this._grp.delete(g); else this._grp.add(g); this._render(); });
    q('[data-info]', 'click', (el) => { const k = el.dataset.info; if (this._infos.has(k)) this._infos.delete(k); else this._infos.add(k); this._render(); });
    q('[data-fold]', 'click', (el) => { this._fold = this._fold === el.dataset.fold ? '' : el.dataset.fold; this._render(); });
    q('[data-clr]', 'click', (el) => { const inp = el.previousElementSibling; if (inp.value) { inp.value = ''; inp.dispatchEvent(new Event('change', { bubbles: true })); } });
    q('[data-cfg]', 'click', (el) => this._setPath(el.dataset.cfg, el.hasAttribute('data-n') ? Number(el.dataset.v) : el.dataset.v));
    q('[data-cfg-text]', 'change', (el) => this._setPath(el.dataset.cfgText, el.value.trim()));
    q('[data-cfg-bool]', 'change', (el) => this._setPath(el.dataset.cfgBool, el.checked));
    q('[data-cfg-num]', 'change', (el) => this._setPath(el.dataset.cfgNum, num(el)));
    q('[data-field]', 'change', () => this._setPath('fields', [...this.shadowRoot.querySelectorAll('[data-field]')].filter((x) => x.checked).map((x) => x.dataset.field)));
    // Farben
    q('[data-color]', 'click', (el) => this._setPath(el.dataset.color, el.dataset.v));
    q('[data-hue]', 'input', (el) => { const c = rcHue(el.value * 3.6), box = el.closest('.foldin'); box.querySelector('.hex s').style.background = c; box.querySelector('[data-hex]').value = c; });
    q('[data-hue]', 'change', (el) => this._setPath(el.dataset.hue, rcHue(el.value * 3.6)));
    q('[data-hex]', 'change', (el) => { const v = el.value.trim().replace(/^#?/, '#').toUpperCase(); if (rcColor(v, '') === v) this._setPath(el.dataset.hex, v); else el.value = rcColor(this._c[el.dataset.hex], el.dataset.hex === 'accent_color' ? RC_COL.accent : '#FFE8A2'); });
    // Slider mit Schutz gegen Verstellen beim Scrollen, daneben freie Zahleneingabe
    q('[data-slide]', 'input', (el) => { el.style.setProperty('--p', `${el.value}%`); const pv = el.closest('.range').querySelector('.pv'); if (pv) { pv.textContent = `${el.value} %`; pv.dataset.value = el.value; } });
    q('[data-slide]', 'change', (el) => this._setPath(el.dataset.slide, Number(el.value)));
    q('[data-epct]', 'click', (el) => { this._pctw = this._pctw?.key === el.dataset.epct ? null : { key: el.dataset.epct, value: Number(el.dataset.value), label: el.dataset.label }; this._render(); });
    q('[data-pcancel]', 'click', () => { this._pctw = null; this._render(); });
    q('[data-pdone]', 'click', () => { const w = this._pctw; this._pctw = null; this._setPath(w.key, Number(w.value)); });
    // Räume
    q('[data-openrow]', 'click', (el) => { const k = el.dataset.openrow, i = Number(el.dataset.i); this._open[k] = this._open[k] === i ? -1 : i; this._fold = ''; this._render(); });
    q('[data-room]', 'click', (el) => this._roomSet(Number(el.dataset.i), el.dataset.room, el.dataset.v));
    q('[data-room-text]', 'change', (el) => this._roomSet(Number(el.dataset.i), el.dataset.roomText, el.value.trim()));
    q('[data-room-num]', 'change', (el) => this._roomSet(Number(el.dataset.i), el.dataset.roomNum, num(el)));
    q('[data-room-fav]', 'change', (el) => this._roomSet(Number(el.dataset.roomFav), 'favorite', el.checked));
    q('[data-room-keep]', 'change', (el) => { const i = Number(el.dataset.roomKeep), r = { ...this._config.rooms[i] }; if (el.checked) delete r.fav_keep; else r.fav_keep = false; this._room(i, r); });
    q('[data-room-mark]', 'change', (el) => { const i = Number(el.dataset.roomMark), r = { ...this._config.rooms[i] }; if (el.checked) delete r.fav_highlight; else r.fav_highlight = false; this._room(i, r); });
    q('[data-rangeroom]', 'click', (el) => {
      const key = el.dataset.set, k = el.dataset.rangeroom, l = Array.isArray(this._config[key]) ? [...this._config[key]] : [];
      const i = l.indexOf(k); if (i >= 0) l.splice(i, 1); else l.push(k);
      this._setPath(key, l.length ? l : '');
    });
    q('[data-room-own]', 'change', (el) => { const i = Number(el.dataset.roomOwn); this._roomSet(i, 'fields', el.checked ? [...this._c.fields] : []); });
    q('[data-room-field]', 'change', (el) => { const i = Number(el.dataset.i); this._roomSet(i, 'fields', [...this.shadowRoot.querySelectorAll(`[data-room-field][data-i="${i}"]`)].filter((x) => x.checked).map((x) => x.dataset.roomField)); });
    // Stockwerke
    q('[data-floor]', 'click', (el) => {
      const k = el.dataset.floor, v = el.dataset.v;
      this._floorSet(Number(el.dataset.i), k, el.hasAttribute('data-n') ? Number(v) : ['right', 'new_row'].includes(k) ? !!v : v);
    });
    q('[data-floor-text]', 'change', (el) => this._floorSet(Number(el.dataset.i), el.dataset.floorText, el.value.trim()));
    // Symbole
    q('[data-symtab]', 'click', (el) => { this._symTab[el.dataset.symtab] = el.dataset.v; this._render(); });
    q('[data-pick]', 'click', (el) => this._setIcon(el.dataset.pick, Number(el.dataset.i), el.dataset.v, el.dataset.st));
    q('[data-pick-text]', 'change', (el) => this._setIcon(el.dataset.pickText, Number(el.dataset.i), el.value.trim(), ''));
    // Entfernen mit Rückgängig
    q('[data-del]', 'click', (el) => {
      const k = el.dataset.del, i = Number(el.dataset.i), l = k === 'floors' ? this._floorsAll() : [...(this._config[k] || [])];
      const item = l.splice(i, 1)[0];
      this._undo = { k, i, item, label: k === 'rooms' ? this._roomTitle(item || {}) : (item?.label || item?.name || 'Stockwerk') };
      this._config = { ...this._config, [k]: l }; this._open[k] = -1; this._fire(); this._render();
    });
    q('[data-undo]', 'click', () => {
      const u = this._undo; if (!u) return;
      const l = u.k === 'floors' ? this._floorsAll().filter((f) => f.name !== u.item?.name) : [...(this._config[u.k] || [])];
      l.splice(Math.min(u.i, l.length), 0, u.item);
      this._undo = null; this._config = { ...this._config, [u.k]: l }; this._fire(); this._render();
    });
    q('[data-new]', 'click', (el) => {
      const k = el.dataset.new, l = k === 'floors' ? this._floorsAll() : [...(this._config[k] || [])];
      l.push(k === 'rooms' ? {} : { name: 'Neues Stockwerk' });
      this._config = { ...this._config, [k]: l }; this._open[k] = l.length - 1; this._fire(); this._render();
    });
    q('[data-find]', 'click', () => this._findRooms());
    q('.grip', 'pointerdown', (el, e) => this._drag(el, e));
    q('[data-sumroom]', 'click', (el) => {
      const k = el.dataset.sumroom, l = [...(this._config.summary_rooms || [])];
      const i = l.indexOf(k);
      if (i >= 0) l.splice(i, 1); else if (l.length < 4) l.push(k);
      this._setPath('summary_rooms', l.length ? l : '');
    });
    q('[data-sum]', 'change', () => this._setPath('summary', [...this.shadowRoot.querySelectorAll('[data-sum]')].filter((x) => x.checked).map((x) => x.dataset.sum)));
    Object.entries(hs).forEach(([ev, list]) => this.shadowRoot.addEventListener(ev, (e) => {
      const t = e.composedPath()[0];
      if (!t?.closest) return;
      list.forEach(([sel, fn]) => { const el = t.closest(sel); if (el && this._root?.contains(el)) fn(el, e); });
    }));
  }

  // Verschieben per Griff (wie bei Shutter Plan)
  _drag(grip, ev) {
    ev.preventDefault();
    const row = grip.closest('[data-row]'), list = row.parentElement, k = row.dataset.k;
    grip.setPointerCapture?.(ev.pointerId);
    row.classList.add('drag');
    const move = (e) => {
      const before = [...list.children].find((el) => el !== row && e.clientY < el.getBoundingClientRect().top + el.offsetHeight / 2);
      if (before !== row.nextElementSibling) {
        const rest = [...list.children].filter((el) => el !== row);
        const at = before ? rest.indexOf(before) : rest.length;
        rest.slice(0, at).forEach((el) => list.insertBefore(el, row));
        rest.slice(at).reverse().forEach((el) => list.insertBefore(el, row.nextElementSibling));
      }
    };
    const end = () => {
      grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', end); grip.removeEventListener('pointercancel', end);
      const old = k === 'floors' ? this._floorsAll() : (this._config[k] || []);
      const order = [...list.children].map((el) => Number(el.dataset.row));
      row.classList.remove('drag');
      if (order.every((v, i) => v === i)) return;
      this._config = { ...this._config, [k]: order.map((i) => old[i]) };
      this._open[k] = -1; this._fire(); this._render();
    };
    grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
  }

  _findRooms() {
    const known = (this._config.rooms || []).map((r) => r.temperature).filter(Boolean);
    const f = rcFind(this._hass, known);
    if (!f.rooms.length) { this._msg = 'Keine weiteren Temperatursensoren mit Bereich gefunden.'; this._render(); return; }
    this._msg = `${f.rooms.length} ${f.rooms.length === 1 ? 'Raum' : 'Räume'} übernommen.`;
    const floors = [...(this._config.floors || [])];
    f.floors.forEach((x) => { if (!floors.find((y) => y.name === x.name)) floors.push(x); });
    this._config = { ...this._config, rooms: [...(this._config.rooms || []), ...f.rooms], floors };
    this._fire(); this._render();
  }

  _fire() {
    // nur Abweichungen von den Vorgaben speichern
    const strip = (v, d) => {
      if (Array.isArray(v)) return JSON.stringify(v) === JSON.stringify(d) ? undefined : v;
      if (rcIsObj(v)) {
        const o = {};
        for (const [k, x] of Object.entries(v)) { const s = strip(x, d?.[k]); if (s !== undefined) o[k] = s; }
        return Object.keys(o).length ? o : undefined;
      }
      if (v === '' || v === undefined || v === null) return undefined;
      return v === d ? undefined : v;
    };
    const out = { type: this._config.type || 'custom:room-climate-card' };
    for (const [k, v] of Object.entries(this._config)) {
      if (['type', 'floors_per_row', 'layout'].includes(k)) continue;
      if (k === 'rooms') { if ((v || []).length) out[k] = v; continue; }
      // Stockwerke nur behalten, wenn sie etwas festlegen (Reihenfolge zählt, sobald es mehrere gibt)
      if (k === 'floors') { if ((v || []).length) out[k] = v; continue; }
      const s = strip(v, RC_DEFAULTS[k]);
      if (s !== undefined) out[k] = s;
    }
    this._last = JSON.stringify(out);
    this.dispatchEvent(new CustomEvent('config-changed', { detail: { config: out }, bubbles: true, composed: true }));
  }
}

const RC_LABELS = { area: 'Bereich in Home Assistant', temperature: 'Temperatursensor', humidity: 'Feuchtesensor', mold: 'Schimmelindikator', battery: 'Batterie' };
const RC_ROOM_SCHEMA = [
  { name: 'area', selector: { area: {} } },
  { name: 'temperature', selector: { entity: { domain: 'sensor', device_class: 'temperature' } } },
  { name: 'humidity', selector: { entity: { domain: 'sensor', device_class: 'humidity' } } },
  { name: 'mold', selector: { entity: { domain: 'sensor' } } },
  { name: 'battery', selector: { entity: { domain: 'sensor', device_class: 'battery' } } },
];

const RC_EDIT_CSS = `
:host{display:block;font-size:14px;color:var(--primary-text-color);--soft:rgba(128,128,128,.14)}
button{font:inherit;color:inherit;border:0;background:var(--soft);border-radius:12px;padding:8px 10px;cursor:pointer}
button.sel{background:var(--acc);color:#000;font-weight:600}
.tabs{display:grid;grid-template-columns:repeat(4,1fr);gap:3px;padding:3px;background:var(--soft);border-radius:16px;margin-bottom:10px}
.tabs button{background:none;padding:8px 2px;font-size:13px}.tabs button.sel{background:var(--acc)}
p{font-size:12px;color:var(--secondary-text-color);margin:8px 2px}
em{display:block;font-style:normal;font-size:12px;color:var(--secondary-text-color);margin:10px 0 4px}
.list{display:flex;flex-direction:column;gap:6px}
.card{background:var(--soft);border-radius:16px;overflow:hidden}.card.pad{padding:10px 12px;margin-bottom:8px}.card.drag{background:color-mix(in srgb,var(--acc) 35%,transparent);box-shadow:0 6px 16px #0006}
.card.hl{box-shadow:inset 0 0 0 1.5px var(--hl)}
.grp{margin-bottom:8px}.gh{width:100%;display:flex;align-items:center;gap:10px;background:none;text-align:left;padding:12px;border-radius:0}.gh span{flex:1;min-width:0;display:flex;flex-direction:column}.gh strong{font-size:14px}.gb{padding:0 12px 12px}.gb>em:first-child{margin-top:0}
.info{width:22px;height:22px;min-width:0;padding:0;border-radius:50%;margin-left:6px;font:italic 700 13px serif;display:inline-flex;align-items:center;justify-content:center;vertical-align:middle}.help{background:var(--soft);border-radius:12px;padding:10px;line-height:1.6;color:var(--primary-text-color)}
.line{display:flex;align-items:stretch}.grip{background:none;font-size:22px;padding:0 8px;touch-action:none;cursor:grab;color:var(--secondary-text-color)}
.main{flex:1;min-width:0;display:flex;align-items:center;gap:10px;background:none;text-align:left;padding:6px 10px 6px 0}
.main>span:not(.mini):not(.tone){flex:1;min-width:0;display:flex;flex-direction:column}small{font-size:11px;color:var(--secondary-text-color);display:flex;align-items:center;gap:4px}
.star{color:#FFC20D;display:inline-flex}
.tone{width:10px;height:28px;border-radius:5px;flex:none}
.mini{width:32px;height:32px;flex:none;display:flex;align-items:center;justify-content:center;color:var(--acc)}.mini img{width:32px;height:32px;object-fit:contain}.mini .ln{display:flex}
.body{padding:0 12px 12px}
.chips{display:flex;gap:4px}.chips button{flex:1;padding:8px 2px;font-size:13px;min-width:0}.chips.wrap{flex-wrap:wrap}.chips.wrap button{flex:none;padding:8px 12px}.chips button:disabled{opacity:.4;cursor:default}.pick{margin-top:6px}
.sw{display:flex;align-items:center;gap:10px;padding:10px 0 2px;cursor:pointer}.sw span{flex:1}.sw input{position:absolute;opacity:0;width:0;height:0}
.sw b{width:38px;height:22px;border-radius:22px;background:#80808066;position:relative;flex:none}.sw b::after{content:"";position:absolute;left:3px;top:3px;width:16px;height:16px;border-radius:16px;background:#fff;transition:left .15s}
.sw input:checked+b{background:var(--acc)}.sw input:checked+b::after{left:19px}.sw input:focus-visible+b{outline:2px solid var(--acc);outline-offset:2px}
.sub{margin:-2px 0 4px 22px;padding-left:10px;border-left:2px solid var(--soft)}.sub .sw{padding-top:4px;font-size:13px}
input[type=text],input[type=number]{box-sizing:border-box;width:100%;font:inherit;color:var(--primary-text-color);background:var(--soft);border:1px solid var(--divider-color);border-radius:10px;padding:8px}
.tf{position:relative}.tf input{padding-right:36px}.clr{position:absolute;right:4px;top:50%;transform:translateY(-50%);width:28px;height:28px;padding:0;border-radius:50%;background:none;font-size:20px;line-height:1;color:var(--secondary-text-color)}.tf input:placeholder-shown+.clr{display:none}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:6px 10px}.num span{display:block;font-size:12px;color:var(--secondary-text-color);margin:6px 0 3px}
.fold{width:100%;display:flex;align-items:center;gap:10px;margin-top:10px;text-align:left}.fold>span:first-child{flex:1}.fold s{width:22px;height:22px;border-radius:7px;flex:none}.fold .mini{width:26px;height:26px}.fold .mini img{width:26px;height:26px}
.foldin{padding:4px 0 2px}
.swatches{display:grid;grid-template-columns:repeat(10,1fr);gap:4px;margin-top:8px}.swatches button{height:26px;min-width:0;padding:0;border-radius:7px}.swatches button.on{box-shadow:0 0 0 3px var(--primary-text-color)}
.fsw{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-top:6px}.fsw button{height:36px;padding:0;font-size:12px;color:#000}.fsw button:not([style]){color:inherit}.fsw button.on{box-shadow:0 0 0 3px var(--primary-text-color)}
.range{display:flex;align-items:center;gap:10px;margin-top:8px}.range input{flex:1}
.range input.hue{-webkit-appearance:none;appearance:none;height:18px;border-radius:9px;background:linear-gradient(90deg,#f88,#ff8,#8f8,#8ff,#88f,#f8f,#f88)}.hue::-webkit-slider-thumb{-webkit-appearance:none;width:10px;height:26px;border-radius:5px;background:#fff;box-shadow:0 0 4px #0008}
.range input.int{-webkit-appearance:none;appearance:none;height:14px;border-radius:7px;background:linear-gradient(90deg,var(--acc) var(--p),#8888884d var(--p))}.int::-webkit-slider-thumb{-webkit-appearance:none;width:10px;height:22px;border-radius:5px;background:#fff;box-shadow:0 0 4px #0008}.int::-moz-range-thumb{width:10px;height:22px;border:0;border-radius:5px;background:#fff;box-shadow:0 0 4px #0008}
.range .swipe:has(.hue) .bub{display:none!important}.range .swipe{position:relative;flex:1;display:flex;touch-action:pan-y;cursor:pointer;padding:6px 0}.range .swipe input{flex:1}
.bub{display:none;position:absolute;bottom:calc(100% + 2px);transform:translateX(-50%);z-index:5;padding:3px 9px;border-radius:10px;background:var(--acc);color:#000;font-size:15px;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums;box-shadow:0 4px 12px #0006;pointer-events:none}
.on>.bub{display:block}.off>.bub{background:#FF9999}
.pv{flex:none;min-width:58px;padding:6px 8px;font-size:13px;font-variant-numeric:tabular-nums}
.anchor{position:relative;height:0;z-index:6}.card:has(.anchor){overflow:visible}
.wpe{position:absolute;right:0;top:6px;box-sizing:border-box;width:min(240px,100%);border-radius:18px;padding:12px;background:var(--card-background-color,#1c1c1c);box-shadow:0 10px 30px #0009,0 0 0 1px var(--divider-color,#8884);text-align:center}
.wpe .ph{display:flex;justify-content:space-between;align-items:center}.wpe .ph .x{background:none;font-size:22px;padding:0 6px;line-height:1}
.pnum{display:flex;align-items:center;justify-content:center;gap:4px;margin-top:6px}.pnum span{font-size:18px;color:var(--secondary-text-color)}
.wpe .pnum input{width:84px;text-align:center;font-size:24px;font-weight:700;font-family:inherit;font-variant-numeric:tabular-nums;color:var(--acc);padding:4px 6px}
.wheels{position:relative;display:flex;justify-content:center;align-items:center;gap:6px;margin-top:6px}
.wheels::before{content:"";position:absolute;left:18%;right:18%;top:72px;height:36px;border-radius:12px;background:var(--acc);opacity:.28;pointer-events:none}
.wheel{position:relative;width:80px;height:180px;overflow-y:auto;overscroll-behavior:contain;scroll-snap-type:y mandatory;padding:0;scrollbar-width:none;-webkit-mask-image:linear-gradient(transparent,#000 32%,#000 68%,transparent);mask-image:linear-gradient(transparent,#000 32%,#000 68%,transparent)}.wheel::-webkit-scrollbar{display:none}
.wheel::before,.wheel::after{content:"";display:block;height:72px}.wheel button{display:block;width:100%;height:36px;padding:0;background:none;scroll-snap-align:center;font-size:17px;font-variant-numeric:tabular-nums;opacity:.55}.wheel button.sel{background:none;color:inherit;opacity:1;font-size:21px;font-weight:700}
.xd{width:100%;height:40px;margin-top:8px;background:var(--acc);color:#000;font-weight:600}
.hex{display:flex;gap:8px;align-items:center;margin-top:8px}.hex s{width:36px;height:36px;border-radius:10px;flex:none}
.styles{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}.styles button{display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 2px;font-size:11px;color:var(--acc);min-width:0}.styles button span{color:var(--primary-text-color)}.styles img{width:36px;height:36px;object-fit:contain}.styles button.sel span{color:#000}
.stabs{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}.stabs button{flex:1 0 auto;padding:6px 8px;font-size:12px;border-radius:10px}
.syms{display:grid;grid-template-columns:repeat(auto-fill,minmax(44px,1fr));gap:4px;max-height:236px;overflow-y:auto;overscroll-behavior:contain;margin-top:6px;color:var(--acc)}.syms button{padding:4px;height:44px;display:flex;align-items:center;justify-content:center;min-width:0}.syms img{width:34px;height:34px;object-fit:contain}.syms .auto{font-size:11px}.syms button.sel{box-shadow:0 0 0 2px var(--primary-text-color)}
.add{width:100%;margin-top:8px}.acts{display:grid;grid-template-columns:1fr;gap:4px;margin-top:12px}.del{color:var(--error-color,#c33)}
.undo{display:flex;align-items:center;gap:10px;padding:8px 8px 8px 14px;margin-bottom:8px;border-radius:14px;background:var(--soft);font-size:13px}.undo span{flex:1}.undo button{background:var(--acc);color:#000;font-weight:600}
.msg{color:var(--primary-text-color)}
.foot{display:flex;justify-content:space-between;gap:8px;margin-top:14px;font-size:12px;color:var(--secondary-text-color)}.foot a{color:inherit}
`;

if (!customElements.get('room-climate-card')) customElements.define('room-climate-card', RoomClimateCard);
if (!customElements.get('room-climate-card-editor')) customElements.define('room-climate-card-editor', RoomClimateCardEditor);
if (!customElements.get('room-climate-dialog')) customElements.define('room-climate-dialog', RoomClimateDialog);
window.customCards = window.customCards || [];
if (!window.customCards.find((c) => c.type === 'room-climate-card')) {
  window.customCards.push({ type: 'room-climate-card', name: 'Room Climate', description: 'Temperatur und Feuchte je Raum, nach Stockwerken gruppiert', preview: false });
}
console.info(`%c ROOM-CLIMATE-CARD %c ${RC_VERSION} `, 'background:#5B9BD5;color:#000;font-weight:bold', 'background:#C6E0B4;color:#000');
