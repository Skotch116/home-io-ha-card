// Home.io Card: your Home.io house, live in 3D, on a Home Assistant dashboard.
//
//   type: custom:home-io-card
//   house: /local/homeio/     where plan.json and house.glb are (config/www/homeio/ is /local/homeio/)
//   height: 400               in pixels
//   floor: 1st Floor          the floor shown first, by name or id (the whole house otherwise)
//   names: false              no names under the accessories
//
// The card shows its own 3D page (page.html, beside this file wherever HACS puts it) in a frame from the same address,
// and hands that frame the dashboard's `hass` on every change: the page reads the states from it and sends commands
// through it, with the dashboard's own sign-in, so no token is asked for and it works away from home too.

const BASE = new URL('.', import.meta.url).href;

class HomeIoCard extends HTMLElement {
  setConfig(config) {
    if (!config || typeof config !== 'object') throw new Error('Home.io Card needs a configuration');
    const height = Number(config.height ?? 400);
    if (!(height >= 150 && height <= 2000)) throw new Error('height is in pixels, from 150 to 2000');
    this.config = { house: '/local/homeio/', ...config, height };
    this.render();
  }

  set hass(hass) {
    this._hass = hass;
    this.pass();
  }

  getCardSize() { return Math.ceil(this.config.height / 50); }

  getGridOptions() {
    const rows = Math.max(4, Math.ceil(this.config.height / 56));
    return { columns: 12, rows, min_columns: 6, min_rows: 4 };
  }

  static getStubConfig() { return { house: '/local/homeio/' }; }

  render() {
    const c = this.config;
    const q = new URLSearchParams({ house: c.house });
    if (c.floor != null) q.set('floor', String(c.floor));
    if (c.names === false) q.set('names', '0');
    const src = BASE + 'page.html?card&' + q;
    if (this.frame?.dataset.src === src) { this.frame.style.height = c.height + 'px'; return; }
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `<style>
      ha-card { overflow: hidden; height: 100%; }
      iframe { display: block; width: 100%; height: 100%; border: 0; background: #0e1320; }
    </style><ha-card><iframe title="Home.io" allow="fullscreen"></iframe></ha-card>`;
    const frame = this.shadowRoot.querySelector('iframe');
    frame.style.height = c.height + 'px';
    // (the page reads `homeioHass` off this element, and listens on it: both outlast the page's own loading)
    frame.dataset.src = src;
    frame.src = src;
    this.frame = frame;
    this.pass();
  }

  pass() {
    const frame = this.frame, hass = this._hass;
    if (!frame || !hass) return;
    frame.homeioHass = hass;
    frame.dispatchEvent(new CustomEvent('homeio-hass', { detail: hass }));
  }
}

if (!customElements.get('home-io-card')) customElements.define('home-io-card', HomeIoCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: 'home-io-card', name: 'Home.io House', description: 'Your Home.io house, live in 3D, with its lights, locks and sensors.' });
