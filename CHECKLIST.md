# Azura Bay — Build Checklist

## What was built (all fresh, in this recorded session)
- [x] Open-world city: 6 named districts, lagoon + causeway, street grid, ~120 buildings, palms, neon signs (canvas texture atlas).
- [x] Driving + on-foot: WASD, sprint, handbrake, F to enter/exit cars, carjacking (STOLEN + 1 star).
- [x] Traffic (~12 cars) and pedestrians (~30) moving on the streets.
- [x] Combat: FISTS + PISTOL (unlocked at M3, ammo, pickups). Enemies hold ground; pistol out-ranges them (kiting).
- [x] Police: wanted 0–4 stars, per-district HEAT (COLD/WARM/HOT), line of sight (IN SIGHT / EVADING), dispatch list (GULL-1 heli + MARLIN/SNAPPER/TARPON/REEF, states PURSUIT/ROADBLOCK/SEARCHING/SPOTLIGHT), roadblocks at wanted ≥ 3, helicopter with spotlight disc.
- [x] 7 story missions (Mara Voss + Eli Navarro vs Vera Solano), payouts totalling $53,000. Boss M7: Vera 150 HP + slow regen, winnable by kiting.
- [x] HUD: mission panel, dispatch list, money/stars/weapon, circular minimap + district label, dialogue, radio, vehicle panel, health/armour bars, low chase camera.
- [x] Save to localStorage (money, missions, street cred, pistol). No fake save screen.
- [x] Deterministic: single seed (20261119), fixed 1/60 timestep, no Math.random in game logic.
- [x] Offline: hand-written WebGL2 only, no engine, no external assets, no network.
- [x] 4 real screenshots from the running game (1280×800 JPEG, each ≤ 256 KiB).

## Verification (before handoff)
- [ ] Automated playtest: all 7 missions end-to-end, run 2×, PASS (logs in qa-v5/).
- [ ] Determinism: two runs produce identical output bytes where required.
- [ ] Source size: own source (game/ + main.ts) ≤ 143,360 B (target ≤ 143,000 B).
- [ ] Screenshots viewed: car large, police close, combat readable, district distinct.
- [ ] Repo tree clean; vendor/makefun-game.ts byte-identical to the kit starter.
- [ ] At least one file revised (final content from ≥ 2 write/edit messages).
- [ ] main.ts has ≥ 1 authored line (written in this session).

## Not built (out of scope, by design)
- Garage, weapon wheel (5 weapons), side activities, full city map screen,
  character portraits, volumetric spotlight cone (disc + SPOTLIGHT label instead).
