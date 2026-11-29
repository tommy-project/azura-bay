# Azura Bay — Assumptions

- The game is a fresh build written from the prose design spec in this recorded
  session. No code was read, copied, or re-typed from any earlier Azura Bay
  build; every line was composed here. The kit starter (`vendor/makefun-game.ts`)
  is untouched and excluded from the authored-line count.
- Determinism: one seed (20261119) drives all randomness (city, traffic,
  pedestrians, enemy behaviour). The update loop runs at a fixed 1/60 s step.
  The same inputs therefore play identically.
- Line of sight for the police is distance-based (sight radius, larger in a
  HOT district and for a car, smaller on foot). There is no per-building
  occlusion test; breaking line of sight is modelled by distance + time out
  of the sight radius.
- Wanted decays one star per 5 seconds out of sight, after an initial 5 s
  grace. This is a design choice, stated here, not a claim about real police.
- The radio is a label (station + song title); there is no audio stream.
  Switching stations with R changes the label only.
- The minimap is a schematic (roads, water, player, objective, police, enemies),
  not a satellite view.
- The save is a single localStorage slot holding money, missions completed,
  street cred, pistol ownership and radio station. There is no multi-slot
  save screen.
- Screenshots are staged renders of the running game (frozen frames from the
  `?shot=` mode). They are real renders of this code, not mockups.
- Source size counts the game's own files (game/ + main.ts). The kit starter
  is excluded. The cap is 143,360 bytes; the build targets ≤ 143,000 bytes.
