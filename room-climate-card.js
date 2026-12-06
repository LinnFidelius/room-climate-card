/*
 * Room Climate Card – Raumklima nach Stockwerken für Home Assistant
 * Temperatur, Feuchte, Schimmelindikator, Taupunkt und Batterie je Raum, mit Farblogik und Verlauf.
 * Erstellt mit Claude (Anthropic). MIT-Lizenz.
 */
const RC_VERSION = '1.2.0';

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
  floor_layout: 'stacked',
  floors_per_row: 2,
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
  Object.keys(st).filter((e) => e.startsWith('sensor.') && st[e].attributes?.device_class === 'temperature' && !reg[e]?.entity_category
    && /°[CF]/.test(st[e].attributes?.unit_of_measurement || '') && !have.has(e)).sort().forEach((e) => {
    const aid = areaOf(e);
    if (!aid || !areas[aid]) return;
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

  connectedCallback() { if (!this._bound) this._bind(); }
  disconnectedCallback() { if (this._dlg) this._dlg.close(); }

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
    const fl = groups.map((g) => this._floor(g)).join('');
    body += c.floor_layout === 'side' && groups.length > 1
      ? `<div class="side" style="--fp:${Math.max(1, Math.min(4, Number(c.floors_per_row) || 2))}">${fl}</div>` : fl;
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
    const dot = (col, t) => `<div class="lz"><span class="lf" style="background:${col};width:5px;height:16px;border-radius:2px"></span><span>${t}</span></div>`;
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

  _floor(g) {
    const c = this._c;
    const infos = g.rooms.map((i) => this._info(c.rooms[i], i));
    const closed = this._closed(g.name);
    const ts = infos.map((x) => x.t).filter(Number.isFinite), hs = infos.map((x) => x.h).filter(Number.isFinite);
    const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
    const sum = [ts.length ? `Ø ${this._fmt(avg(ts))} °C` : '', hs.length ? `${this._fmt(avg(hs), 0)} %` : ''].filter(Boolean).join(' · ');
    const label = g.conf.label || g.name;
    const icon = g.conf.icon || 'mdi:layers-outline';
    const grid = closed ? '' : `<div class="${c.layout === 'list' ? 'liste' : 'grid'}" style="--cols:${c.floor_layout === 'side' ? 1 : Math.max(1, Math.min(4, Number(c.columns) || 2))}">${infos.map((x) => (c.layout === 'list' ? this._row(x) : this._tile(x))).join('')}</div>`;
    return `<div class="fl"><div class="fk tap" data-act="floor" data-f="${rcEsc(g.name)}" role="button" aria-expanded="${!closed}">
      <span class="fi">${this._icon(icon, 18)}</span><span class="fn ell">${rcEsc(label)}</span><span class="fs ell">${closed ? rcEsc(sum) : ''}</span>
      <span class="fc">${this._icon(closed ? 'mdi:chevron-down' : 'mdi:chevron-up', 20)}</span></div>${grid}</div>`;
  }

  _v(x) { return Number.isFinite(x); }

  // Dezenter Modus: farbiger Streifen am Rand zeigt den Zustand; Kachelfarbe nur in den Modi Komfortbereich und Farbverlauf
  _stripe(x, col) { return x.dots && col && col !== RC_COL.off ? `<span class="st" style="background:${col}"></span>` : ''; }
  _bg(x, col) { return x.full && col ? ` style="background:${col}"` : ''; }
  _sp(x, col) { return x.dots && col && col !== RC_COL.off ? ` sp" style="--s:${col}` : ''; }

  // Raumsymbol: 3D-Bild der Smart-Home-Icons, sonst Symbol aus Home Assistant
  _sym(x, size) {
    if (!this._c.show_icons) return '';
    const ic = x.s.icon || rcGuess(x.name);
    if (ic.startsWith('shi:')) {
      const u = window.shiBild ? window.shiBild(ic.slice(4), '3d-frei') : '';
      if (u) return `<img class="sym" src="${u}" alt="" draggable="false" style="width:${size}px;height:${size}px">`;
      return `<span class="sym" style="width:${size}px;height:${size}px">${this._icon(RC_MDI_FALLBACK, Math.round(size * .6))}</span>`;
    }
    return `<span class="sym" style="width:${size}px;height:${size}px">${this._icon(ic, Math.round(size * .6))}</span>`;
  }

  _pills(x) {
    const p = [];
    const pl = (col, inner, title = '') => `<span class="pl${this._sp(x, col)}"${this._bg(x, col)}${title ? ` title="${title}"` : ''}>${inner}</span>`;
    if (x.showH) p.push(pl(x.hc, this._v(x.h) ? `${this._fmt(x.h, 0)} ${rcEsc(x.hU)}` : '–', 'Luftfeuchte'));
    if (x.showM) p.push(pl(x.mc, `${this._icon('mdi:mushroom-outline', 12)} ${this._v(x.m) ? `${this._fmt(x.m, 0)} %` : '–'}`, 'Schimmelindikator'));
    if (x.showD) p.push(`<span class="pl" title="Taupunkt">${this._icon('mdi:water-thermometer-outline', 12)} ${this._v(x.dp) ? `${this._fmt(x.dp)} °C` : '–'}</span>`);
    return p.join('');
  }

  _bat(x) {
    return x.showB && x.lowBat ? `<span class="bat" title="Batterie schwach: ${this._fmt(x.b, 0)} %">${this._icon('mdi:battery-low', 16)}</span>` : '';
  }

  _tile(x) {
    const tv = x.showT ? (this._v(x.t) ? `${this._fmt(x.t)}<small>${rcEsc(x.tU)}</small>` : '–') : '';
    return `<div class="t tap${this._v(x.t) ? '' : ' na'}${x.full ? ' col' : ''}" data-act="room" data-r="${x.i}"${this._bg(x, x.showT ? x.tc : RC_COL.off)} role="button" tabindex="0">
      ${x.showT ? this._stripe(x, x.tc) : ''}${this._sym(x, 46)}
      <div class="tb"><div class="tn ell">${rcEsc(x.name)}${this._bat(x)}</div><div class="tv">${tv}</div><div class="tx">${this._pills(x)}</div></div></div>`;
  }

  _row(x) {
    const tv = x.showT ? (this._v(x.t) ? `${this._fmt(x.t)} ${rcEsc(x.tU)}` : '–') : '';
    return `<div class="z tap${this._v(x.t) ? '' : ' na'}${x.full ? ' col' : ''}" data-act="room" data-r="${x.i}"${this._bg(x, x.showT ? x.tc : RC_COL.off)} role="button" tabindex="0">
      ${x.showT ? this._stripe(x, x.tc) : ''}${this._sym(x, 36)}
      <span class="zn ell">${rcEsc(x.name)}${this._bat(x)}</span><span class="zt">${tv}</span><span class="zp">${this._pills(x)}</span></div>`;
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
  .fl { margin-top:6px; }
  .fk { display:flex; align-items:center; gap:8px; min-height:36px; padding:2px 0; }
  .fi { color:var(--acc); display:flex; } .fn { font-size:13px; font-weight:500; }
  .fs { flex:1; text-align:right; opacity:.7; font-variant-numeric:tabular-nums; }
  .fc { margin-left:auto; display:flex; opacity:.7; }
  .fk .fn + .fs { margin-left:auto; } .fk .fs:empty { display:none; }
  .grid { display:grid; grid-template-columns:repeat(var(--cols,2), minmax(0,1fr)); gap:8px; margin:4px 0 6px; }
  .side { display:grid; grid-template-columns:repeat(var(--fp,2), minmax(0,1fr)); gap:4px 14px; align-items:start; }
  .t { position:relative; overflow:hidden; border-radius:12px; padding:8px 10px 8px 15px; background:var(--secondary-background-color, #EDEDED); color:var(--primary-text-color); display:flex; align-items:center; gap:8px; min-height:64px; box-sizing:border-box; min-width:0; }
  .t.col { color:#000; }
  .t.na { opacity:.6; }
  .st { position:absolute; left:0; top:0; bottom:0; width:6px; }
  .sym { flex:none; display:flex; align-items:center; justify-content:center; object-fit:contain; color:var(--acc); pointer-events:none; }
  .tb { flex:1; min-width:0; display:flex; flex-direction:column; gap:1px; }
  .tn { font-size:12px; opacity:.85; display:flex; align-items:center; gap:4px; } .t.col .tn { opacity:1; }
  .bat { display:flex; flex:none; }
  .tv { font-size:20px; font-weight:600; line-height:1.15; font-variant-numeric:tabular-nums; white-space:nowrap; }
  .tv small { font-size:11px; font-weight:400; margin-left:2px; }
  .tx { display:flex; flex-wrap:wrap; gap:3px; margin-top:2px; }
  .tx:empty { display:none; }
  .pl { display:inline-flex; align-items:center; gap:3px; background:var(--card-background-color, #fff); color:var(--primary-text-color); border-radius:4px; padding:1px 6px; box-shadow:inset 0 0 0 1px var(--divider-color); font-size:11px; font-variant-numeric:tabular-nums; white-space:nowrap; }
  .pl.sp { padding-left:8px; box-shadow:inset 3px 0 0 0 var(--s), inset 0 0 0 1px var(--divider-color); }
  .t.col .pl { color:#000; background:rgba(255,255,255,.55); box-shadow:inset 0 0 0 1px rgba(0,0,0,.14); }
  .liste { display:flex; flex-direction:column; gap:6px; margin:4px 0 6px; }
  .z { position:relative; overflow:hidden; border-radius:12px; background:var(--secondary-background-color, #EDEDED); display:flex; align-items:center; gap:8px; padding:6px 10px 6px 15px; min-height:48px; box-sizing:border-box; }
  .z.col { color:#000; }
  .zn { flex:1; display:flex; align-items:center; gap:4px; font-size:13px; }
  .zt { font-size:15px; font-weight:600; min-width:60px; text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; }
  .zp { display:flex; gap:3px; justify-content:flex-end; flex-wrap:wrap; }
  .z.na { opacity:.6; }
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
const RC_LABELS = {
  name: 'Titel (leer = ohne Titel)', layout: 'Darstellung', color_mode: 'Farblogik', fields: 'Angezeigte Werte', columns: 'Kacheln je Zeile (1 bis 4)', show_icons: 'Symbole anzeigen (3D aus Smart-Home-Icons)', floor_layout: 'Stockwerke', floors_per_row: 'Stockwerke nebeneinander (Anzahl)',
  history_hours: 'Verlauf im Pop-up (Stunden)', accent_color: 'Hervorhebungsfarbe', tap_action: 'Antippen eines Raums', show_info: 'Info-Symbol (Farberklärung) anzeigen',
  comfort: 'Komfortbereich (Standard für alle Räume)', temp_min: 'Temperatur von (°C)', temp_max: 'Temperatur bis (°C)', temp_tol: 'Toleranz Temperatur (°C)',
  hum_min: 'Feuchte von (%)', hum_max: 'Feuchte bis (%)', hum_tol: 'Toleranz Feuchte (%)',
  gradient: 'Farbverlauf', min: 'Blau bei (°C)', max: 'Rot bei (°C)', mold: 'Schimmelindikator', warn: 'Gelb ab (%)', crit: 'Rot ab (%)', battery_warn: 'Batteriewarnung unter (%)',
  area: 'Bereich in Home Assistant', floor: 'Stockwerk (leer = aus Home Assistant)', icon: 'Symbol', temperature: 'Temperatursensor', humidity: 'Feuchtesensor',
  battery: 'Batterie', label: 'Anzeigename',
};
const RC_OPT = (a) => a.map(([value, label]) => ({ value, label }));
const RC_SCHEMA = [
  { name: 'name', selector: { text: {} } },
  { type: 'grid', name: '', schema: [
    { name: 'layout', selector: { select: { mode: 'dropdown', options: RC_OPT([['tiles', 'Kacheln'], ['list', 'Liste']]) } } },
    { name: 'color_mode', selector: { select: { mode: 'dropdown', options: RC_OPT([['subtle', 'Streifen (dezent)'], ['comfort', 'Komfortbereich (Kachelfarbe)'], ['gradient', 'Farbverlauf (Kachelfarbe)'], ['off', 'Keine Farben']]) } } },
  ] },
  { name: 'fields', selector: { select: { multiple: true, mode: 'list', options: RC_OPT(Object.entries(RC_FIELDS)) } } },
  { type: 'grid', name: '', schema: [
    { name: 'columns', selector: { number: { min: 1, max: 4, mode: 'box' } } },
    { name: 'floors_per_row', selector: { number: { min: 1, max: 4, mode: 'box' } } },
    { name: 'history_hours', selector: { number: { min: 1, max: 720, mode: 'box' } } },
  ] },
  { name: 'tap_action', selector: { select: { mode: 'dropdown', options: RC_OPT([['popup', 'Verlauf öffnen'], ['more-info', 'Details von Home Assistant'], ['none', 'Nichts']]) } } },
  { name: 'floor_layout', selector: { select: { mode: 'dropdown', options: RC_OPT([['stacked', 'Untereinander'], ['side', 'Nebeneinander']]) } } },
  { name: 'show_icons', selector: { boolean: {} } },
  { name: 'accent_color', selector: { select: { mode: 'dropdown', custom_value: true, options: RC_OPT([['#5B9BD5', 'Blau'], ['#9AC1E4', 'Hellblau'], ['#7CE0DE', 'Türkis'], ['#C6E0B4', 'Grün'], ['#FFC20D', 'Gelb'], ['#EF8D4B', 'Orange'], ['#FF9999', 'Rosa'], ['#8497B0', 'Graublau']]) } } },
  { name: 'show_info', selector: { boolean: {} } },
  { type: 'expandable', name: 'comfort', title: RC_LABELS.comfort, schema: [
    { type: 'grid', name: '', schema: [
      { name: 'temp_min', selector: { number: { step: 0.5, mode: 'box' } } }, { name: 'temp_max', selector: { number: { step: 0.5, mode: 'box' } } },
      { name: 'hum_min', selector: { number: { mode: 'box' } } }, { name: 'hum_max', selector: { number: { mode: 'box' } } },
      { name: 'temp_tol', selector: { number: { step: 0.5, mode: 'box' } } }, { name: 'hum_tol', selector: { number: { mode: 'box' } } },
    ] },
  ] },
  { type: 'expandable', name: 'gradient', title: RC_LABELS.gradient, schema: [
    { type: 'grid', name: '', schema: [{ name: 'min', selector: { number: { mode: 'box' } } }, { name: 'max', selector: { number: { mode: 'box' } } }] },
  ] },
  { type: 'expandable', name: 'mold', title: RC_LABELS.mold, schema: [
    { type: 'grid', name: '', schema: [{ name: 'warn', selector: { number: { mode: 'box' } } }, { name: 'crit', selector: { number: { mode: 'box' } } }] },
  ] },
  { name: 'battery_warn', selector: { number: { min: 1, max: 100, mode: 'box' } } },
];
const RC_ROOM_SCHEMA = [
  { name: 'name', selector: { text: {} } },
  { name: 'area', selector: { area: {} } },
  { name: 'floor', selector: { text: {} } },
  { name: 'icon', selector: { icon: {} } },
  { name: 'temperature', selector: { entity: { domain: 'sensor', device_class: 'temperature' } } },
  { name: 'humidity', selector: { entity: { domain: 'sensor', device_class: 'humidity' } } },
  { name: 'mold', selector: { entity: { domain: 'sensor' } } },
  { name: 'battery', selector: { entity: { domain: 'sensor', device_class: 'battery' } } },
  { name: 'fields', selector: { select: { multiple: true, mode: 'list', options: RC_OPT(Object.entries(RC_FIELDS)) } } },
  { name: 'color_mode', selector: { select: { mode: 'dropdown', options: RC_OPT([['', 'Standard der Karte'], ['subtle', 'Streifen'], ['comfort', 'Komfortbereich'], ['gradient', 'Farbverlauf'], ['off', 'Keine Farben']]) } } },
  { type: 'grid', name: '', schema: [
    { name: 'temp_min', selector: { number: { step: 0.5, mode: 'box' } } }, { name: 'temp_max', selector: { number: { step: 0.5, mode: 'box' } } },
    { name: 'hum_min', selector: { number: { mode: 'box' } } }, { name: 'hum_max', selector: { number: { mode: 'box' } } },
  ] },
];
const RC_FLOOR_SCHEMA = [
  { name: 'name', selector: { text: {} } },
  { name: 'label', selector: { text: {} } },
  { name: 'icon', selector: { icon: {} } },
];

class RoomClimateCardEditor extends HTMLElement {
  constructor() { super(); this._config = {}; this._built = false; this._open = { rooms: -1, floors: -1 }; }

  setConfig(config) {
    this._config = JSON.parse(JSON.stringify(config || {}));
    if (!this._built) this._build(); else this._refresh();
  }

  set hass(hass) {
    this._hass = hass;
    this.querySelectorAll('ha-form').forEach((f) => { f.hass = hass; });
  }

  async _loadHa() {
    if (customElements.get('ha-form') && customElements.get('ha-entity-picker')) return;
    try {
      const helpers = await window.loadCardHelpers();
      const card = await helpers.createCardElement({ type: 'entities', entities: [] });
      await card.constructor.getConfigElement();
    } catch (e) { /* ignorieren */ }
  }

  _label(s) { return RC_LABELS[s.name] || s.title || s.name; }

  async _build() {
    this._built = true;
    await this._loadHa();
    this.innerHTML = `<style>
        .rc-item { margin:6px 0; border:1px solid var(--divider-color, #555); border-radius:10px; }
        .rc-row { display:flex; align-items:center; gap:6px; padding:6px 8px; }
        .rc-title { flex:1; min-width:0; cursor:pointer; }
        .rc-name { font-size:14px; color:var(--primary-text-color); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .rc-sub { font-size:12px; color:var(--secondary-text-color); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .rc-row button, .rc-add { background:none; border:1px solid var(--divider-color, #555); color:var(--primary-text-color); border-radius:6px; font-size:14px; cursor:pointer; }
        .rc-row button { width:34px; height:32px; flex:none; }
        .rc-detail { display:none; padding:0 8px 8px; } .rc-item.open .rc-detail { display:block; }
        .rc-add { margin:8px 0 4px; padding:8px 12px; width:100%; }
        .rc-hint { font-size:12px; color:var(--secondary-text-color); margin:4px 0 8px; }
        .rc-inner { padding:0 4px 8px; }
        .rc-panel { margin-top:8px; display:block; }
      </style>
      <div class="rc-main"></div>
      ${['floors', 'rooms'].map((k) => `<ha-expansion-panel class="rc-panel" data-k="${k}" outlined header="${k === 'rooms' ? 'Räume' : 'Stockwerke (Reihenfolge und Namen)'}">
        <div class="rc-inner"><div class="rc-hint">${k === 'rooms'
    ? 'Das Stockwerk kommt aus Home Assistant (Bereich), lässt sich aber je Raum überschreiben, z. B. „Außen“.'
    : 'Optional: legt Reihenfolge, Anzeigename und Symbol fest. Ohne Eintrag sortiert die Karte nach Etagenhöhe aus Home Assistant.'}</div>
        <div class="rc-list"></div>
        ${k === 'rooms' ? '<button class="rc-add rc-find">Räume aus Home Assistant übernehmen</button>' : '<button class="rc-add rc-sync">Stockwerke aus den Räumen ableiten</button>'}
        <button class="rc-add rc-new">${k === 'rooms' ? 'Raum hinzufügen' : 'Stockwerk hinzufügen'}</button></div></ha-expansion-panel>`).join('')}
      <div class="rc-hint" style="display:flex;justify-content:space-between;margin-top:12px"><a href="https://github.com/LinnFidelius/room-climate-card/issues/new/choose" target="_blank" rel="noopener" style="color:inherit">Fehler melden oder Wunsch äußern</a><span>Room Climate Card ${RC_VERSION}</span></div>`;
    const main = document.createElement('ha-form');
    main.hass = this._hass;
    main.schema = RC_SCHEMA;
    main.computeLabel = (s) => this._label(s);
    main.addEventListener('value-changed', (e) => {
      e.stopPropagation();
      this._config = { ...e.detail.value, type: this._config.type, rooms: this._config.rooms || [], floors: this._config.floors || [] };
      this._fire();
    });
    this._main = main;
    this.querySelector('.rc-main').appendChild(main);
    this.querySelectorAll('.rc-panel').forEach((panel) => {
      const k = panel.dataset.k;
      panel.querySelector('.rc-new').addEventListener('click', () => {
        const list = [...(this._config[k] || []), k === 'rooms' ? {} : { name: '' }];
        this._config = { ...this._config, [k]: list };
        this._open[k] = list.length - 1;
        this._renderList(k);
        this._fire();
      });
      const find = panel.querySelector('.rc-find');
      if (find) find.addEventListener('click', () => this._findRooms());
      const sync = panel.querySelector('.rc-sync');
      if (sync) sync.addEventListener('click', () => this._syncFloors());
    });
    this._refresh();
  }

  _findRooms() {
    const known = (this._config.rooms || []).map((r) => r.temperature).filter(Boolean);
    const f = rcFind(this._hass, known);
    if (!f.rooms.length) { window.alert('Keine weiteren Temperatursensoren mit Bereich gefunden.'); return; }
    const floors = [...(this._config.floors || [])];
    f.floors.forEach((x) => { if (!floors.find((y) => y.name === x.name)) floors.push(x); });
    this._config = { ...this._config, rooms: [...(this._config.rooms || []), ...f.rooms], floors };
    this._open.rooms = -1;
    this._renderList('rooms'); this._renderList('floors');
    this._fire();
  }

  _syncFloors() {
    const c = rcMerge(RC_DEFAULTS, this._config);
    const st = this._hass || {};
    const names = rcGroup({ ...c, floors: [] }, (r) => (st.areas?.[r.area]?.floor_id ? st.floors?.[st.areas[r.area].floor_id]?.name : ''),
      (n) => { const f = Object.values(st.floors || {}).find((x) => x.name === n); return f ? (f.level ?? 0) : undefined; }).map((g) => ({ name: g.name }));
    const old = this._config.floors || [];
    this._config = { ...this._config, floors: names.map((n) => old.find((o) => o.name === n.name) || n) };
    this._renderList('floors');
    this._fire();
  }

  _refresh() {
    if (this._main) {
      this._main.hass = this._hass;
      this._main.data = rcMerge(RC_DEFAULTS, this._config);
    }
    this._renderList('rooms'); this._renderList('floors');
  }

  _renderList(k) {
    const panel = this.querySelector(`.rc-panel[data-k="${k}"]`);
    if (!panel) return;
    const wrap = panel.querySelector('.rc-list');
    const list = this._config[k] || [];
    wrap.innerHTML = '';
    list.forEach((it, i) => {
      const hs = this._hass;
      const title = k === 'rooms' ? (it.name || hs?.areas?.[it.area]?.name || it.temperature || 'Neuer Raum') : (it.label || it.name || 'Neues Stockwerk');
      const sub = k === 'rooms' ? (it.floor || '') : '';
      const d = document.createElement('div');
      d.className = `rc-item${this._open[k] === i ? ' open' : ''}`;
      d.innerHTML = `<div class="rc-row"><div class="rc-title"><div class="rc-name"></div><div class="rc-sub"></div></div>
        <button class="up" title="Nach oben" aria-label="Nach oben">↑</button><button class="dn" title="Nach unten" aria-label="Nach unten">↓</button>
        <button class="ed" title="Bearbeiten" aria-label="Bearbeiten">✎</button><button class="rm" title="Entfernen" aria-label="Entfernen">✕</button></div><div class="rc-detail"></div>`;
      d.querySelector('.rc-name').textContent = title;
      d.querySelector('.rc-sub').textContent = sub;
      const toggle = () => { this._open[k] = this._open[k] === i ? -1 : i; this._renderList(k); };
      d.querySelector('.rc-title').addEventListener('click', toggle);
      d.querySelector('.ed').addEventListener('click', toggle);
      d.querySelector('.up').addEventListener('click', () => this._move(k, i, -1));
      d.querySelector('.dn').addEventListener('click', () => this._move(k, i, 1));
      d.querySelector('.rm').addEventListener('click', () => {
        const l = [...(this._config[k] || [])]; l.splice(i, 1);
        this._config = { ...this._config, [k]: l }; this._open[k] = -1; this._renderList(k); this._fire();
      });
      if (this._open[k] === i) {
        const f = document.createElement('ha-form');
        f.hass = this._hass;
        f.schema = k === 'rooms' ? RC_ROOM_SCHEMA : RC_FLOOR_SCHEMA;
        f.computeLabel = (s) => this._label(s);
        f.data = it;
        f.addEventListener('value-changed', (e) => {
          e.stopPropagation();
          const l = [...(this._config[k] || [])];
          const v = { ...e.detail.value };
          Object.keys(v).forEach((x) => { if (v[x] === '' || v[x] === undefined || (Array.isArray(v[x]) && !v[x].length)) delete v[x]; });
          l[i] = v; this._config = { ...this._config, [k]: l }; this._fire();
          d.querySelector('.rc-name').textContent = k === 'rooms' ? (v.name || hs?.areas?.[v.area]?.name || v.temperature || 'Neuer Raum') : (v.label || v.name || 'Neues Stockwerk');
        });
        d.querySelector('.rc-detail').appendChild(f);
      }
      wrap.appendChild(d);
    });
  }

  _move(k, i, dir) {
    const l = [...(this._config[k] || [])], j = i + dir;
    if (j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]];
    this._config = { ...this._config, [k]: l };
    if (this._open[k] === i) this._open[k] = j; else if (this._open[k] === j) this._open[k] = i;
    this._renderList(k); this._fire();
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
      if (k === 'type') continue;
      if (k === 'rooms' || k === 'floors') { if ((v || []).length) out[k] = v; continue; }
      const s = strip(v, RC_DEFAULTS[k]);
      if (s !== undefined) out[k] = s;
    }
    this.dispatchEvent(new CustomEvent('config-changed', { detail: { config: out }, bubbles: true, composed: true }));
  }
}

if (!customElements.get('room-climate-card')) customElements.define('room-climate-card', RoomClimateCard);
if (!customElements.get('room-climate-card-editor')) customElements.define('room-climate-card-editor', RoomClimateCardEditor);
if (!customElements.get('room-climate-dialog')) customElements.define('room-climate-dialog', RoomClimateDialog);
window.customCards = window.customCards || [];
if (!window.customCards.find((c) => c.type === 'room-climate-card')) {
  window.customCards.push({ type: 'room-climate-card', name: 'Room Climate', description: 'Temperatur und Feuchte je Raum, nach Stockwerken gruppiert', preview: false });
}
console.info(`%c ROOM-CLIMATE-CARD %c ${RC_VERSION} `, 'background:#5B9BD5;color:#000;font-weight:bold', 'background:#C6E0B4;color:#000');
