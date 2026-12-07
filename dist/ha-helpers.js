// Home.io's rules for Home Assistant entities, for the dashboard card: which entities are accessories and of what kind,
// what the 3D page may do to each, and the service call for each command. Ported from homeio-web/ha.js (itself a port of
// HomeAssistant.swift), without its WebSocket: the card is handed the dashboard's own `hass` object, which holds the
// states and the registries, and sends commands itself.

/** A relay that works a garage door or gate (HomeAssistant.isGarageRelay). */
export function isGarageRelay(entity, name) {
  const words = new Set((entity + ' ' + name).toLowerCase().split(/[^\p{L}]+/u).filter(Boolean));
  const has = list => list.some(w => words.has(w));
  const opens = (words.has('garage') && has(['door', 'doors', 'opener'])) || words.has('gate');
  const other = has(['light', 'lights', 'lamp', 'lamps', 'fan', 'outlet', 'plug', 'heater', 'freezer', 'fridge', 'charger', 'camera', 'sensor', 'speaker', 'tv', 'led', 'leds']);
  return opens && !other;
}

const AIR = ['aqi', 'pm25', 'carbon_dioxide'];
const HAZARD = { moisture: 'leak', smoke: 'smoke', carbon_monoxide: 'co', gas: 'gas' };

/** What Home.io shows an entity as, or null (HomeAssistant.kind). An alarm panel is never one. */
export function kindOf(entity, cls, name = '') {
  const domain = entity.split('.')[0];
  switch (domain) {
    case 'light': return 'light';
    case 'switch': return isGarageRelay(entity, name) ? 'garage' : cls === 'outlet' ? 'outlet' : 'toggle';
    case 'input_boolean': return isGarageRelay(entity, name) ? 'garage' : 'toggle';
    case 'fan': return 'fan';
    case 'climate': return 'thermostat';
    case 'number': return entity.includes('temperature') && !entity.includes('calibration') && !entity.includes('offset') ? 'thermostat' : null;
    case 'lock': return 'lock';
    case 'cover': return ['garage', 'gate', 'door'].includes(cls) || (!cls && isGarageRelay(entity, name)) ? 'garage' : 'blinds';
    case 'media_player': return 'speaker';
    case 'vacuum': return 'toggle';
    case 'camera': return 'camera';
    case 'binary_sensor':
      if (['motion', 'occupancy', 'presence'].includes(cls)) return 'motion';
      if (['door', 'window', 'opening', 'garage_door'].includes(cls)) return 'contact';
      return HAZARD[cls] ? 'sensor' : null;
    case 'sensor':
      if (cls === 'enum' && entity.endsWith('_door')) return 'contact';
      return cls === 'temperature' || cls === 'humidity' || AIR.includes(cls) ? 'sensor' : null;
    default: return null;
  }
}

/** Temperatures in the home's own unit (Home Assistant's setting), from Celsius. */
export function degrees(fahrenheit) {
  const shown = c => fahrenheit ? c * 9 / 5 + 32 : c;
  const text = c => Math.round(shown(c)) + '°';
  return {
    fahrenheit, shown, text,
    target: c => { if (fahrenheit) return text(c); const h = Math.round(c * 2) / 2; return (Number.isInteger(h) ? h : h.toFixed(1)) + '°'; },
    step: fahrenheit ? 5 / 9 : 0.5,
  };
}

/** What the 3D page may do to an accessory now (PlanWeb.verbs). */
export function verbs(d, { taps = true, locks = true } = {}) {
  if (!d.ok) return [];
  switch (d.kind) {
    case 'light': return taps ? ['toggle', 'bright'] : [];
    case 'outlet': case 'toggle': case 'fan': return taps ? ['toggle'] : [];
    case 'blinds': return taps ? ['open', 'close'] : [];
    case 'thermostat': return taps && d.targetC != null ? ['temp'] : [];
    case 'lock': return !locks ? [] : d.locked === true ? ['unlock'] : ['lock'];
    case 'garage': return !locks ? [] : d.open === true ? ['close'] : ['open'];
    default: return [];
  }
}

/** The commands that are asked again before they're sent, every time: an unlock, a garage door opening. */
export const needsPIN = (d, verb) => (d.kind === 'lock' && verb === 'unlock') || (d.kind === 'garage' && verb === 'open');

const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
export const isFahrenheit = hass => hass?.config?.unit_system?.temperature === '°F';

/** An entity's room (its own area, else its device's), by name, from the dashboard's registries. */
function roomOf(hass, entity) {
  const info = hass.entities?.[entity];
  const area = info?.area_id || (info?.device_id && hass.devices?.[info.device_id]?.area_id);
  return (area && hass.areas?.[area]?.name) || '';
}

/**
 * The accessories among `ids` (or every entity), as the 3D page's `home` answer has them (without `at` and `can`):
 * HomeAssistant.devices() in ha.js, read from `hass.states` and `hass.entities`.
 */
