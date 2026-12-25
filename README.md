# LAZZYDJ

A free, open-source auto DJ for Windows. Add your own music and let Auto Mix build the set, or play it yourself with the decks, the keyboard or a MIDI controller.

Version 48.2.4

## Features

- Auto Mix with tempo, bar and key matching, stem transitions and effects
- Two or four decks with sync, key lock, hot cues, loops and recording
- Stem separation (vocals, drums, bass, melody) that runs on your computer
- Library with crates, smart crates, BPM and key analysis, filters and backups
- MIDI controller mapping with Learn
- Keyboard shortcuts (press F1 in the app)

## Run it

You need [Node.js](https://nodejs.org).

1. `npm install`
2. Download `scnet.onnx` from [ossia-music/scnet-onnx](https://huggingface.co/ossia-music/scnet-onnx) into the `models` folder (needed for stems, unless it is already there)
3. `npm run electron:dev`

To build a Windows installer: `npm run electron:build`

## Creators

David Acosta, with Perplexity Computer. See [CREDITS.md](CREDITS.md).

## License

[MIT](LICENSE)
