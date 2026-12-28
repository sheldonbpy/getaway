# Getaway

**You robbed the bank. The whole city is behind you. Every car on the road is yours to steal.**

### [Play it now](https://sheldonbpy.github.io/getaway/)

Free, in your browser, on phone or computer. Nothing to install.

![Stealing a pickup in the middle of a chase](docs/steal.gif)

## How it works

1. **Run.** The police are on you from the first second, and it only gets worse.
2. **Steal.** Get close to any car and jump into it at full speed. The one you left rolls on and takes police with it.
3. **Hunt.** Rare cars turn up in traffic and run from you. Catch one.
4. **Choose.** Reach a safehouse and the car is yours. Leave with your money, or push on for better pay and rarer cars. Get caught and you keep only 40%.

| | |
|---|---|
| ![Title screen](docs/title.jpg) | ![Safehouse ahead](docs/safehouse.jpg) |
| ![Garage](docs/garage.jpg) | ![Snow](docs/snow.jpg) |

## Controls

| | Computer | Phone |
|---|---|---|
| Steer | Left / Right or A / D | Hold the left or right side |
| Drift | Space while turning, let go for a speed kick | Hold one side, then add the other |
| Steal a car | F or E | Take button |
| Boost | Shift, W or Up | Boost button |
| Brake | S or Down | |
| Pause, restart, sound | Esc, R, M | On-screen buttons |

A gamepad works too. On a phone, use "Add to Home Screen" to play full screen.

## What's in it

- 21 cars to collect, from a tiny electric runabout to one that nobody has a record of. The police cars can only be stolen.
- An endless city that is different every run, in rain, storm, sunset or snow.
- Police that chase, spin you, cut you off, set up roadblocks and spike strips, and bring a helicopter.
- Cash trucks, drift kicks, jump ramps, upgrades, paint, jobs and a daily challenge.
- Challenge codes: send one to a friend and they race the same streets to beat your score.

Progress and scores are saved in your own browser.

## Run it yourself

Download the code and open `index.html` in Chrome or Edge. There is no build step. You need internet, because Three.js and the font load from the web.

## Where things are

| File | What it does |
|---|---|
| `src/game.js` | Driving, stealing, police, safehouses, scoring, camera. **Start with `TUNE` at the top** to change speed and difficulty. |
| `src/meta.js` | The car list, garage, prices, jobs, daily challenge, scores and menus |
| `src/cars.js` | Every car model, shaped in code |
| `src/city.js` | Streets, buildings, signs, ramps, wet-road reflections, sky |
| `src/fx.js` | Rain, snow, smoke, sparks, trails and the final look |
| `src/audio.js` | Engine, sirens and music, all generated live |
| `src/shared.js` | Constants and lighting used everywhere |

Every car, building and sound is made by the code. There are no 3D model or audio files.

Made by [Kudus](https://github.com/sheldonbpy). Built on [Three.js](https://threejs.org) (MIT licence).
