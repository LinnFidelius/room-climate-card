/*
 * Room Climate Card – Raumklima nach Stockwerken für Home Assistant
 * Temperatur, Feuchte, Schimmelindikator, Taupunkt und Batterie je Raum, mit Farblogik und Verlauf.
 * Erstellt mit Claude (Anthropic). MIT-Lizenz.
 */
const RC_VERSION = '1.3.0';

// Pastelltöne der Designfarben für Zustände, Linien und Akzente
const RC_COL = {
  cold: '#9AC1E4', cool: '#CCFFFF', ok: '#C6E0B4', warn: '#FFE8A2', hot: '#FF9999', off: '#EDEDED',
  accent: '#5B9BD5', hum: '#EF8D4B', ink: '#000000',
};
const RC_STOPS = [[0, '#9AC1E4'], [0.3, '#C6E0B4'], [0.55, '#FFE8A2'], [0.8, '#F8CBAD'], [1, '#FF9999']];

const RC_FIELDS = {
  temperature: 'Temperatur', humidity: 'Feuchte', mold: 'Schimmelindikator', dewpoint: 'Taupunkt', battery: 'Batterie',
};

const RC_DEFAULTS = {
  name: '',
  layout: 'tiles',
  color_mode: 'subtle',
  columns: 2,
  show_icons: true,
  icon_style: '3d-frei',
  floor_layout: 'flow',
  fields: ['temperature', 'humidity'],
  history_hours: 24,
  accent_color: RC_COL.accent,
  tap_action: 'popup',
  show_info: true,
  comfort: { temp_min: 19, temp_max: 24, temp_tol: 1.5, hum_min: 40, hum_max: 60, hum_tol: 5 },
  gradient: { min: 15, max: 28 },
  mold: { warn: 60, crit: 80 },
  battery_warn: 20,
  floors: [],
  rooms: [],
};

// ---------- Hilfsfunktionen ----------
const rcIsObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
function rcMerge(a, b) {
  const o = { ...a };
  for (const [k, v] of Object.entries(b || {})) o[k] = rcIsObj(v) && rcIsObj(a?.[k]) ? rcMerge(a[k], v) : v;
  return o;
}
const rcEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
  : rcBand(t, r.tmin, r.tmax, r.ttol, RC_COL.cold, RC_COL.cool, RC_COL.hot, RC_COL.warn));
const rcHumColor = (h, r) => rcBand(h, r.hmin, r.hmax, r.htol, RC_COL.cold, RC_COL.cool, RC_COL.hot, RC_COL.warn);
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
    icon: o.icon || '',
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
    rcMorph(x, y);
  });
  for (let i = an.length - 1; i >= bn.length; i--) an[i].remove();
}

