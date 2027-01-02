# Device QA checklist

Run this checklist on one Android device and one iOS/iPadOS device before a release that changes audio capture, playback, model storage, or shared UI. Record the device model, OS version, Obsidian version, plugin version, and any failures in the release PR.

## Startup and privacy

- [ ] Open Obsidian with network monitoring enabled and confirm startup makes no model-download requests.
- [ ] Open Liber Voice and verify the initial view renders without a console error.
- [ ] Confirm microphone permission is requested only after tapping Dictate.

## Recording lifecycle

- [ ] Start dictation and confirm the level indicator responds to speech.
- [ ] Pause, speak, and confirm paused audio is not added to the transcript.
- [ ] Continue and confirm the same recording resumes without a second microphone prompt or session reset.
- [ ] Stop and confirm the final transcript is inserted once and the microphone indicator is released.
- [ ] Navigate away or unload the plugin during/after capture and confirm the microphone and screen wake lock are released.

## Models and transcription

- [ ] Download a model only after an explicit user action; confirm progress and cancellation behave correctly.
- [ ] With a model installed, transcribe a supported local audio file and verify the transcript appears.
- [ ] Try an unsupported or unavailable file and confirm the UI provides a recoverable error.
- [ ] Reopen Obsidian and verify installed model state is retained.

## Performance notes

- [ ] Record cold-start model-load time and whether streaming remains responsive during a 2-minute dictation.
- [ ] Note device temperature, memory pressure, audio dropouts, and UI stalls on lower-end hardware.
