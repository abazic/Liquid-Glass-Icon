# Procedural icon engine

This directory contains an optional offline icon-theme generator. It does not
replace the GNOME Shell GLSL effect: the generator creates static glass-styled
icons for applications that use the generated icon theme.

## Requirements (Arch Linux)

Install the distro packages:

\`\`\`sh
sudo pacman -S --needed python python-pillow python-cairosvg
\`\`\`

## Run

From the repository root:

\`\`\`sh
python engine/discovery.py
python engine/generate.py
\`\`\`

Force a full regeneration:

\`\`\`sh
python engine/generate.py --force
\`\`\`

Optional rendering parameters:

\`\`\`sh
python engine/generate.py --size 256 --radius 54
\`\`\`

Output is written under:

- \`~/.local/share/icons/LiquidGlass/\`
- \`~/.local/share/liquid-glass/manifest.json\`

The engine never writes to \`/usr/share\` or modifies installed application
desktop files. It preserves the current icon theme as the first inherited
fallback. It also reports icon-name collisions: desktop entries that use the
same theme icon name cannot receive different generated images from a single
shared icon theme.

## Activate manually

After reviewing the generated theme, save the current setting and activate it:

\`\`\`sh
gsettings get org.gnome.desktop.interface icon-theme
gsettings set org.gnome.desktop.interface icon-theme LiquidGlass
\`\`\`

Restore the previous value to roll back. Automatic activation and integration
with extension lifecycle are intentionally left to a later GNOME Shell
integration change.

## Notes

- Absolute icon paths are discovered but not emitted into the icon theme because
  a theme cannot override a desktop file that explicitly points to a path.
- SVG conversion uses CairoSVG. PNG, XPM and WebP are decoded through Pillow
  when the installed Pillow build supports the format.
- This is an offline renderer. No AI service, network access or remote API is
  used.
