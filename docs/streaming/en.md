# Building the next level while you play

[简体中文](../../README.md) · [Download the film · 1:54](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-film-zh.mp4) · [Vertical cut · 1:00](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-short-zh.mp4) · [Play locally](../../REVIEW-013.md)

In *The Nameless Traveler Refuses the Final Chapter* (《无名旅人拒绝终章》), the player is still on a foggy pier, working out which of two boats is carrying a passenger. They open their journal and leave a wish for the next stop.

> Take me to a neon overpass where the sun never rises. Let me use a secret signal to find the night cab carrying the lamplighter. No fighting.

While the player tests the ropes on the pier, an AI assistant writes the next encounter. At the overpass, a technician is waiting for her father to come home. Something is listening to their private signals.

**Streaming game development** is the idea of overlapping play and authorship. Ask for intent while there is still something to do. Prepare a draft in the background. Wait for the current chapter’s outcome before connecting the next one. Check that the player has not changed their mind in the meantime.

This repository contains the playable, Chinese-language browser RPG and the code that makes this possible. The game runs on your computer. The author uses your own agent account or API allowance. A chat-based author needs an assistant that can keep working after it returns a local URL. Timing and results depend on the author and the task.

## Try the experiment without a model

Use Node.js 22.12 or later. Run these commands from the repository root.

~~~sh
npm ci --include=dev
node --import tsx --test --test-reporter=spec tests/streaming-demo.test.mjs
~~~

The [test](../../tests/streaming-demo.test.mjs) uses the [four recorded drafts and action sequences](take.json) with the game’s parser and state transitions. It supplies a minimal local request and fixed region labels in place of a live session. For the browser sample, run `npm run build` and then `npm run sample`. Follow the [sample route](../../REVIEW-013.md). For live generation, send the [launch instruction](../../README.md#把这句话发给你的-agent) to an agent that can run local commands.

<details>
<summary>What changes when the same player takes the same actions? Puzzle spoilers</summary>

The private signal is short–long–long. The player sends a decoy first, then broadcasts the real code. Change just the billboard’s memory rule in the fourth draft.

| Memory | Left cab | Right cab | Result |
| --- | --- | --- | --- |
| First thing heard | Short–short–long | Short–long–long | You have enough evidence to choose. |
| Last thing heard | Short–long–long | Short–long–long | Both match. Check for body heat before opening the gate. |

Another test changes the power switch two stops before the pier. That choice changes how the player recovers a bag and which witness can later help.

</details>

## Where to look in the code

- [Intent and revisions](../../src/server/upcoming-plans.mjs) and [job orchestration](../../src/server/journeys.mjs) keep a draft tied to the player’s current choice.
- [The author contract](../../src/server/signal-author.mjs) lets the model pick a setting, cast, text and rules. The game rejects text that gives away which side is correct.
- [The simulation](../../src/world/signal.ts), [renderer](../../src/client/signal-art.ts) and [tests](../../tests/signals.test.mjs) decide what can be observed, attempted and recovered.

The neon skyline and signal mechanics ship with v0.13.0. During recording, the author composed this particular encounter using those parts. The film combines edited game footage with explanatory graphics. New controls and art styles still need developer support. See the [recording notes and credits](README.md#录制与署名).

The game is distributed free of charge for non-commercial play. Original code is [MIT licensed](../../LICENSE). [Third-party art and audio](../玩家包素材署名.txt) have separate terms.
