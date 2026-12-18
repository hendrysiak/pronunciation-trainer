# Azure result fixtures

Raw `SpeechServiceResponse_JsonResult` bodies from Azure Pronunciation Assessment (en-US, IPA, NBest phonemes). No audio is stored.

| File | Source |
| --- | --- |
| `azure-hello.json` | The scripted "hello" example published in Microsoft's pronunciation assessment how-to (IPA, NBest phonemes) |
| `azure-real-deploy.json` | Real, from the test screen on an Android phone (2026-12-18): "I think it takes three minutes to deploy." with "I think" skipped. Shows that omitted words come without a score and that NBest can tie at 100 |
| `azure-think-three.json` | Synthetic, in the same shape: "I think it takes three minutes", with /θ/ heard as /f/ and /t/, an omitted word and prosody on; covers /θ/ substitutions the real recording does not have |
