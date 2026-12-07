# Home.io Card

Your [Home.io](https://skotch116.github.io/homeio-site/) house, live in 3D, on a Home Assistant dashboard. Lights glow in
the rooms that are on, locks and doors show whether they're shut, and a tap switches a light, dims it, moves a shade or
sets a thermostat. It uses your dashboard's own sign-in, so there's no token to make, and it works away from home
wherever your dashboard does.

![The Home.io Card](screenshot.png)

## Install

1. In HACS, open the ⋯ menu, choose **Custom repositories**, add `https://github.com/Skotch116/home-io-ha-card` with
   the type **Dashboard**, and download **Home.io Card**. HACS adds it to your dashboard resources.
2. In the Home.io app (Home.io Pro), open **Settings › Show in a Home Assistant Dashboard…** and tap
   **Save House Files**. That saves a folder named `homeio` with two files: `plan.json` (the floors, rooms, and where
   each accessory stands, by its Home Assistant entity) and `house.glb` (the 3D house).
3. Copy the `homeio` folder into Home Assistant's `config/www/` folder, with the File editor or Samba share add-on, so
   the files are at `config/www/homeio/plan.json` and `config/www/homeio/house.glb`.
4. Edit a dashboard, add a **Manual** card, and paste:

   ```yaml
   type: custom:home-io-card
   ```

Only accessories that come from Home Assistant are on the card. After moving accessories or changing the house in the
app, save the files again and copy them over the old ones; the card picks up the new house within a minute.

## Options

| Option   | Default          | What it does |
|----------|------------------|--------------|
| `house`  | `/local/homeio/` | Where `plan.json` and `house.glb` are. `config/www/<folder>/` is `/local/<folder>/`. |
| `height` | `400`            | The card's height in pixels. |
| `floor`  | the whole house  | The floor shown first, by its name (`2nd Floor`) or id. |
| `names`  | `true`           | `false` hides the names under the accessories. |

```yaml
type: custom:home-io-card
house: /local/homeio/
height: 560
floor: 1st Floor
names: false
```

## Safety

- Unlocking a door or opening a garage door asks for a second tap on the card each time.
- Alarm panels are never shown or used by the card.
- Files in `config/www/` can be read by anyone who can reach your Home Assistant, without signing in. The house files
  hold your floor plan and the names of your accessories, nothing else.

## How it works

The card shows its own 3D page (`page.html`, the same page Home.io's home hub serves) in a frame from your Home
Assistant's own address, and hands it the dashboard's `hass` object on every change. The page reads states from it and
sends commands with `hass.callService`, as the dashboard's built-in cards do.

`test/harness.html` runs the card on a pretend dashboard, for trying changes without Home Assistant.

## License

MIT. three.js (in `dist/lib/`) is MIT too: see `dist/lib/three-LICENSE.txt`.
