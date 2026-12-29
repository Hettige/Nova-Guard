# Nova Guard

A space shooter that runs in the browser. Twenty-four invaders, three ships: hold the line for as long as you can.

**▶ Play online:** https://hettige.github.io/Nova-Guard/

**Stack:** HTML · CSS · JavaScript (Canvas and Web Audio). No libraries, no installation.

**Built by Mithun Hettige** for the JavaScript module during studies at NIBM, to practise game loops, keyboard input and
collision detection. This version is a rebuild.

![Nova Guard in play](docs/play.jpg)

## Features

- Endless levels: each one faster, with more enemy fire
- Live statistics: score, best, level, lives, invaders left, destroyed, accuracy, streak and time
- Pause, resume, restart and exit at any point
- Records screen with career figures and your five best games, kept in your browser
- Explosions, screen shake, a moving star field and sound effects made by the code
- Fills the screen up to 1920 px wide, with its own layout for phones held upright or sideways

## How to play

| Action | Keyboard | Phone or tablet |
| --- | --- | --- |
| Move | Arrow keys | Drag |
| Fire | Spacebar | Automatic |
| Pause | `P` or `Esc` | **Pause** button |
| Leave the game | **Exit** button | **Exit** button |

- Each invader takes two hits. A kill is worth 10 × the level.
- You have three ships.
- Clear all twenty-four invaders to reach the next level.

## Screenshots

| Home and records | In play |
| --- | --- |
| ![Home](docs/home.jpg) | ![Play](docs/play.jpg) |

<img src="docs/mobile.jpg" alt="Phone view" width="300">

## Run it on your computer

1. Download this project (green **Code** button → **Download ZIP**) and extract it.
2. Open `index.html` in Chrome or any modern browser.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page, statistics bar and screens |
| `style.css` | Layout for desktop and phones |
| `game.js` | Game loop, ships, collisions, records and sound |
