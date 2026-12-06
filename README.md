# Liquid Glass Icon

GNOME Shell 51 extension that wraps application icons in a procedural liquid-glass tile.

## Rendering architecture

Each app icon is composed from three independent actors:

1. **Backdrop** — a transparent St.Widget with Shell.BlurEffect in
   Shell.BlurMode.BACKGROUND. This blurs the scene behind the tile, following
   the same GNOME Shell API pattern used by blur extensions.
2. **Glass material** — a dedicated overlay with a GNOME 51
   Clutter.ShaderEffect backed by Cogl.Snippet. It adds a squircle mask,
   directional Fresnel-style rim lighting, specular glints, a cool glass tint,
   and a subtle edge caustic.
3. **Original icon** — the icon actor returned by GNOME's original
   AppIcon._createIcon() is kept intact and drawn sharply above the glass.

The AppIcon hook covers app-grid icons and app-search result icons in the
Activities Overview. DashIcon inherits from AppIcon, so the same hook covers
Dash icons. Existing icons are refreshed through BaseIcon.update() when
settings change and when the extension is enabled or disabled.

## Important rendering limitation

Shell.BlurEffect provides real background blur. A regular
Clutter.ShaderEffect, however, receives the actor's own content; it does not
provide arbitrary sampling of the desktop framebuffer at displaced UV
coordinates. The current GNOME 51 implementation therefore renders a
refractive-looking edge caustic and directional reflections over a genuinely
blurred backdrop, but it does **not** claim physically accurate pixel
displacement of the scene behind the tile. True scene refraction would require
a separate backdrop capture/texture pipeline.

## Settings

- Apply to App Grid / Overview search and Dash independently
- Background blur radius and brightness
- Edge lens, rim light, specular highlight and glass tint
- Squircle radius and original icon scale

## Development install

~~~bash
mkdir -p ~/.local/share/gnome-shell/extensions/liquid-glass-icon@abazic
cp -r metadata.json extension.js backdrop.js glassEffect.js glassTile.js prefs.js \
      stylesheet.css schemas \
      ~/.local/share/gnome-shell/extensions/liquid-glass-icon@abazic/

cd ~/.local/share/gnome-shell/extensions/liquid-glass-icon@abazic
glib-compile-schemas schemas/
gnome-extensions enable liquid-glass-icon@abazic
~~~

Test in a nested session before enabling it in the primary desktop session:

~~~bash
dbus-run-session gnome-shell --devkit
journalctl -f -o cat /usr/bin/gnome-shell
~~~

## API target

- GNOME Shell 51
- GJS / ES modules
- Shell.BlurEffect with Shell.BlurMode.BACKGROUND
- Clutter.ShaderEffect with Cogl.Snippet

## Optional procedural icon-theme generator

The GNOME Shell extension keeps its live GLSL glass treatment for the app grid
and dash. This branch also adds an optional offline Python engine that generates
a user-local `LiquidGlass` icon theme from installed desktop applications.

On Arch Linux:

```sh
sudo pacman -S --needed python python-pillow python-cairosvg
python engine/discovery.py
python engine/generate.py
```

Generated assets and the cache manifest are stored under
`~/.local/share/icons/LiquidGlass/` and
`~/.local/share/liquid-glass/`. The generator never modifies system icon
files. See [engine/README.md](engine/README.md) for options, limitations,
cache behavior, and manual theme activation.

The generated icon theme is an optional companion to the Shell shader, not a
replacement for it. Automatic theme activation and lifecycle management are
not yet wired into the extension.