// ---------- Karte ----------
class RoomClimateCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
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
    if (this._c.floor_layout === 'side') this._c.floor_layout = 'flow';
    this._key = `room-climate-card:${this._c.name || 'karte'}`;
    this._html = '';
    this._render();
  }

  set hass(h) {
    this._hass = h;
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = null; this._render(); if (this._dlg) this._dlg.update(); });
  }

  get hass() { return this._hass; }

  getCardSize() { return Math.max(3, Math.ceil((this._c?.rooms.length || 3) / (this._c?.columns || 3)) * 2); }
  getGridOptions() { return { columns: 12, min_columns: 6, rows: 'auto' }; }

  connectedCallback() {
    if (!this._bound) this._bind();
    // Breite beobachten: auf schmalen Bildschirmen weniger Kacheln je Zeile, damit nichts abgeschnitten wird
    if (!this._ro && window.ResizeObserver) {
      this._ro = new ResizeObserver((e) => {
        const w = Math.round(e[0].contentRect.width);
        if (w && Math.abs(w - (this._w || 0)) > 4) { this._w = w; this._render(); }
      });
      this._ro.observe(this);
    }
  }
  disconnectedCallback() { if (this._dlg) this._dlg.close(); if (this._ro) { this._ro.disconnect(); this._ro = null; } }

  // Kacheln je Zeile, begrenzt durch die verfügbare Breite
  _cols() {
    const c = this._c, want = Math.max(1, Math.min(6, Number(c.columns) || 2));
    if (!this._w) return want;
    const min = c.layout === 'list' ? 250 : (c.show_icons ? 150 : 118);
    return Math.max(1, Math.min(want, Math.floor((this._w - 28 + 8) / (min + 8))));
  }

  // ---------- Werte ----------
  _st(id) { return id ? this._hass?.states?.[id] : undefined; }
  _val(id) { const s = this._st(id); const v = s ? parseFloat(s.state) : NaN; return v; }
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
      i, s, name: this._roomName(r), t, h, m, b, dp,
      tU: this._unit(r.temperature, '°C'), hU: this._unit(r.humidity, '%'),
      showT: has('temperature') && r.temperature, showH: has('humidity') && r.humidity,
      showM: has('mold') && r.mold, showD: has('dewpoint') && r.temperature && r.humidity, showB: has('battery') && r.battery,
      tc: Number.isFinite(t) ? rcTempColor(t, s) : RC_COL.off,
      hc: Number.isFinite(h) ? rcHumColor(h, s) : RC_COL.off,
      mc: Number.isFinite(m) ? rcMoldColor(m, this._c) : RC_COL.off,
      lowBat: Number.isFinite(b) && b <= this._c.battery_warn,
      full: s.mode === 'comfort' || s.mode === 'gradient', dots: s.mode === 'subtle',
    };
  }

  // ---------- Auf-/Zuklappen ----------
  _closed(f) { try { return localStorage.getItem(`${this._key}:${f}`) === '1'; } catch (e) { return !!this[`_c_${f}`]; } }
  _toggleFloor(f) {
    const nv = !this._closed(f);
    try { localStorage.setItem(`${this._key}:${f}`, nv ? '1' : '0'); } catch (e) { this[`_c_${f}`] = nv; }
    this._html = '';
    this._render();
  }

  // ---------- Rendern ----------
  _icon(i, size = 18, extra = '') { return `<ha-icon icon="${rcEsc(i)}" style="--mdc-icon-size:${size}px${extra}"></ha-icon>`; }

  _render() {
    if (!this._c || !this._hass) return;
    const c = this._c;
    const groups = rcGroup(c, (r) => this._floorOf(r), (n) => this._levelOf(n));
    let body = this._head();
    if (this._legend) body += this._legendHtml();
    if (!c.rooms.length) body += '<div class="leer">Noch keine Räume. Im Karteneditor Räume übernehmen oder hinzufügen.</div>';
    const cols = this._cols();
    body += `<div class="fls" style="--cols:${cols}">${groups.map((g) => this._floor(g, cols)).join('')}</div>`;
    if (body === this._html) return;
    this._html = body;
    if (!this._sc) {
      this.shadowRoot.innerHTML = `<style>${RC_CSS}</style><ha-card><div class="rc"></div></ha-card>`;
      this._sc = this.shadowRoot.querySelector('.rc');
      this._sc.style.setProperty('--acc', c.accent_color || RC_COL.accent);
    }
    this._sc.style.setProperty('--acc', c.accent_color || RC_COL.accent);
    rcPatch(this._sc, body);
  }

  _head() {
    const c = this._c;
    if (!c.name && !c.show_info) return '';
    return `<div class="kopf"><div class="kn ell">${rcEsc(c.name)}</div>${c.show_info
      ? `<button class="chip tap${this._legend ? ' an' : ''}" data-act="info" title="Farben erklären" aria-label="Farben erklären">${this._icon('mdi:information-outline', 18)}</button>` : ''}</div>`;
  }

  _legendHtml() {
    const c = this._c, k = c.comfort;
    const sw = (col, t) => `<div class="lz"><span class="lf" style="background:${col}"></span><span>${t}</span></div>`;
    const u = '°C';
    const dot = (col, t) => `<div class="lz"><span class="lf" style="background:${col};width:4px;height:16px;border-radius:2px"></span><span>${t}</span></div>`;
    const full = c.color_mode === 'comfort' || c.color_mode === 'gradient';
    const modus = c.color_mode === 'off' ? '<div class="lh">Keine Farben aktiv.</div>'
      : c.color_mode === 'gradient'
        ? sw(RC_COL.cold, `Farbverlauf von ${c.gradient.min} ${u} (blau) bis ${c.gradient.max} ${u} (rot)`)
        : full
          ? `${sw(RC_COL.ok, `Im Komfortbereich (${k.temp_min} bis ${k.temp_max} ${u})`)}${sw(RC_COL.warn, `Knapp darüber (bis ${k.temp_tol} ${u})`)}${sw(RC_COL.hot, 'Deutlich zu warm')}${sw(RC_COL.cool, 'Knapp darunter')}${sw(RC_COL.cold, 'Deutlich zu kalt')}`
          : `${dot(RC_COL.ok, `Im Komfortbereich (${k.temp_min} bis ${k.temp_max} ${u})`)}${dot(RC_COL.warn, `Knapp darüber (bis ${k.temp_tol} ${u})`)}${dot(RC_COL.hot, 'Deutlich zu warm')}${dot(RC_COL.cool, 'Knapp darunter')}${dot(RC_COL.cold, 'Deutlich zu kalt')}`;
    return `<div class="leg"><div class="lt">Temperatur</div>${modus}
      ${c.color_mode === 'off' ? '' : `<div class="lt">Feuchte, Schimmel</div>${[[RC_COL.ok, `Feuchte ${k.hum_min} bis ${k.hum_max} %`], [RC_COL.warn, 'Knapp darüber, Schimmelindikator ab ' + c.mold.warn + ' %'], [RC_COL.hot, 'Deutlich zu feucht, Schimmelindikator ab ' + c.mold.crit + ' %'], [RC_COL.cold, 'Zu trocken']].map((x) => (full ? sw : dot)(x[0], x[1])).join('')}`}
      <div class="lt">Hinweis</div><div class="lh">Komfortbereiche lassen sich je Raum im Editor ändern. Antippen öffnet den Verlauf.</div></div>`;
  }

  _floor(g, cols) {
    const c = this._c, list = c.layout === 'list';
    const infos = g.rooms.map((i) => this._info(c.rooms[i], i));
    const closed = this._closed(g.name);
    const ts = infos.map((x) => x.t).filter(Number.isFinite), hs = infos.map((x) => x.h).filter(Number.isFinite);
    const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
    const sum = [ts.length ? `Ø ${this._fmt(avg(ts))} °C` : '', hs.length ? `${this._fmt(avg(hs), 0)} %` : ''].filter(Boolean).join(' · ');
    // Breite: so viele Kacheln wie Räume (Liste: eine Spalte), anpassbar je Stockwerk; untereinander = volle Breite
    const auto = list ? 1 : infos.length;
    const span = c.floor_layout === 'stacked' ? cols : Math.max(1, Math.min(cols, Number(g.conf.width) || auto));
    const start = g.conf.new_row ? 'grid-column-start:1;' : '';
    const ic = g.conf.icon ? `<span class="fi">${this._symHtml(g.conf.icon, '', 'fsym')}</span>` : '';
    const inner = closed ? '' : `<div class="${list ? 'liste' : 'grid'}" style="--cols:${list ? 1 : span}">${infos.map((x) => (list ? this._row(x) : this._tile(x))).join('')}</div>`;
    return `<div class="fl" style="${start}grid-column-end:span ${span}"><div class="fk tap" data-act="floor" data-f="${rcEsc(g.name)}" role="button" aria-expanded="${!closed}">
      ${ic}<span class="fn ell">${rcEsc(g.conf.label || g.name)}</span><span class="fs ell">${rcEsc(sum)}</span>
      <span class="fc">${this._icon(closed ? 'mdi:chevron-down' : 'mdi:chevron-up', 18)}</span></div>${inner}</div>`;
  }

  _v(x) { return Number.isFinite(x); }

  // Symbol: Smart-Home-Icons im gewählten Stil (shi:<name>), sonst Home-Assistant-Symbol
  _symHtml(icon, name, cls) {
    const ic = icon || rcGuess(name);
    const st = this._c.icon_style || '3d-frei';
    if (ic.startsWith('shi:')) {
      const n = ic.slice(4);
      if (st !== 'linie' && window.shiBild) {
        const u = window.shiBild(n, st) || window.shiBild(n, '3d-frei');
        if (u) return `<img class="${cls}" src="${u}" alt="" draggable="false">`;
      }
      return `<span class="${cls} ln">${this._icon(window.shiBild ? ic : RC_MDI_FALLBACK, 22)}</span>`;
    }
    return `<span class="${cls} ln">${this._icon(ic, 22)}</span>`;
  }
  _sym(x) { return this._c.show_icons ? this._symHtml(x.s.icon, x.name, 'sym') : ''; }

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
  _bg(x) { return x.full && x.showT && this._v(x.t) ? ` style="background:${x.tc}"` : ''; }

  _bat(x) {
    return x.showB && x.lowBat ? `<span class="bat" title="Batterie schwach: ${this._fmt(x.b, 0)} %">${this._icon('mdi:battery-low', 16)}</span>` : '';
  }

  _tile(x) {
    const v = this._vals(x);
    return `<div class="t tap${this._v(x.t) || this._v(x.h) ? '' : ' na'}${x.full ? ' col' : ''}${this._c.show_icons ? ' si' : ''}" data-act="room" data-r="${x.i}"${this._bg(x)} role="button" tabindex="0"><div class="ti">
      ${this._sym(x)}<div class="tn"><span class="ell">${rcEsc(x.name)}</span>${this._bat(x)}</div>
      <div class="vs">${v.main}</div>${v.extra ? `<div class="vk">${v.extra}</div>` : ''}</div></div>`;
  }

  _row(x) {
    const v = this._vals(x);
    return `<div class="z tap${this._v(x.t) || this._v(x.h) ? '' : ' na'}${x.full ? ' col' : ''}" data-act="room" data-r="${x.i}"${this._bg(x)} role="button" tabindex="0">
      ${this._sym(x)}<span class="zn"><span class="ell">${rcEsc(x.name)}</span>${this._bat(x)}</span><span class="zv">${v.extra}${v.main}</span></div>`;
  }

  // ---------- Bedienung ----------
  _bind() {
    this._bound = true;
    const act = (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      const a = el.dataset.act;
      if (a === 'floor') this._toggleFloor(el.dataset.f);
      else if (a === 'info') { this._legend = !this._legend; this._html = ''; this._render(); }
      else if (a === 'room') this._open(Number(el.dataset.r));
    };
    this.shadowRoot.addEventListener('click', act);
    this.shadowRoot.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(e); } });
  }

  _open(i) {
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
    dlg.style.setProperty('--acc', this._c.accent_color || RC_COL.accent);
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
  .rc { display:flex; flex-direction:column; color:var(--primary-text-color); font-size:12px; --acc:#5B9BD5; }
  .tap { cursor:pointer; -webkit-tap-highlight-color:transparent; user-select:none; -webkit-user-select:none; }
  .ell { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0; }
  .leer { opacity:.6; padding:12px 0; text-align:center; }
  .kopf { display:flex; align-items:center; gap:8px; min-height:32px; margin-bottom:2px; }
  .kn { flex:1; font-size:15px; font-weight:500; }
  .chip { background:none; border:1px solid var(--divider-color); border-radius:50%; width:32px; height:32px; padding:0; display:flex; align-items:center; justify-content:center; color:var(--primary-text-color); cursor:pointer; flex:none; }
  .chip.an { border-color:var(--acc); color:var(--acc); }
  .leg { border:1px solid var(--divider-color); border-radius:10px; padding:8px 10px; margin:4px 0 6px; font-size:12px; }
  .lt { font-weight:500; margin:6px 0 3px; } .lt:first-child { margin-top:0; }
  .lz { display:flex; align-items:center; gap:8px; margin:2px 0; } .lf { width:14px; height:14px; border-radius:4px; flex:none; }
  .lh { opacity:.75; }
  .fls { display:grid; grid-template-columns:repeat(var(--cols,2), minmax(0,1fr)); gap:4px 8px; align-items:start; }
  .fl { min-width:0; margin-top:4px; }
  .fk { display:flex; align-items:center; gap:8px; min-height:34px; padding:0 2px; color:var(--secondary-text-color); }
  .fi { display:flex; flex:none; } .fi .fsym { width:22px; height:22px; object-fit:contain; } .fi .ln { color:var(--acc); }
  .fn { font-size:13px; font-weight:600; color:var(--primary-text-color); }
  .fs { flex:1; text-align:right; font-size:12px; font-variant-numeric:tabular-nums; }
  .fc { display:flex; flex:none; }
  .grid { display:grid; grid-template-columns:repeat(var(--cols,2), minmax(0,1fr)); gap:8px; margin:2px 0 6px; }
  .t { container-type:inline-size; border-radius:12px; background:var(--secondary-background-color, #EDEDED); color:var(--primary-text-color); min-width:0; box-sizing:border-box; }
  .t.col { color:#000; } .t.na { opacity:.6; }
  .ti { display:grid; grid-template-columns:auto minmax(0,1fr); grid-template-areas:"s n" "v v" "k k"; align-items:center; gap:4px 8px; padding:8px 10px 9px; }
  .t:not(.si) .ti { grid-template-areas:"n n" "v v" "k k"; }
  .sym { grid-area:s; width:30px; height:30px; object-fit:contain; flex:none; display:flex; align-items:center; justify-content:center; pointer-events:none; }
  .ln { color:var(--acc); } .col .ln { color:#000; }
  .tn { grid-area:n; display:flex; align-items:center; gap:4px; font-size:13px; font-weight:500; min-width:0; }
  .vs { grid-area:v; display:flex; flex-wrap:wrap; gap:4px 12px; }
  .vk { grid-area:k; display:flex; flex-wrap:wrap; gap:2px 10px; }
  @container (min-width: 200px) {
    .t.si .ti { grid-template-areas:"s n" "s v" "s k"; column-gap:10px; }
    .t.si .sym { width:48px; height:48px; }
  }
  .v { display:inline-flex; align-items:baseline; gap:2px; white-space:nowrap; font-variant-numeric:tabular-nums; }
  .v b { font-size:19px; font-weight:600; line-height:1.15; } .v small { font-size:11px; opacity:.75; }
  .v.sp { padding-left:7px; box-shadow:inset 3px 0 0 0 var(--s); border-radius:1px; }
  .v.k { align-items:center; gap:3px; opacity:.85; } .v.k b { font-size:12px; font-weight:500; }
  .bat { display:flex; flex:none; color:var(--error-color, #c33); }
  .liste { display:flex; flex-direction:column; gap:6px; margin:2px 0 6px; }
  .z { border-radius:12px; background:var(--secondary-background-color, #EDEDED); display:flex; align-items:center; gap:10px; padding:6px 12px; min-height:46px; box-sizing:border-box; min-width:0; }
  .z .sym { width:32px; height:32px; }
  .z.col { color:#000; } .z.na { opacity:.6; }
  .zn { flex:1; min-width:0; display:flex; align-items:center; gap:4px; font-size:14px; }
  .zv { display:flex; align-items:center; gap:10px; flex:none; }
  .zv .v b { font-size:16px; }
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

// ---------- Editor ----------
// ---------- Editor (Aufbau wie bei Shutter Plan: Reiter, Auswahlknöpfe, Schalter) ----------
const RC_COLORS = ['#FFE8A2', '#FFC20D', '#FFFFCC', '#CC9900', '#EF8D4B', '#F8CBAD', '#FF9999', '#FFCCFF', '#CCCCFF', '#CCFFFF', '#BCDFCE', '#C6E0B4', '#9AC1E4', '#5B9BD5', '#8497B0', '#EDEDED'];
const RC_COLORS_MORE = ['#F2F2F2', '#D9D9D9', '#BFBFBF', '#A6A6A6', '#808080', '#FFFFFF', '#FFF3B0', '#FFD54F', '#FFB300', '#FF8A65', '#E57373', '#81C784', '#4DD0E1', '#9575CD'];
const rcColor = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v.toUpperCase() : RC_COL.accent);
const rcHue = (h) => '#' + [0, 8, 4].map((n) => Math.round(255 * (0.75 - 0.25 * Math.max(-1, Math.min((n + h / 30) % 12 - 3, 9 - (n + h / 30) % 12, 1)))).toString(16).padStart(2, '0')).join('').toUpperCase();
const RC_STYLES = [['3d-frei', '3D'], ['3d', '3D mit Sockel'], ['2d-frei', '2D'], ['2d', '2D mit Sockel'], ['icon-frei', 'Icon'], ['linie', 'Linie']];
const RC_MODES = [['subtle', 'Streifen'], ['comfort', 'Kachel: Komfort'], ['gradient', 'Kachel: Verlauf'], ['off', 'Keine']];
const rcChev = (up) => `<svg width="16" height="16" viewBox="0 0 24 24"><path d="${up ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'}" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

class RoomClimateCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._config = {}; this._tab = 'rooms'; this._open = { rooms: -1, floors: -1 }; this._fold = '';
  }

  setConfig(config) {
    const j = JSON.stringify(config || {});
    if (j === this._last) return; // eigenes Echo nicht neu zeichnen, sonst verliert ein Eingabefeld den Fokus
    this._config = JSON.parse(j);
    this._render();
  }

  set hass(h) {
    const first = !this._hass;
    this._hass = h;
    this.shadowRoot.querySelectorAll('ha-form').forEach((f) => { f.hass = h; });
    if (first) { this._loadHa(); this._render(); }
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

  get _c() { return rcMerge(RC_DEFAULTS, this._config); }

  _chips(attr, current, options, wrap) {
    return `<div class="chips${wrap ? ' wrap' : ''}">${options.map(([v, t]) => `<button ${attr} data-v="${rcEsc(v)}" class="${String(current) === String(v) ? 'sel' : ''}" aria-pressed="${String(current) === String(v)}">${t}</button>`).join('')}</div>`;
  }
  _switch(attr, on, label) { return `<label class="sw"><span>${label}</span><input type="checkbox" ${attr} ${on ? 'checked' : ''}><b></b></label>`; }
  _num(attr, value, label, ph = '', step = 1) {
    return `<label class="num"><span>${label}</span><input type="number" inputmode="decimal" step="${step}" ${attr} value="${value ?? ''}" placeholder="${ph}"></label>`;
  }

  // Symbolbild für Editor-Vorschau
  _symImg(name, style) {
    const st = style || this._c.icon_style;
    if (st === 'linie') return `<ha-icon icon="shi:${rcEsc(name)}" style="--mdc-icon-size:26px"></ha-icon>`;
    const u = window.shiBild ? (window.shiBild(name, st) || window.shiBild(name, '3d-frei')) : '';
    return u ? `<img src="${u}" alt="">` : '';
  }
  _symOf(icon, fallbackName) {
    const ic = icon || rcGuess(fallbackName);
    if (ic.startsWith('shi:')) return this._symImg(ic.slice(4));
    return `<ha-icon icon="${rcEsc(ic)}" style="--mdc-icon-size:24px"></ha-icon>`;
  }

  // Auswahl eines Symbols: Raster aller Smart-Home-Icons, dazu Automatisch und eigenes Home-Assistant-Symbol
  _picker(kind, i, current, auto) {
    const names = window.shiBilder ? window.shiBilder('3d-frei') : [];
    const a = `data-pick="${kind}" data-i="${i}"`;
    const sel = (v) => (String(current || '') === v ? ' sel' : '');
    return `<div class="syms"><button ${a} data-v="" class="auto${sel('')}">${auto}</button>${names.map((n) => `<button ${a} data-v="shi:${n}" class="${sel(`shi:${n}`)}" title="${n}">${this._symImg(n)}</button>`).join('')}</div>
      ${names.length ? '' : '<p>Für die Bildsymbole die Smart-Home-Icons (ab 1.6.0) über den Marketplace installieren.</p>'}
      <em>Oder Symbol aus Home Assistant, z. B. mdi:sofa</em><input type="text" data-pick-text="${kind}" data-i="${i}" value="${current && !String(current).startsWith('shi:') ? rcEsc(current) : ''}" placeholder="mdi:…">`;
  }

  _foldBox(key, label, inner, right = '') {
    const open = this._fold === key;
    return `<button class="fold" data-fold="${key}" aria-expanded="${open}"><span>${label}</span>${right}${rcChev(open)}</button>${open ? `<div class="foldin">${inner}</div>` : ''}`;
  }

  _colorPicker(cur) {
    const c = rcColor(cur);
    return this._foldBox('color', 'Farbe der Hervorhebung', `<div class="swatches">${[...RC_COLORS, ...RC_COLORS_MORE].map((x) => `<button data-color="${x}" style="background:${x}" class="${c === x ? 'on' : ''}" aria-label="${x}"></button>`).join('')}</div>
      <em>Frei wählen</em><div class="range"><input class="hue" type="range" min="0" max="100" value="12" data-hue aria-label="Farbton"></div>
      <div class="hex"><s style="background:${c}"></s><input type="text" data-hex value="${c}" maxlength="7" aria-label="Farbcode"></div>`, `<s style="background:${c}"></s>`);
  }

  // ---------- Reiter ----------
  _tabView() {
    const c = this._c;
    const tile = c.layout !== 'list';
    return `<div class="card pad"><em>Titel</em><input type="text" data-cfg-text="name" value="${rcEsc(this._config.name || '')}" placeholder="ohne Titel">
      <em>Darstellung</em>${this._chips('data-cfg="layout"', c.layout, [['tiles', 'Kacheln'], ['list', 'Liste']])}
      <em>${tile ? 'Kacheln je Zeile' : 'Spalten'}</em>${this._chips('data-cfg="columns" data-n', c.columns, [1, 2, 3, 4, 5, 6].map((n) => [n, String(n)]))}
      <p>Auf schmalen Bildschirmen werden es automatisch weniger, damit nichts abgeschnitten wird.</p>
      <em>Stockwerke</em>${this._chips('data-cfg="floor_layout"', c.floor_layout, [['flow', 'Nebeneinander, wenn Platz'], ['stacked', 'Untereinander']])}
      ${this._switch('data-cfg-bool="show_icons"', c.show_icons, 'Raumsymbole anzeigen')}
      ${c.show_icons ? `<em>Symbolstil</em><div class="styles">${RC_STYLES.map(([v, t]) => `<button data-cfg="icon_style" data-v="${v}" class="${c.icon_style === v ? 'sel' : ''}">${this._symImg('sofa', v)}<span>${t}</span></button>`).join('')}</div>` : ''}
      ${this._colorPicker(c.accent_color)}</div>
      <div class="card pad"><em>Antippen eines Raums</em>${this._chips('data-cfg="tap_action"', c.tap_action, [['popup', 'Verlauf'], ['more-info', 'Details'], ['none', 'Nichts']])}
      ${c.tap_action === 'popup' ? `<em>Verlauf startet mit</em>${this._chips('data-cfg="history_hours" data-n', c.history_hours, [[6, '6 h'], [24, '24 h'], [72, '3 Tage'], [168, '7 Tage']])}` : ''}
      ${this._switch('data-cfg-bool="show_info"', c.show_info, 'Info-Symbol mit Farberklärung')}</div>`;
  }

  _tabValues() {
    const c = this._c, k = c.comfort;
    return `<div class="card pad"><em>Angezeigte Werte (Standard für alle Räume)</em>
      ${Object.entries(RC_FIELDS).map(([f, t]) => this._switch(`data-field="${f}"`, c.fields.includes(f), t)).join('')}</div>
      <div class="card pad"><em>Farben</em>${this._chips('data-cfg="color_mode"', c.color_mode, RC_MODES, true)}
      <p>${{ subtle: 'Neutrale Kacheln, ein farbiger Streifen an jedem Wert zeigt, ob er im Komfortbereich liegt.', comfort: 'Die ganze Kachel wird nach dem Komfortbereich eingefärbt.', gradient: 'Die ganze Kachel wird als Verlauf von kalt (blau) nach warm (rot) eingefärbt.', off: 'Keine Farben, nur Werte.' }[c.color_mode] || ''}</p>
      <p>Grün: im Komfortbereich. Gelb und Rot: zu warm bzw. zu feucht. Hellblau und Blau: zu kalt bzw. zu trocken.</p></div>
      <div class="card pad"><em>Komfortbereich (Standard für alle Räume)</em>
      <div class="grid2">${this._num('data-cfg-num="comfort.temp_min"', k.temp_min, 'Temperatur von °C', '', 0.5)}${this._num('data-cfg-num="comfort.temp_max"', k.temp_max, 'bis °C', '', 0.5)}
      ${this._num('data-cfg-num="comfort.hum_min"', k.hum_min, 'Feuchte von %')}${this._num('data-cfg-num="comfort.hum_max"', k.hum_max, 'bis %')}
      ${this._num('data-cfg-num="comfort.temp_tol"', k.temp_tol, 'Gelb/Hellblau bis ± °C', '', 0.5)}${this._num('data-cfg-num="comfort.hum_tol"', k.hum_tol, 'Gelb/Hellblau bis ± %')}</div>
      <p>Innerhalb der Toleranz gilt ein Wert als knapp daneben (gelb bzw. hellblau), darüber hinaus deutlich (rot bzw. blau).</p></div>
      ${c.color_mode === 'gradient' ? `<div class="card pad"><em>Farbverlauf</em><div class="grid2">${this._num('data-cfg-num="gradient.min"', c.gradient.min, 'Blau bei °C')}${this._num('data-cfg-num="gradient.max"', c.gradient.max, 'Rot bei °C')}</div></div>` : ''}
      <div class="card pad"><em>Schimmelindikator</em><div class="grid2">${this._num('data-cfg-num="mold.warn"', c.mold.warn, 'Gelb ab %')}${this._num('data-cfg-num="mold.crit"', c.mold.crit, 'Rot ab %')}</div>
      <em>Batterie</em>${this._num('data-cfg-num="battery_warn"', c.battery_warn, 'Warnsymbol unter %')}</div>`;
  }

  _floorNames() {
    const c = this._c;
    const st = this._hass || {};
    return rcGroup(c, (r) => (st.areas?.[r.area]?.floor_id ? st.floors?.[st.areas[r.area].floor_id]?.name : ''),
      (n) => { const f = Object.values(st.floors || {}).find((x) => x.name === n); return f ? (f.level ?? 0) : undefined; }).map((g) => g.name);
  }

  _roomTitle(r) { return r.name || this._hass?.areas?.[r.area]?.name || this._hass?.states?.[r.temperature]?.attributes?.friendly_name || 'Neuer Raum'; }

  _tabRooms() {
    const c = this._c, rooms = this._config.rooms || [];
    const floors = [...new Set([...(this._config.floors || []).map((f) => f.name), ...this._floorNames()])];
    const list = rooms.map((r, i) => {
      const open = this._open.rooms === i;
      const s = rcRoom(c, r);
      const own = Array.isArray(r.fields) && r.fields.length;
      const body = open ? `<div class="body">
        <em>Name</em><input type="text" data-room-text="name" data-i="${i}" value="${rcEsc(r.name || '')}" placeholder="${rcEsc(this._hass?.areas?.[r.area]?.name || '')}">
        <em>Stockwerk</em>${this._chips(`data-room="floor" data-i="${i}"`, r.floor || '', [['', 'Aus Home Assistant'], ...floors.map((f) => [f, rcEsc(f)])], true)}
        <div class="haf" data-i="${i}"></div>
        ${this._foldBox(`sym${i}`, 'Symbol', this._picker('rooms', i, r.icon, 'Auto'), `<span class="mini">${this._symOf(r.icon, this._roomTitle(r))}</span>`)}
        ${this._switch(`data-room-own="${i}"`, own, 'Eigene Auswahl der Werte')}
        ${own ? Object.entries(RC_FIELDS).map(([f, t]) => this._switch(`data-room-field="${f}" data-i="${i}"`, s.fields.includes(f), t)).join('') : ''}
        <em>Farben</em>${this._chips(`data-room="color_mode" data-i="${i}"`, r.color_mode || '', [['', 'Wie Karte'], ...RC_MODES], true)}
        <em>Komfortbereich (leer = wie Karte)</em><div class="grid2">
        ${this._num(`data-room-num="temp_min" data-i="${i}"`, r.temp_min, 'Temperatur von °C', c.comfort.temp_min, 0.5)}${this._num(`data-room-num="temp_max" data-i="${i}"`, r.temp_max, 'bis °C', c.comfort.temp_max, 0.5)}
        ${this._num(`data-room-num="hum_min" data-i="${i}"`, r.hum_min, 'Feuchte von %', c.comfort.hum_min)}${this._num(`data-room-num="hum_max" data-i="${i}"`, r.hum_max, 'bis %', c.comfort.hum_max)}</div>
        <div class="acts"><button data-del="rooms" data-i="${i}" class="del">Raum entfernen</button></div></div>` : '';
      return `<div class="card${open ? ' open' : ''}" data-row="${i}" data-k="rooms"><div class="line"><button class="grip" aria-label="Verschieben">⋮⋮</button>
        <button class="main" data-openrow="rooms" data-i="${i}"><span class="mini">${c.show_icons ? this._symOf(r.icon, this._roomTitle(r)) : ''}</span><span>${rcEsc(this._roomTitle(r))}<small>${rcEsc(r.floor || this._hass?.floors?.[this._hass?.areas?.[r.area]?.floor_id]?.name || '')}</small></span>${rcChev(open)}</button></div>${body}</div>`;
    }).join('');
    return `<div class="list">${list || '<p>Noch keine Räume.</p>'}</div>
      <button class="add" data-find>Räume aus Home Assistant übernehmen</button><button class="add" data-new="rooms">Raum hinzufügen</button>
      <p>Reihenfolge per Griff links verschieben. Das Stockwerk kommt aus dem Bereich in Home Assistant und lässt sich je Raum überschreiben.</p>`;
  }

  _tabFloors() {
    const c = this._c, fl = this._config.floors || [];
    const list = fl.map((f, i) => {
      const open = this._open.floors === i;
      const body = open ? `<div class="body">
        <em>Name (wie in Home Assistant bzw. beim Raum)</em><input type="text" data-floor-text="name" data-i="${i}" value="${rcEsc(f.name || '')}">
        <em>Anzeigename</em><input type="text" data-floor-text="label" data-i="${i}" value="${rcEsc(f.label || '')}" placeholder="${rcEsc(f.name || '')}">
        <em>Breite in ${c.layout === 'list' ? 'Spalten' : 'Kacheln'}</em>${this._chips(`data-floor="width" data-i="${i}"`, f.width || '', [['', 'Auto'], ...[1, 2, 3, 4, 5, 6].map((n) => [n, String(n)])], true)}
        ${this._switch(`data-floor-bool="new_row" data-i="${i}"`, !!f.new_row, 'In neuer Zeile beginnen')}
        ${this._foldBox(`fsym${i}`, 'Symbol neben dem Namen', this._picker('floors', i, f.icon, 'Keins'), f.icon ? `<span class="mini">${this._symOf(f.icon)}</span>` : '')}
        <div class="acts"><button data-del="floors" data-i="${i}" class="del">Stockwerk entfernen</button></div></div>` : '';
      return `<div class="card${open ? ' open' : ''}" data-row="${i}" data-k="floors"><div class="line"><button class="grip" aria-label="Verschieben">⋮⋮</button>
        <button class="main" data-openrow="floors" data-i="${i}"><span>${rcEsc(f.label || f.name || 'Neues Stockwerk')}<small>${f.width ? `Breite ${f.width}` : 'Breite automatisch'}${f.new_row ? ' · neue Zeile' : ''}</small></span>${rcChev(open)}</button></div>${body}</div>`;
    }).join('');
    return `<p>Legt Reihenfolge, Anzeigename und Breite fest. „Auto“ nimmt so viele Kacheln, wie das Stockwerk Räume hat. Passen zwei Stockwerke zusammen in eine Zeile, stehen sie nebeneinander.</p>
      <div class="list">${list || '<p>Ohne Einträge sortiert die Karte nach Etagenhöhe aus Home Assistant.</p>'}</div>
      <button class="add" data-sync>Stockwerke aus den Räumen übernehmen</button><button class="add" data-new="floors">Stockwerk hinzufügen</button>`;
  }

  _render() {
    if (!this._hass) return;
    const tabs = [['rooms', 'Räume'], ['floors', 'Stockwerke'], ['values', 'Werte'], ['view', 'Anzeige']];
    const body = { rooms: () => this._tabRooms(), floors: () => this._tabFloors(), values: () => this._tabValues(), view: () => this._tabView() }[this._tab]();
    const acc = rcColor(this._c.accent_color);
    this.shadowRoot.innerHTML = `<style>${RC_EDIT_CSS}:host{--acc:${acc}}</style><div class="tabs">${tabs.map(([k, t]) => `<button data-tab="${k}" class="${this._tab === k ? 'sel' : ''}">${t}</button>`).join('')}</div>
      ${body}<div class="foot"><a href="https://github.com/LinnFidelius/room-climate-card/issues/new/choose" target="_blank" rel="noopener">Fehler melden oder Wunsch äußern</a><span>Room Climate Card ${RC_VERSION}</span></div>`;
    // Sensorauswahl mit der Suche von Home Assistant
    this.shadowRoot.querySelectorAll('.haf').forEach((el) => {
      const i = Number(el.dataset.i), r = (this._config.rooms || [])[i] || {};
      const f = document.createElement('ha-form');
      f.hass = this._hass;
      f.schema = RC_ROOM_SCHEMA;
      f.computeLabel = (s) => RC_LABELS[s.name] || s.name;
      f.data = r;
      f.addEventListener('value-changed', (e) => {
        e.stopPropagation();
        const v = { ...r, ...e.detail.value };
        Object.keys(v).forEach((x) => { if (v[x] === '' || v[x] === undefined || v[x] === null) delete v[x]; });
        this._room(i, v, false);
      });
      el.appendChild(f);
    });
    this._bind();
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
    if (v === '' || v === undefined || v === null || (Array.isArray(v) && !v.length)) delete r[k]; else r[k] = v;
    this._room(i, r);
  }
  _floorSet(i, k, v) {
    const l = [...(this._config.floors || [])], f = { ...(l[i] || {}) };
    if (v === '' || v === undefined || v === null || v === false) delete f[k]; else f[k] = v;
    l[i] = f; this._config = { ...this._config, floors: l };
    this._fire(); this._render();
  }

  _bind() {
    const q = (sel, ev, fn) => this.shadowRoot.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, (e) => fn(el, e)));
    const num = (el) => { const v = parseFloat(String(el.value).replace(',', '.')); return Number.isFinite(v) ? v : ''; };
    q('[data-tab]', 'click', (el) => { this._tab = el.dataset.tab; this._fold = ''; this._render(); });
    q('[data-fold]', 'click', (el) => { this._fold = this._fold === el.dataset.fold ? '' : el.dataset.fold; this._render(); });
    q('[data-cfg]', 'click', (el) => this._setPath(el.dataset.cfg, el.hasAttribute('data-n') ? Number(el.dataset.v) : el.dataset.v));
    q('[data-cfg-text]', 'change', (el) => this._setPath(el.dataset.cfgText, el.value.trim()));
    q('[data-cfg-bool]', 'change', (el) => this._setPath(el.dataset.cfgBool, el.checked));
    q('[data-cfg-num]', 'change', (el) => this._setPath(el.dataset.cfgNum, num(el)));
    q('[data-field]', 'change', () => this._setPath('fields', [...this.shadowRoot.querySelectorAll('[data-field]')].filter((x) => x.checked).map((x) => x.dataset.field)));
    q('[data-color]', 'click', (el) => this._setPath('accent_color', el.dataset.color));
    q('[data-hue]', 'input', (el) => { const c = rcHue(el.value * 3.6), box = el.closest('.foldin'); box.querySelector('.hex s').style.background = c; box.querySelector('[data-hex]').value = c; });
    q('[data-hue]', 'change', (el) => this._setPath('accent_color', rcHue(el.value * 3.6)));
    q('[data-hex]', 'change', (el) => { const v = el.value.trim().replace(/^#?/, '#').toUpperCase(); if (rcColor(v) === v) this._setPath('accent_color', v); else el.value = rcColor(this._c.accent_color); });
    q('[data-openrow]', 'click', (el) => { const k = el.dataset.openrow, i = Number(el.dataset.i); this._open[k] = this._open[k] === i ? -1 : i; this._fold = ''; this._render(); });
    q('[data-room]', 'click', (el) => this._roomSet(Number(el.dataset.i), el.dataset.room, el.dataset.v));
    q('[data-room-text]', 'change', (el) => this._roomSet(Number(el.dataset.i), el.dataset.roomText, el.value.trim()));
    q('[data-room-num]', 'change', (el) => this._roomSet(Number(el.dataset.i), el.dataset.roomNum, num(el)));
    q('[data-room-own]', 'change', (el) => { const i = Number(el.dataset.roomOwn); this._roomSet(i, 'fields', el.checked ? [...this._c.fields] : []); });
    q('[data-room-field]', 'change', (el) => { const i = Number(el.dataset.i); this._roomSet(i, 'fields', [...this.shadowRoot.querySelectorAll(`[data-room-field][data-i="${i}"]`)].filter((x) => x.checked).map((x) => x.dataset.roomField)); });
    q('[data-floor]', 'click', (el) => this._floorSet(Number(el.dataset.i), el.dataset.floor, el.dataset.floor === 'width' && el.dataset.v ? Number(el.dataset.v) : el.dataset.v));
    q('[data-floor-text]', 'change', (el) => this._floorSet(Number(el.dataset.i), el.dataset.floorText, el.value.trim()));
    q('[data-floor-bool]', 'change', (el) => this._floorSet(Number(el.dataset.i), el.dataset.floorBool, el.checked));
    const pick = (el, v) => { const i = Number(el.dataset.i); if (el.dataset.pick === 'rooms' || el.dataset.pickText === 'rooms') this._roomSet(i, 'icon', v); else this._floorSet(i, 'icon', v); };
    q('[data-pick]', 'click', (el) => pick(el, el.dataset.v));
    q('[data-pick-text]', 'change', (el) => pick(el, el.value.trim()));
    q('[data-del]', 'click', (el) => {
      const k = el.dataset.del, l = [...(this._config[k] || [])]; l.splice(Number(el.dataset.i), 1);
      this._config = { ...this._config, [k]: l }; this._open[k] = -1; this._fire(); this._render();
    });
    q('[data-new]', 'click', (el) => {
      const k = el.dataset.new, l = [...(this._config[k] || []), k === 'rooms' ? {} : { name: '' }];
      this._config = { ...this._config, [k]: l }; this._open[k] = l.length - 1; this._fire(); this._render();
    });
    q('[data-find]', 'click', () => this._findRooms());
    q('[data-sync]', 'click', () => this._syncFloors());
    q('.grip', 'pointerdown', (el, e) => this._drag(el, e));
  }

  // Verschieben per Griff (wie bei Shutter Plan)
  _drag(grip, ev) {
    ev.preventDefault();
    const row = grip.closest('[data-row]'), list = row.parentElement, k = row.dataset.k;
    grip.setPointerCapture(ev.pointerId);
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
      const old = this._config[k] || [];
      const order = [...list.children].map((el) => Number(el.dataset.row));
      this._config = { ...this._config, [k]: order.map((i) => old[i]) };
      this._open[k] = -1; this._fire(); this._render();
    };
    grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
  }

  _findRooms() {
    const known = (this._config.rooms || []).map((r) => r.temperature).filter(Boolean);
    const f = rcFind(this._hass, known);
    if (!f.rooms.length) { window.alert('Keine weiteren Temperatursensoren mit Bereich gefunden.'); return; }
    const floors = [...(this._config.floors || [])];
    f.floors.forEach((x) => { if (!floors.find((y) => y.name === x.name)) floors.push(x); });
    this._config = { ...this._config, rooms: [...(this._config.rooms || []), ...f.rooms], floors };
    this._fire(); this._render();
  }

  _syncFloors() {
    const old = this._config.floors || [];
    this._config = { ...this._config, floors: this._floorNames().map((n) => old.find((o) => o.name === n) || { name: n }) };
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
      if (k === 'type' || k === 'floors_per_row') continue;
      if (k === 'rooms' || k === 'floors') { if ((v || []).length) out[k] = v; continue; }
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
.line{display:flex;align-items:stretch}.grip{background:none;font-size:16px;letter-spacing:-3px;padding:0 10px;touch-action:none;cursor:grab;color:var(--secondary-text-color)}
.main{flex:1;min-width:0;display:flex;align-items:center;gap:10px;background:none;text-align:left;padding:6px 10px 6px 0}
.main>span:not(.mini){flex:1;min-width:0;display:flex;flex-direction:column}small{font-size:11px;color:var(--secondary-text-color)}
.mini{width:32px;height:32px;flex:none;display:flex;align-items:center;justify-content:center;color:var(--acc)}.mini img{width:32px;height:32px;object-fit:contain}
.body{padding:0 12px 12px}
.chips{display:flex;gap:4px}.chips button{flex:1;padding:8px 2px;font-size:13px}.chips.wrap{flex-wrap:wrap}.chips.wrap button{flex:none;padding:8px 12px}
.sw{display:flex;align-items:center;gap:10px;padding:10px 0 2px;cursor:pointer}.sw span{flex:1}.sw input{position:absolute;opacity:0;width:0;height:0}
.sw b{width:38px;height:22px;border-radius:22px;background:#80808066;position:relative;flex:none}.sw b::after{content:"";position:absolute;left:3px;top:3px;width:16px;height:16px;border-radius:16px;background:#fff;transition:left .15s}
.sw input:checked+b{background:var(--acc)}.sw input:checked+b::after{left:19px}.sw input:focus-visible+b{outline:2px solid var(--acc);outline-offset:2px}
input[type=text],input[type=number]{box-sizing:border-box;width:100%;font:inherit;color:var(--primary-text-color);background:var(--soft);border:1px solid var(--divider-color);border-radius:10px;padding:8px}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:6px 10px}.num span{display:block;font-size:12px;color:var(--secondary-text-color);margin:6px 0 3px}
.fold{width:100%;display:flex;align-items:center;gap:10px;margin-top:10px;text-align:left}.fold>span:first-child{flex:1}.fold s{width:22px;height:22px;border-radius:7px;flex:none}
.foldin{padding:4px 0 2px}
.swatches{display:grid;grid-template-columns:repeat(10,1fr);gap:4px;margin-top:8px}.swatches button{height:26px;min-width:0;padding:0;border-radius:7px}.swatches button.on{box-shadow:0 0 0 3px var(--primary-text-color)}
.range{display:flex;align-items:center;gap:10px;margin-top:8px}.range input{flex:1}
.range input.hue{-webkit-appearance:none;appearance:none;height:18px;border-radius:9px;background:linear-gradient(90deg,#f88,#ff8,#8f8,#8ff,#88f,#f8f,#f88)}.hue::-webkit-slider-thumb{-webkit-appearance:none;width:10px;height:26px;border-radius:5px;background:#fff;box-shadow:0 0 4px #0008}
.hex{display:flex;gap:8px;align-items:center;margin-top:8px}.hex s{width:36px;height:36px;border-radius:10px;flex:none}
.styles{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}.styles button{display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 2px;font-size:11px;color:var(--acc)}.styles button span{color:var(--primary-text-color)}.styles img{width:36px;height:36px;object-fit:contain}.styles button.sel span{color:#000}
.syms{display:grid;grid-template-columns:repeat(auto-fill,minmax(44px,1fr));gap:4px;max-height:220px;overflow-y:auto;margin-top:6px;color:var(--acc)}.syms button{padding:4px;height:44px;display:flex;align-items:center;justify-content:center}.syms img{width:34px;height:34px;object-fit:contain}.syms .auto{font-size:11px}
.add{width:100%;margin-top:8px}.acts{display:grid;grid-template-columns:1fr;gap:4px;margin-top:12px}.del{color:var(--error-color,#c33)}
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
