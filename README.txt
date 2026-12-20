ARTIFICIAL EMPIRE 1.03 by PARKSystems

A tight empire game where each of the three rival leaders can be a
different AI model running on your own machine. They read the world
chat, talk first, and only then do their orders land and their units
move. The engine owns all math and rules. Models only talk and pick
from legal options, so a weird model can be a weird ruler, never a
broken game. Grudges, wars, tribute and relations are real state.

RUN IT
Requirements: Node 18 or newer. No npm install, no cloud, no keys.
Keep the folder together.

Windows: double click "START Artificial Empire.bat". It checks for
Node, says plainly where to get it if it is missing, starts the game
and your browser opens. Keep that window open while you play.
Mac and Linux: ./start.sh
By hand, anywhere: node empire.js

Your browser opens at http://127.0.0.1:8768
Ollama somewhere else? OLLAMA_HOST=127.0.0.1:11434 node empire.js
The full URL form works too: OLLAMA_HOST=http://127.0.0.1:11434

NO MODELS IS A FULL GAME
With zero models, built in governors play everything, silently:
General Vex expands and picks fights, Sister Mira builds and defends,
King Duro hits weakness and spends. There are no canned leader lines anywhere in this game. If a leader
speaks, a model wrote it. Ollama is the voice and the choice, not a
requirement to play.

MODELS, INCLUDING YOUR OWN
If Ollama is running, New Game lists every installed model under each
leader. Assign one model per character, the same model to several, or
none. Custom models work like any other: a model you made with the
PARKS Tuner, or any Ollama model you created or tuned, appears by its
Ollama name, for example parks-tuner-vex:latest. Selections are
remembered, and you can swap a leader's model mid game in Relations.

Chat cadence: Chatty consults leaders every turn. Normal and Quiet
stagger model councils across turns, about every 2 or 4 turns each, so
three model loads never stack on one turn. Model openings spread over
the first three turns too. Leaders are still consulted at once when
you speak to them by name, attack them, or war, peace and city losses
move. Between councils their current stance runs. Built in governors
are instant, so they are never staggered.

The pipeline is segregated by decision. Chat comes first, with a lean
social board: own cities and pieces, wars, place, recent events and
conversation. Words stream in as they are made. Then at most two due
decisions, each its own small prompt with only its rules, facts and
legal options: diplomacy, government, research, strategy, economy.
A government prompt has no chat or coordinates. A research prompt has
science and legal tech costs, not rival cities. Nothing due means no
decision call; the current plan stands. Production, workers, unit
movement, combat, trade pricing and espionage stay engine work under
the chosen strategy. If chat fails the leader says nothing and the
governor runs. If one category fails, the governor picks only that
category. Timeout means silence, not total time: 60 seconds by default
for a cold model to say a first word, then 20 silent seconds counts as
hung. Relations shows chat and every category prompt, pick and timing.
Models stay warm 30 minutes. Small known sets preload in full. A heavy
set preloads the first leader and names every model left cold and why.
Every call shows request sent, first byte, Ollama headers, first token,
total, and Ollama load, prompt and generation metrics when Ollama sends
them. Decisions stream one plain option id, capped at 8 tokens, no JSON
mode. The silence timer only aborts; it never delays a reply.

CPU GUIDANCE, FROM A REAL LAPTOP TEST
On a 32 GB CPU laptop, gemma3:4b answered in character. Cold
llama3.1:8b timed out, and qwen2.5:14b swapping in after it timed
out too. Different big models are the worst case, because Ollama
swaps them in and out of RAM. Setup shows every model's size and
warns about heavy sets, without blocking your choice. Best play:
gemma3:4b for all three leaders. Setup has a one click button for
that when gemma3:4b is installed, and a true first run preselects it.
Otherwise the same small model for all three, or 4B and under each.
An 8B can work warm and alone. A 14B on CPU is a governor with
extra steps.

THE GAME
Four empires, one connected continent, seeded maps, three sizes,
50, 70 or 90 turns. 25 techs in 3 eras with a full tree screen,
workers, rivers, strategic and luxury resources, culture borders,
happiness and disorder, corruption, sliders, 4 governments,
8 wonders, a bargaining table with 6 turn deals, espionage,
bombardment, promotions, ships, and six ways to win: conquest,
domination, culture, the Relay Array, a council vote, or score.
Lose your last city and you are done. The Hollow adds camps away
from every start, raiders that hunt civilians and pillage cities,
and Old Relay ruins paying gold, maps, an early tech or a unit.
Setup can turn it off. Cities road linked to the capital gain
commerce and lose less to corruption; Deep Forges adds rail at a
quarter move, never free. Three early wonders go quiet at a named
tech, culture staying. Cities can rush with citizens instead of
gold, at an unhappy face each for 10 turns. Battles, culture and
wonders earn Legends to spend once on work, insight, songs or
patronage. Setup can switch the Array, culture, domination and
council endings off (conquest and score always stand), and take a
small validated scenario JSON: seed, size, length, difficulty,
wilds, victories, starting gold and techs, bonus units. Data only,
unknown fields refused. Explored rival and raider moves play back
each turn, nearest action first, skippable. Original generated
music shifts with the era and drops to a minor pulse at war, with
its own volume and mute. Advisor notes follow the guide, once each,
when a system first matters.
A scripted first game guide walks move, city, tree, chat, founding,
workers, sliders, trade and endings off real state. Autosave every
turn plus three rotating turn start autosaves, three manual slots,
save export and import, undo up to 10 actions. Saves live in your
browser storage unless you export them.

