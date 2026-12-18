# xpeugin desktop app

Desktop builds of [xpeugin](https://zylet-1.github.io/xpeugin/), a
Scratch/TurboWarp-based block programming editor. The desktop version bundles
the whole editor and runs **fully offline** — no internet connection needed.
It is built with [Electron](https://www.electronjs.org/): the app serves the
editor from a local HTTP server on `127.0.0.1` (random free port) and shows
it in a maximized window. Saving projects and exports uses a native save
dialog, and external links open in your system browser.

Current version: **1.0.0**

## Downloads / installation

### Windows — portable `.exe`

Download `xpeugin-1.0.0-windows-x64.exe` and just run it. No installation
needed; you can keep it on a USB stick.

> The app is not code-signed, so Windows SmartScreen may show a warning the
> first time. Click **More info → Run anyway**.

### macOS — `.zip` (Intel and Apple Silicon)

Download the zip for your Mac (`xpeugin-1.0.0-mac-x64.zip` for Intel,
`xpeugin-1.0.0-mac-arm64.zip` for Apple Silicon), unzip it and drag
`xpeugin.app` into your Applications folder.

> The app is not signed or notarized, so macOS Gatekeeper will block the
> first launch. Right-click (Control-click) the app and choose **Open**, then
> confirm. If macOS still refuses, run this in Terminal:
>
> ```sh
> xattr -dr com.apple.quarantine /Applications/xpeugin.app
> ```

### Linux — AppImage

Download `xpeugin-1.0.0-x86_64.AppImage`, make it executable and run it:

```sh
chmod +x xpeugin-1.0.0-x86_64.AppImage
./xpeugin-1.0.0-x86_64.AppImage
```

Works on most distributions without installing anything. If your system has
no FUSE, run it with `--appimage-extract-and-run`.

### Linux — Debian/Ubuntu `.deb`

```sh
sudo apt install ./xpeugin-1.0.0-amd64.deb
```

Then launch **xpeugin** from your applications menu. Remove it with
`sudo apt remove xpeugin`.

### Linux — Flatpak

If a `xpeugin-1.0.0-x86_64.flatpak` bundle is provided:

```sh
flatpak install --user ./xpeugin-1.0.0-x86_64.flatpak
flatpak run io.github.zylet1.xpeugin
```

You need the `org.freedesktop.Platform//24.08` runtime from Flathub
(`flatpak remote-add --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo`).

To build the Flatpak yourself from this repository, see
[`flatpak/`](./flatpak/) — it contains the manifest and build instructions.

## Building from source

Requirements: Node.js, the editor build in `../build` (run `npm run build`
in the repository root first), then:

```sh
cd desktop
# copy the trimmed editor build into www/ (skip source maps and the
# blocks-only / player / compatibility-testing entry points)
rm -rf www && mkdir www
cp ../build/index.html ../build/gui.js www/
cp -r ../build/chunks ../build/static www/
find www -name '*.map' -delete

npm install
npm run dist:linux   # AppImage + .deb  (x64)
npm run dist:win     # Windows portable .exe (x64)
npm run dist:mac     # macOS .zip (x64 + arm64, unsigned)
npm run dist:flatpak # Flatpak bundle (needs flatpak-builder + runtimes)
```

Artifacts are written to `../dist-apps/`. `npm start` runs the app in
development mode.

Notes:

- macOS builds are unsigned (no Apple Developer certificate), hence the
  Gatekeeper step above. A `.dmg` can only be produced on macOS itself, so
  cross-building from Linux produces `.zip` archives.
- The Windows `.exe` is unsigned, hence the SmartScreen warning.

## License

AGPL-3.0-only, same as the rest of xpeugin. See [`../LICENSE`](../LICENSE).