export function devicesFrom(hass, ids = Object.keys(hass.states || {})) {
  const fahrenheit = isFahrenheit(hass);
  const c = v => v == null ? null : fahrenheit ? (v - 32) * 5 / 9 : v;
  const deg = degrees(fahrenheit);
  const out = [];
  for (const e of ids) {
    const s = hass.states?.[e]; if (!s) continue;
    const info = hass.entities?.[e];
    if (info?.hidden || info?.entity_category === 'config' || info?.entity_category === 'diagnostic') continue;
    const a = s.attributes || {}, st = s.state, cls = a.device_class, name = a.friendly_name || e;
    const kind = kindOf(e, cls, name); if (!kind) continue;
    const domain = e.split('.')[0];
    const d = { id: e, entity: e, name, room: roomOf(hass, e), kind, ok: st !== 'unavailable' };
    switch (domain) {
      case 'light':
        d.on = st === 'on'; d.bright = a.brightness != null ? Math.round(a.brightness / 255 * 100) : d.on ? 100 : 0; break;
      case 'fan': case 'switch': case 'input_boolean':
        if (kind === 'garage') d.open = null; else d.on = st === 'on'; break;
      case 'vacuum': d.on = st === 'cleaning' || st === 'returning'; break;
      case 'lock': d.locked = st === 'locked' ? true : st === 'unlocked' || st === 'open' ? false : null; break;
      case 'cover':
        d.open = st === 'open' || st === 'opening' ? true : st === 'closed' ? false : null;
        if (kind === 'blinds' && ((a.supported_features || 0) & 4) && a.current_position != null) d.pos = Math.round(a.current_position);
        break;
      case 'number': {
        const t = c(num(st)); if (t != null) { d.targetC = Math.round(t * 10) / 10; d.target = deg.target(t); }
        d.minC = c(num(a.min)); d.maxC = c(num(a.max)); break;
      }
      case 'climate': {
        const cur = c(num(a.current_temperature)); if (cur != null) d.temp = deg.text(cur);
        const range = a.target_temp_low != null && a.target_temp_high != null ? (a.target_temp_low + a.target_temp_high) / 2 : null;
        const t = c(num(a.temperature) ?? range); if (t != null) { d.targetC = Math.round(t * 10) / 10; d.target = deg.target(t); }
        if (a.current_humidity != null) d.humidity = Math.round(a.current_humidity);
        d.minC = c(num(a.min_temp)); d.maxC = c(num(a.max_temp)); d.on = st !== 'off';
        break;
      }
      case 'media_player':
        d.on = ((a.supported_features || 0) & 384) === 384 ? !['off', 'standby', 'unavailable', 'unknown'].includes(st) : st === 'playing' || st === 'on';
        if (st === 'playing') d.playing = true;
        break;
      case 'binary_sensor': {
        const on = st === 'on';
        if (HAZARD[cls]) { if (on) d.alarm = true; }
        else if (kind === 'motion') d.motion = on;
        else d.open = on;
        break;
      }
      case 'sensor':
        if (kind === 'contact') d.open = st === 'open';
        else if (cls === 'temperature') { const t = num(st); if (t != null) d.temp = deg.text(a.unit_of_measurement === '°F' ? (t - 32) * 5 / 9 : t); }
        else if (cls === 'humidity') { const h = num(st); if (h != null) d.humidity = Math.round(h); }
        break;
    }
    out.push(d);
  }
  return out;
}

/**
 * The service call for one command from the 3D page (HomeAssistant.act in ha.js): `{ domain, service, data }`, or null
 * when it isn't one to send now. `d` is the accessory as `devicesFrom` gives it, `state` its entity's state.
 */
export function command(d, verb, n, state, fahrenheit) {
  const entity = d.id, domain = entity.split('.')[0], a = state?.attributes || {};
  const toHA = c => fahrenheit ? c * 9 / 5 + 32 : c;
  const call = (dom, service, data = {}) => ({ domain: dom, service, data });
  switch (verb) {
    case 'toggle':
      if (domain === 'vacuum') return call('vacuum', d.on ? 'return_to_base' : 'start');
      return call(domain, d.on ? 'turn_off' : 'turn_on');
    case 'bright':
      if (!(n >= 1 && n <= 100)) return null;
      return call('light', 'turn_on', { brightness_pct: n });
    case 'temp': {
      // (tenths of a degree C, kept inside the accessory's own range)
      if (!(n >= 50 && n <= 350)) return null;
      const cC = Math.min(d.maxC ?? 35, Math.max(d.minC ?? 5, n / 10)), v = toHA(cC);
      if (domain === 'number') return call('number', 'set_value', { value: Math.round(v) });
      if (a.temperature == null && a.target_temp_low != null && a.target_temp_high != null) {
        const step = a.target_temp_step || (fahrenheit ? 1 : 0.5), even = t => Math.round(t / step) * step, half = (a.target_temp_high - a.target_temp_low) / 2;
        return call('climate', 'set_temperature', { target_temp_low: even(v - half), target_temp_high: even(v + half) });
      }
      return call('climate', 'set_temperature', { temperature: fahrenheit ? Math.round(v) : Math.round(v * 2) / 2 });
    }
    case 'lock': case 'unlock': return call('lock', verb);
    case 'open': case 'close': {
      const open = verb === 'open';
      if (d.kind === 'blinds' && d.pos != null) return call('cover', 'set_cover_position', { position: open ? 100 : 0 });
      if (domain === 'switch') {
        // (a relay is pressed like the opener's button: only to close a door known to be open, and to open one not
        // known to be open)
        if (open ? d.open === true : d.open !== true) return null;
        return call('switch', 'turn_on');
      }
      if (domain === 'input_boolean') return call('input_boolean', open ? 'turn_on' : 'turn_off');
      return call('cover', open ? 'open_cover' : 'close_cover');
    }
    default: return null;
  }
}
