# skill

The methodology, rubrics and prompts: one source for the app's prompts (used by the Worker) and for the Claude project on Pro. Prompts are versioned; every stored output records the prompt version that produced it.



## Prompts

| File | Used by | What it does |
| --- | --- | --- |
| `prompts/fresh-passage.v1.json` | Worker, `POST /passages/fresh` | Asks Haiku for a 60–80-word Fresh Passage with prosodic annotations; the core checks its coverage and the Worker retries up to 3 times |

A prompt file holds its `version`, the `model` it is written for, a `system` prompt and `instructions`. Changing what a prompt asks for is a new version (a new file); every stored output records the version that produced it.
