# Building the next level while you play

[简体中文](../../README.md) · [Play locally](../../REVIEW-013.md) · [Design and architecture](#what-the-author-can-prepare-before-the-player-decides) · [Recording notes](README.md)

**You can be halfway through one level when work begins on the next.** In *The Nameless Traveler Refuses the Final Chapter* (《无名旅人拒绝终章》), you tell your journal where you want to go and what you want to do there. While you keep playing, your AI assistant uses the game’s existing art and mechanics to write a playable encounter. When it’s ready, ask someone in the game for directions.

| Download the video | What to look for | English subtitles |
| --- | --- | --- |
| [Main film · 3:53](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-story-zh.mp4) | Three stops from an earlier playtest, a puzzle you can solve by ear, and a detour to play music. Pause at **2:32** to make your guess. | [SRT](subtitles/feature.en.srt) · [ASS](subtitles/feature.en.ass) |
| [Vertical cut · 1:15](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-courtyard-zh.mp4) | A-Lan, her father and a change of plans. | [SRT](subtitles/portrait.en.srt) · [ASS](subtitles/portrait.en.ass) |
| [Uncut detour · 1:36](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-detour-uncut.mp4) | From changing the destination to the first five notes. | Game audio |
| [Full recording · 5:58](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-five-stops-uncut.mp4) | All five stops, from the village to the courtyard. | Game audio |

The two edits have Chinese captions. Choose **Download raw file** on a subtitle file, then open it with your video. The ASS track puts English below the Chinese text in compatible players.

## What was written during play?

At the pier we asked for a neon highway, a lamplighter and a secret signal. While we were working out which of two boats had a passenger, the AI wrote an encounter in which a roadside billboard copies the first signal it hears. You can exploit that rule by feeding it a decoy.

In a second take, we used the same four drafts. The game suggested attending a concert. As we searched for the right night cab, we wrote a different wish.

> I want to play the five-string instrument in a courtyard for A-Lan’s dad. He’s been fixing streetlights all night.

![An edited gameplay sequence showing the wish, the cab, the new passage and the five-note reply.](moments.gif)

In the **96-second recording**, the player confirms the change at 0:16. The courtyard draft arrives at 0:31 and the review at 0:44. Those events come from the author channel log. At 1:07 the player asks A-Lan for directions. At 1:12 we are in the courtyard. The instrument already existed. This time the AI wrote a choice between inviting the lamplighter to the front row and opening a window to play softly for him.

The recording uses scripted keyboard and mouse input. The same Codex chat wrote and reviewed each new draft. The first four stops in the full recording replay earlier drafts, with the fifth written during that run. The shorter recording is an excerpt from 2:18 to 3:54. A pause at 3:55 in the full recording comes from the input script reading a music cue after arrival. These timings describe two specific takes. The baking and skating scenes in the main film show later controls added to stories and choices from earlier playtests.

This repository contains the playable, Chinese-language browser RPG and the code that makes this possible. The game runs on your computer. The author uses your own agent account or API allowance. A chat-based author needs an assistant that can keep working after it returns a local URL. Timing and results depend on the author and the task.

## What the author can prepare before the player decides

A traveler wants her bag back. The player has agreed to visit the luggage room but still has to decide whether the last available power goes to the clinic or the train. Committing to either outcome now would make the story brittle. Waiting to start work would put the whole cost of writing on the path to the next room.

The author can already describe the bag and its loose blue thread. The game [builds and checks two variants](../../src/server/field-author.mjs#L174-L194) from that one draft. Once the switch is locked, the recorded outcome selects the task. Power the clinic and you need two matching pieces of evidence to claim the bag. Power the train and you need to operate a switch and push a cart. The routes converge at the pier, where a different person can help.

The implementation keeps three decisions separate.

1. **What was requested?** A choice has a branch, a revision and a specific event. Cancelling and typing the same sentence again creates a new choice.
2. **What actually happened?** The chapter result must refer to a player action on the right map. The game can [update the intent reference](../../src/server/upcoming-plans.mjs#L94-L109) while keeping the other preconditions intact.
3. **Can the player go there?** The game rechecks the candidate before registration and again at activation. The client records a usable route only when it can find a path.

[Watch two runs side by side](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-two-detours-zh.mp4). In these two scripted recordings, the route became usable **5.91 s and 10.30 s before the passage was selected**. The second draft took longer to prepare, yet its route opened sooner because the current chapter ended earlier. The passage may only appear once the route is open. Selection time cannot tell us when a person first wanted to leave. These are case studies with pauses for filming.

The [redacted events](timing.json) and [timing tests](../../tests/streaming-timing.test.mjs) let you reproduce both measurements. An extra departure request 6.5 s earlier in a copy of the first run yields 588.5 ms of waiting. Substituting the wrong map at activation makes the result unknown. The full [design notes](design.md), [implementation guide](implementation.md) and [measurements](measurements.md) are in Chinese.

## Try the experiment without a model

Use Node.js 22.12 or later. Run these commands from the repository root.

~~~sh
npm ci --include=dev
node --import tsx --test --test-reporter=spec tests/streaming-demo.test.mjs tests/streaming-binding.test.mjs tests/streaming-timing.test.mjs
~~~

The [tests](../../tests/streaming-demo.test.mjs) use the [first four drafts and actions](take.json) with the game’s own parser and state transitions. A separate check loads the [courtyard draft, seed and keys](encore.json), verifies the tune and checks both outcomes. The tests supply minimal local requests and fixed region labels in place of a live session. For the browser sample, run `npm run build` and then `npm run sample`. Follow the [sample route](../../REVIEW-013.md). For live generation, send the [launch instruction](../../README.md#把这句话发给你的-agent) to an agent that can run local commands.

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
- [The author contract](../../src/server/signal-author.mjs) lets the model pick a setting, cast, text and rules. The game checks for explicit answers in names and dialogue.
- [The simulation](../../src/world/signal.ts), [renderer](../../src/client/signal-art.ts) and [tests](../../tests/signals.test.mjs) decide what can be observed, attempted and recovered.
- [Reusable encounters](../../src/server/playbooks.mjs) connect a written scene to [playable controls](../../src/contracts/field-trial.ts) and let the author supply the consequences.

The neon skyline and signal mechanics ship with v0.13.0. During recording, the author composed this particular encounter using those parts. The film combines edited gameplay with explanatory graphics, synthetic narration and character voices. New controls and art styles still need developer support. See the [recording notes and credits](README.md#录制与署名).

The game is distributed free of charge for non-commercial play. Original code is [MIT licensed](../../LICENSE). [Third-party art and audio](../玩家包素材署名.txt) have separate terms.
