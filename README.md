# LAZZYDJ

A free, open-source auto DJ for Windows. Add your own music and let Auto Mix build the set, or play it yourself with the decks, the keyboard or a MIDI controller.

Version 48.3.0

## Features

- Auto Mix with tempo, bar and key matching, stem transitions and effects
- Two or four decks with sync, key lock, hot cues, loops and recording
- Stem separation (vocals, drums, bass, melody) that runs on your computer
- Library with crates, smart crates, BPM and key analysis, filters and backups
- MIDI controller mapping with Learn, including hot cues, loops and effects
- Saved Auto Mix set lists, and BPM and key you can correct by hand
- Keyboard shortcuts (press F1 in the app)

## Run it

You need [Node.js](https://nodejs.org).

1. `npm install`
2. Download `scnet.onnx` from [ossia-music/scnet-onnx](https://huggingface.co/ossia-music/scnet-onnx) into the `models` folder (needed for stems, unless it is already there)
3. `npm run electron:dev`

To build a Windows installer: `npm run electron:build`. It appears in the `release` folder.

## Publish an update

Installed copies update themselves from the GitHub releases page. This works once the repository is public.

1. Raise the version number in `package.json`
2. Run `npm run electron:build`
3. Create a GitHub release tagged `v` plus the version, and attach the `.exe`, the `.exe.blockmap` and `latest.yml` from `release`

## Creators

David Acosta, with Perplexity Computer. See [CREDITS.md](CREDITS.md).

## License

[MIT](LICENSE)
