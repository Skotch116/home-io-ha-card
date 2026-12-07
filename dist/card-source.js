// The 3D page's source inside the Home Assistant dashboard card (page.html?card): the house from the files saved by
// Home.io's Save House Files (`plan.json` + `house.glb`, by default in config/www/homeio/, served as /local/homeio/),
// the accessories from the dashboard's own `hass` object, which home-io-card.js hands to this frame. No token: commands
// go through `hass.callService`, as the dashboard's own cards send them, with the dashboard's sign-in.
//
// An unlock or a garage door opening asks for a confirming tap first. An alarm panel is never an accessory here, so it
// can't be disarmed from the card.

import { devicesFrom, verbs, needsPIN, degrees, command, isFahrenheit } from './ha-helpers.js';

const q = new URLSearchParams(location.search);
const base = (q.get('house') || '/local/homeio/').replace(/\/*$/, '/');
const CONFIRMED = 'confirmed';

// ---- the dashboard's `hass`, kept on this frame's element by the card and announced there on each change
const frame = window.frameElement;
let hass = frame?.homeioHass || null, page = null, refreshing = null;
const firstHass = hass ? Promise.resolve() : new Promise(r => frame?.addEventListener('homeio-hass', r, { once: true }));
frame?.addEventListener('homeio-hass', e => {
  hass = e.detail;
  // (the dashboard hands a new `hass` on every change in the home: the page is redrawn at most every 300 ms for them)
  if (page && !refreshing) refreshing = setTimeout(() => { refreshing = null; page.refresh(); }, 300);
});

// ---- the house file, read again now and then: a newer one (copied over it) reloads the page
let plan = null, planAt = 0;
async function loadPlan() {
  if (plan && Date.now() - planAt < 30000) return plan;
  const r = await fetch(base + 'plan.json', { cache: 'no-store' });
  if (!r.ok) throw r.status;
  const p = await r.json();
  if (p?.format !== 1) throw 'not a Home.io house file';
  p.markers ||= {}; p.floors ||= []; p.rooms ||= []; p.focus ||= [0, 0, 0];
  plan = p; planAt = Date.now();
  return plan;
}

const live = () => devicesFrom(hass, Object.keys(plan.markers));

async function home() {
  await loadPlan();
  await firstHass;
  const deg = degrees(isFahrenheit(hass)), devices = [];
  for (const d of live()) {
    const m = plan.markers[d.id];
    devices.push({ ...d, at: m.at, ...(m.floor ? { floor: m.floor } : {}), can: verbs(d) });
  }
  return { name: plan.name, mv: plan.id + ':' + plan.rev, model: !!plan.model, focus: plan.focus,
    floors: [...plan.floors].sort((a, b) => a.elevation - b.elevation), rooms: plan.rooms, devices, pin: true, step: deg.step };
}

// (at most 5 commands in any second, as on the hub)
let acted = [];
async function act(id, verb, n, pin) {
  if (!hass || !plan?.markers[id] || id.startsWith('alarm_control_panel.')) return 404;
  const d = live().find(x => x.id === id);
  if (!d || !verbs(d).includes(verb)) return 404;
  if (needsPIN(d, verb) && pin !== CONFIRMED) return 403;
  const c = command(d, verb, n, hass.states[id], isFahrenheit(hass));
  if (!c) return 404;
  const now = Date.now(); acted = acted.filter(t => now - t < 1000);
  if (acted.length >= 5) return 429;
  acted.push(now);
  try { await hass.callService(c.domain, c.service, c.data, { entity_id: id }); return 200; }
  catch { return 502; }
}

export const source = {
  home, act,
  model: () => base + (plan?.model || 'house.glb') + '?v=' + (plan?.rev ?? 0),
  text: { waiting: `Looking for your house in ${base}…`, stale: 'Not reaching Home Assistant', noPin: '', locksOff: '' },
  // (a card is small: every accessory on the floor on show, not only in a room tapped into)
  showAll: () => true,
  // (instead of a PIN pad: the dashboard's sign-in already says who this is)
  confirm: (verb, name) => ({ verb: verb === 'unlock' ? 'Unlock' : 'Open', why: `${verb === 'unlock' ? 'Unlock' : 'Open'} ${name}?`, code: CONFIRMED }),
  ready(api) {
    page = api;
    if (q.get('names') === '0') { const s = document.createElement('style'); s.textContent = '.dev b { display: none; }'; document.head.append(s); }
    const want = q.get('floor');
    const f = want && api.floors.find(f => f.id === want || f.name.toLowerCase() === want.toLowerCase());
    if (f) api.showFloor(f.id);
  },
};