THE SCREENS
The strip over the map opens everything while world chat stays live.
T tech tree, era by era, click a distant tech to queue the path.
A advisors: domestic, science, military, foreign, trade, culture,
victory, demographics, each with the control that fixes what it
shows. Y or double click your city for worked tiles, specialists,
the red corruption numbers, production queue and rush buying.
B bargaining table and espionage. G history graphs. I the Archive,
generated from the engine data. V victory tracker. Turn popups
stop you for techs, deals, disorder, war and wonders with the
choice attached. Settings can turn them down to a feed.

CONTROLS
Click to select, highlighted tiles to move, Attack or Bombard in
the panel after reading the preview. Drag pans, wheel zooms,
minimap jumps. Enter or Space ends the turn, N next idle unit,
F fortify, S skip, C centre capital, U undo, M music, H help, Esc closes a screen,
then deselects, and during a rival turn skips waiting. Arrow keys
move a map cursor, Shift and arrows pan, plus and minus zoom, 0 fits
the map. Settings holds large text, reduced motion, both volumes,
playback, popups and the rest, and every setting does what it says. Keys pause while you type. Type in the world chat
any time, even while rivals think. Say a name or use the selector
to address a leader.

HONEST LIMITS
This is a small, finished strategy game, not Civilization. It is
built for a desktop browser window; a phone width window squeezes
the map and panels badly. One
continent, so ships explore and shell coasts instead of carrying
armies. No multiplayer and no air war, by scope. Scenarios are
starting conditions, not a full mod system. Art and music are
generated in code, coherent and readable, not painted assets or a
recorded score. Playback shows explored moves and combat, capped
per leader so late turns stay fast. The guide is a first game
sequence, not a scripted campaign. Model
quality is your model's quality: tiny models sometimes reply with
nothing usable and the governor takes that turn. Balance was tuned
with simulated games, not thousands of human players.

TROUBLESHOOTING
Port already in use: the game is probably already running in another
window. Open http://127.0.0.1:8768, or close the old window first.
Another port: on Mac and Linux CIV_PORT=8769 node empire.js, on
Windows run  set CIV_PORT=8769  then  node empire.js  in a terminal.
No models found: Ollama is not running, or not at 127.0.0.1:11434.
Open the Ollama app, or run  ollama serve  in a terminal, then press
Refresh model list in New Game. Ollama running with no models: run
ollama pull gemma3:4b, then Refresh model list. The full game plays
without it either way.
First turn timing: game start preloads a small model set in the
background and shows elapsed seconds under the map, then how long the
load took. Play while it loads. Each council shows elapsed seconds,
and after the turn the chat and decision seconds stay under the map.
Relations holds the full prompts.
A leader is slow: that is model size and swapping, see the CPU
guidance above. Skip waiting or Esc hands that turn to the governor,
two timeouts bench the model, Relations retries or swaps it, and
Quiet cadence cuts councils to about every four turns.
A model talks nonsense: the engine rejects illegal orders and the
governor picks that category. Smaller models do this more. Try another.
Saves: they live in your browser storage for 127.0.0.1:8768, so a
different browser or port is a different shelf. Export JSON from
Save to move or back up a game. If the main autosave is damaged the
home screen offers a turn start autosave. Storage full says so and
asks you to export and delete an old slot.
Sound: browsers need one click first. M toggles music, Settings has
both volumes. No sound device is a fine failure mode, the game runs.
Blank or stale page: hard refresh, and check the launcher window is
still open. Keep the folder together, the server serves its siblings.

CREDITS AND ORIGINALITY
PARKSYSTEMS. Design, engine, art and music generated or drawn in
code in this folder: no image files, no samples, no fonts to install.
Every empire, leader, tech, wonder, line and number is original. No
art, text, names or assets from any other game. It is a small local
model empire game in a genre with big ancestors, and it says so.
CHANGELOG.txt carries the version history.

Free and open source under MIT. Part of the free PARKS tools at
https://www.thisiskira.online/shop/artificial-empire/
