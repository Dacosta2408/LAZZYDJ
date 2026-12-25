# LAZZYDJ

A free, open-source auto DJ for Windows. Add your own music and let Auto Mix build the set, or play it yourself with the decks, the keyboard or a MIDI controller.

**[Download the latest version](https://github.com/Dacosta2408/LAZZYDJ/releases/latest)** · [User guide](docs/USER_GUIDE.md) · [What changed](CHANGELOG.md)

Version 48.5.0

![LAZZYDJ with two decks and stems ready](docs/screenshots/decks.png)

## Features

- Auto Mix with tempo, bar and key matching, stem transitions and effects
- Two or four decks with sync, key lock, hot cues, loops and recording
- Stem separation (vocals, drums, bass, melody) that runs on your computer
- Stems Prepare crate, optional stems on load, and one-press Acapella, Instrumental and vocal Echo Out
- Library with crates, smart crates, BPM and key analysis, filters and backups
- MIDI controller mapping with Learn, including hot cues, loops, effects and stems
- Saved Auto Mix set lists, and BPM and key you can correct by hand
- Keyboard shortcuts (press F1 in the app)
- A quick start guide, and the PC stays awake while music plays

## Install

1. Open the [latest release](https://github.com/Dacosta2408/LAZZYDJ/releases/latest) and download `LazzyDJ-Setup-<version>.exe` (about 215 MB).
2. Run it. The installer is not code-signed, so Windows may show "Windows protected your PC". Choose **More info**, then **Run anyway**.
3. Open LAZZYDJ, press **+ Files** to add your music, then press **AUTOMIX**.

Later versions can be installed from inside the app: **Settings**, **Check for updates**.

## Screenshots

![Auto Mix playing a set](docs/screenshots/automix.png)

![The Stems Prepare crate](docs/screenshots/stems-prepare.png)

The songs in these pictures are made-up demo tracks.

## PC requirements

| | Minimum | Recommended |
| --- | --- | --- |
| Windows | Windows 10 or 11, 64-bit | Windows 11 |
| Processor | 4-core Intel or AMD | 6 cores or more |
| Memory (RAM) | 8 GB | 16 GB |
| Free disk space | 2 GB, plus room for a copy of your music | SSD |
| Screen | 1366 x 768 | 1920 x 1080 |
| Graphics | No graphics card needed | DirectX 12 card for faster stems |

Stems use about 2.3 GB of memory while they work, and took about 2.5 minutes for a 4-minute song on an Intel i7-8700 processor. Saved stems take about 170 MB for a 4-minute song. The minimums are estimates. A MIDI controller is optional, and internet is not needed to mix.

## Your music

LAZZYDJ plays files you already have. No music comes with it. Make sure you have the right to play what you use, especially in public.

## Problems and ideas

Open an [issue](https://github.com/Dacosta2408/LAZZYDJ/issues) and say which version you have and what you were doing.

## Build it yourself

You need [Node.js](https://nodejs.org).

1. `npm install`
2. Download `scnet.onnx` from [ossia-music/scnet-onnx](https://huggingface.co/ossia-music/scnet-onnx) into the `models` folder (needed for stems, unless it is already there)
3. `npm run electron:dev`

To build a Windows installer: `npm run electron:build`. It appears in the `release` folder.

## Publish an update

1. Raise the version number in `package.json`
2. Run `npm run electron:build`
3. Create a GitHub release tagged `v` plus the version, and attach the `.exe`, the `.exe.blockmap` and `latest.yml` from `release`

## Creators

David Acosta, with Audio Waxx Productionz (AI co-pilot). See [CREDITS.md](CREDITS.md).

## License

[MIT](LICENSE)
