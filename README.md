# Liquid Glass Icon

GNOME Shell extension that renders application icons in the dash and app grid
as liquid glass tiles: squircle shape, edge refraction, rim light and specular
highlights.

## How it works

- `extension.js` patches `AppDisplay.AppIcon.prototype._createIcon` with
  `InjectionManager`, so both the app grid and the dash get the effect. The
  patch is removed cleanly in `disable()`.
- `glassTile.js` wraps the real app icon in a translucent tile.
- `glassEffect.js` is a `Clutter.ShaderEffect` (GLSL fragment shader) that
  masks the tile to a squircle and adds the refraction / rim / highlight.
- `prefs.js` + `schemas/` provide live settings.

## Install (development)

```bash
mkdir -p ~/.local/share/gnome-shell/extensions/liquid-glass-icon@abazic
cp -r metadata.json extension.js glassEffect.js glassTile.js prefs.js \
      stylesheet.css schemas \
      ~/.local/share/gnome-shell/extensions/liquid-glass-icon@abazic/

cd ~/.local/share/gnome-shell/extensions/liquid-glass-icon@abazic
glib-compile-schemas schemas/

gnome-extensions enable liquid-glass-icon@abazic
```

Test in a nested session first so a bug cannot take down the real shell:

```bash
dbus-run-session gnome-shell --devkit      # GNOME 49+
dbus-run-session gnome-shell --nested --wayland   # older versions
journalctl -f -o cat /usr/bin/gnome-shell
```

## Packaging

```bash
gnome-extensions pack --force --extra-source=glassEffect.js --extra-source=glassTile.js .
```

## Known limits

- The shader only sees the tile's own pixels, so it cannot refract the
  wallpaper behind it.
- Internal method names (`_createIcon`, `_createIconTexture`) can change between
  GNOME versions; check `js/ui/appDisplay.js` and `js/ui/iconGrid.js` if the
  extension stops working after an upgrade.
