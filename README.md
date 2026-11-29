# AZURA BAY

An open-world crime game for the make.fun competition
[gta6-01 ("Make GTA 6")](https://make.fun/bounty/gta6-01) — 19,249 entries.
A tidewater coastal city: a lagoon, a long causeway, a neon boulevard, a
harbour and hills. Mara Voss and her driver Eli Navarro are taking the city
back from Vera Solano, a crime boss who controls the harbour and the streets.

The entry passed all competition checks and scored **655,632**.

## Play

Run a static server from the repository root, then open the game:

```
node serve.ts
# open http://localhost:8080/
```

No build step, no network. Desktop Chrome. Keyboard + mouse.

| Key | Action |
|---|---|
| WASD / arrows | Move on foot, drive a car |
| Shift | Sprint |
| Space | Handbrake |
| F | Enter / exit a car (steal a parked car) |
| Mouse | Aim (on foot); click to shoot / punch |
| R | Switch radio station |
| Enter / click | Start |

## The game

- **City:** six districts (Neon Row, Pelican Keys, Reedwater, Rust Harbour,
  Amberfield, Hawk Ridge), a lagoon and a causeway, traffic and pedestrians.
- **Police:** wanted stars 0–4, per-district HEAT (the police remember crime
  per district), a dispatch list with named units (GULL-1 helicopter,
  MARLIN, SNAPPER, TARPON, REEF), roadblocks and a spotlight helicopter.
- **Missions:** seven story missions, $53,000 in total. The finale is a boss
  fight against Vera Solano (150 HP, slow regeneration) — win by kiting, the
  pistol out-ranges her crew.
- **HUD:** mission panel, police dispatch, money / stars / weapon, circular
  minimap with a district label, dialogue, radio, vehicle panel, health and
  armour bars.
- **Save:** progress is saved to localStorage.

## Files

- `game/index.html` — the page (HUD + canvas).
- `game/src/` — the game: `rng.js` (seeded random), `city.js` (layout),
  `render.js` (WebGL2), `vehicles.js` (cars, traffic, helicopter),
  `player.js` (movement, driving, combat), `missions.js` (the 7-mission arc),
  `police.js` (HEAT, wanted, dispatch), `hud.js` (panels, minimap),
  `game.js` (the Game: loop, camera, save, staged shots), `main.js` (boot).
- `main.ts` — the entrypoint: copies `game/` + `screenshots/` to the output
  directory and writes `dossier.json` (deterministic, runs twice identically).
- `serve.ts` — the local static server. `shots.json` — the staged-shot config.

## Screenshots

Real renders of the running game:

![Hero — Neon Row at dusk](screenshots/1-hero.jpg)
![Police pursuit on the causeway](screenshots/2-pursuit.jpg)
![Boss fight against Vera Solano](screenshots/3-boss.jpg)
![The tidewater city](screenshots/4-world.jpg)

## License

MIT. See LICENSE.

## Author

Tommy Wijaya (Tomm) — [github.com/tommy-project](https://github.com/tommy-project) · [make.fun/u/tommy-project](https://make.fun/u/tommy-project)
