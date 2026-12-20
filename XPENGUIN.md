# XPenguin TurboWarp GUI

Based on the TurboWarp `scratch-gui` (develop) source provided by Oskar.
The TurboWarp logo/branding in the editor menu bar is replaced with the
XPenguin logo (black X on purple) and the app name is XPenguin.

The TurboWarp compiler is unchanged: projects are compiled to JavaScript
by the TurboWarp VM (`scratch-vm` from TurboWarp), and the compiler
setting lives in Advanced settings ("Disable Compiler"), with Turbo Mode
and 60 FPS in the Edit menu.

This tree is the GUI base for XPenguin 2.0. It is not yet merged into the
`xpenguin-2-test` packaging tree (desktop/Android/wizard), which still
builds the previous GUI.

- Yellow accent (#FFC700, black menu text/icons) is the default accent; red/purple/blue/rainbow still selectable in Settings > Accent.
- Default project uses the normal Scratch cat (2 costumes + Meow) instead of dango.
- `desktop/` contains the Electron app + NSIS Setup Wizard (from xpenguin-2-test): `XPenguin-Setup-x64.exe`, classic wizard with yellow sidebar/header, language selector, install folder choice, Run after finish. Build the editor (`npm run webpack`), copy `build/` to `desktop/www/` (editor.html as index.html), then `cd desktop && npm run dist:win`.

Merged for push to zylet-1/xpeugin main: android/ and desktop/flatpak from
xpenguin-2-test, adapted build-apps/publish-pages workflows (icon.ico and
wizard BMPs generated in CI, whole build/ staged into desktop/www and the
APK), version 2.0.0. Binary files that are new vs the old tree still need a
browser upload (connector is text-only).
