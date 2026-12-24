# Artificial Empire 1.04

Status: beta, untested by Ian on his laptop. Version 1.04 was checked Dec 24, 2026 against a mock Ollama (labeled mock): the 1.03 server suite passes and new disconnect probes pass, closing the page mid reply or while a model loads now stops the call to Ollama instead of leaving it generating for nobody. Version 1.03 was checked Dec 20, 2026: server probes plus full zero model games in the engine, and the shipped 1.02 page played in headless Chromium against a mock Ollama, 47 of 47 checks, no console errors. Real Ollama speed and the Windows launcher on Windows are not proven yet. Built for a desktop browser window; phone width squeezes the map and panels badly.

A tight empire game where each rival leader can be a different AI model running on your own machine. The engine owns all math and rules. Models only talk and pick from legal options. Zero models is still a full game with built in governors.

## Requirements
Node 18 or newer. No npm install, no cloud, no keys. Ollama optional.

## Run
Windows: double click `START Artificial Empire.bat`. Mac and Linux: `./start.sh`. By hand: `node empire.js`, then http://127.0.0.1:8768
Ollama somewhere else: `OLLAMA_HOST=127.0.0.1:11434 node empire.js` (the full URL form works too).

Full manual: README.txt. History: CHANGELOG.txt.

MIT. See LICENSE.

Part of the free PARKS tools: https://www.thisiskira.online/shop/artificial-empire/
