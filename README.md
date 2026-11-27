# makefun-flight-game

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/JackEasons/makefun-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/JackEasons/makefun-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

Ridge Runner — a chase-view flight game. Take off from a runway, thread rings over a river valley (mountains, river, road, town, patchwork fields), and land on the strip. Three sorties (Valley Run, Canyon Thread at golden hour, Night Approach by moonlight), throttle / pitch / roll / yaw controls, a live HUD (altitude, speed, heading, vertical speed, throttle, fuel, attitude, ring progress), lit instruments, synthesised engine sound (WebAudio), scoring for rings hit plus a smooth-landing bonus, fuel and damage, crash detection, title / pause / game-over / win screens, and restart. Keyboard (arrows / WASD, Shift / Ctrl throttle, Space afterburner) and mouse steering, all working. Canvas rendering, no external assets — everything is self-contained. The valley is drawn as a true perspective terrain mesh (the fields, river and road converge toward the horizon and the valley sides climb), Canyon Thread flies between strata-banded rock walls, and `?auto=1` flies a sortie hands-off for headless testing.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8903/ in a desktop browser.

---

<sub>Entered on [make.fun](https://make.fun/?ref=gbg9q3ye&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>
