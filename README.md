![XPenguin](docs/banner.png)

# XPenguin

**XPenguin** is a Scratch editor mod based on the
[TurboWarp](https://turbowarp.org/) GUI and VM, with the XPenguin logo
(black X), a yellow accent, and the normal Scratch cat as the default sprite.
Scratch is a project of the Scratch Foundation; XPenguin is not affiliated
with Scratch, TurboWarp, or PenguinMod.

Live editor: <https://zylet-1.github.io/xpeugin/>

## Features

- **TurboWarp compiler**: projects are compiled to JavaScript by the
  TurboWarp VM. The compiler setting is in **Advanced settings**
  ("Disable Compiler"), with Turbo Mode and 60 FPS in the Edit menu.
- **Yellow accent** (#FFC700, black menu text) by default; other accents
  remain selectable in Settings.
- **Addons and custom extensions** from TurboWarp, plus a built-in
  **Scratch** link in the editor.
- **Project files**: open and save `.sb3` projects from the File menu.

## Apps

Desktop and Android builds are published in GitHub Releases. Windows
comes in two flavors: a classic setup wizard installer
(`XPenguin-Setup-x64.exe`): language, install folder, Install, Finish,
and a portable single-file build (`XPenguin-Portable-x64.exe`) that runs
right away with no installation. Linux AppImage/.deb/Flatpak,
macOS Intel/Apple Silicon zips and a fullscreen Android APK are built by
GitHub Actions from this source. Builds are unsigned (Android debug-signed).

## Development

```sh
npm ci
npm run build
```

The editor bundle is written to `build/`. The Electron app in `desktop/`
bundles that build offline; `android/` packages it as an APK.
