# LAZZYDJ

A free, open-source auto DJ for Windows. Add your own music and let Auto Mix build the set, or play it yourself with the decks, the keyboard or a MIDI controller.

Version 48.5.0

![LAZZYDJ with two decks and the library](docs/screenshots/decks.png)

![Auto Mix playing a set](docs/screenshots/automix.png)

## Features

- Auto Mix with tempo, bar and key matching, stem transitions and effects
- Two or four decks with sync, key lock, hot cues, loops and recording
- Stem separation (vocals, drums, bass, melody) that runs on your computer
- Stems Prepare crate, optional stems on load, and one-press Acapella, Instrumental and vocal Echo Out
- Library with crates, smart crates, BPM and key analysis, filters and backups
- MIDI controller mapping with Learn, including hot cues, loops and effects
- Saved Auto Mix set lists, and BPM and key you can correct by hand
- Keyboard shortcuts (press F1 in the app)
- A quick start guide, and the PC stays awake while music plays

## PC requirements

| | Minimum | Recommended |
| --- | --- | --- |
| Windows | Windows 10 or 11, 64-bit | Windows 11 |
| Processor | 4-core Intel or AMD | 6 cores or more |
| Memory (RAM) | 8 GB | 16 GB |
| Free disk space | 2 GB, plus room for a copy of your music | SSD |
| Screen | 1366 x 768 | 1920 x 1080 |
| Graphics | No graphics card needed | DirectX 12 card for faster stems |

Stems use about 2.3 GB of memory while they work, and took about 2.5 minutes for a 4-minute song on an Intel i7-8700 processor. The minimums are estimates. A MIDI controller is optional, and internet is not needed to mix.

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

David Acosta, with Audio Waxx Productionz (AI co-pilot). See [CREDITS.md](CREDITS.md).

## License

[MIT](LICENSE)
