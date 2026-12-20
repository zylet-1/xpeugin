# xpeugin Flatpak

Two ways to get a Flatpak of xpeugin:

## Option 1: install the ready-made bundle

If `xpeugin-1.1.0-x86_64.flatpak` is available (e.g. from the GitHub
release), install it with:

```sh
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
flatpak install --user ./xpeugin-1.1.0-x86_64.flatpak
flatpak run io.github.zylet1.xpeugin
```

The bundle needs the `org.freedesktop.Platform//24.08` runtime, which
Flatpak downloads from Flathub automatically during installation.

## Option 2: build it yourself

Requirements: `flatpak` and `flatpak-builder` (on Debian/Ubuntu:
`sudo apt install flatpak flatpak-builder`), plus Node.js for
electron-builder.

```sh
# 1. Add Flathub and install the runtime + Electron base app
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
flatpak install --user flathub org.freedesktop.Platform//24.08 org.freedesktop.Sdk//24.08 org.electronjs.Electron2.BaseApp//24.08

# 2. Build the unpacked Electron app (from the desktop/ folder,
#    with www/ prepared as described in ../README.md)
cd ..
npm install
npx electron-builder --linux dir --x64   # creates ../dist-apps/linux-unpacked

# 3a. Build + install straight from the manifest
cd flatpak
flatpak-builder --user --install --force-clean build-dir io.github.zylet1.xpeugin.yml
flatpak run io.github.zylet1.xpeugin

# 3b. …or produce a single-file bundle to share
flatpak-builder --user --repo=repo --force-clean build-dir io.github.zylet1.xpeugin.yml
flatpak build-bundle repo xpeugin-1.1.0-x86_64.flatpak io.github.zylet1.xpeugin
```

Shortcut: `npm run dist:flatpak` in `desktop/` does the same thing through
electron-builder and writes the `.flatpak` bundle to `../../dist-apps/`.
It still needs `flatpak-builder` and the runtimes from step 1.
