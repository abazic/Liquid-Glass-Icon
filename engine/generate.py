#!/usr/bin/env python3
"""Generate a user-local LiquidGlass icon theme from installed applications."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import tempfile
from pathlib import Path
from typing import Any

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

try:
    import cairosvg
except ImportError:
    cairosvg = None

from discovery import current_icon_theme, discover_applications

HOME = Path.home()
DATA_HOME = Path(os.environ.get("XDG_DATA_HOME", HOME / ".local/share"))
STATE_DIR = DATA_HOME / "liquid-glass"
THEME_DIR = DATA_HOME / "icons" / "LiquidGlass"
ICON_DIR = THEME_DIR / "256x256" / "apps"
MANIFEST_PATH = STATE_DIR / "manifest.json"

ENGINE_VERSION = 1
DEFAULT_SIZE = 256
DEFAULT_RADIUS = 54


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def load_source(path: Path, size: int) -> Image.Image:
    if path.suffix.lower() == ".svg":
        if cairosvg is None:
            raise RuntimeError(
                "SVG support requires python-cairosvg; install python-cairosvg"
            )
        png_bytes = cairosvg.svg2png(
            url=str(path), output_width=size, output_height=size
        )
        from io import BytesIO
        image = Image.open(BytesIO(png_bytes))
    else:
        image = Image.open(path)
    return ImageOps.exif_transpose(image).convert("RGBA")


def _rounded_mask(size: int, radius: int) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (1, 1, size - 2, size - 2), radius=radius, fill=255
    )
    return mask


def _vertical_gradient(
    size: int, top: tuple[int, int, int, int],
    bottom: tuple[int, int, int, int]
) -> Image.Image:
    width, height = size, size
    gradient = Image.new("RGBA", (width, height))
    draw = ImageDraw.Draw(gradient)
    for y in range(height):
        t = y / max(1, height - 1)
        color = tuple(round(a * (1 - t) + b * t) for a, b in zip(top, bottom))
        draw.line((0, y, width, y), fill=color)
    return gradient


def render_glass(source: Image.Image, size: int, radius: int) -> Image.Image:
    """Composite a recognizable app icon under a procedural glass material."""
    source = ImageOps.contain(
        source, (round(size * 0.88), round(size * 0.88)),
        method=Image.Resampling.LANCZOS,
    )
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    x = (size - source.width) // 2
    y = (size - source.height) // 2
    canvas.alpha_composite(source, (x, y))

    mask = _rounded_mask(size, radius)

    # A restrained cool tint preserves the original icon's palette.
    tint = _vertical_gradient(
        size,
        (235, 246, 255, 42),
        (135, 190, 255, 16),
    )
    tint.putalpha(ImageChops.multiply(tint.getchannel("A"), mask))
    canvas.alpha_composite(tint)

    # Broad top reflection, clipped to the glass silhouette.
    reflection = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    rd = ImageDraw.Draw(reflection)
    rd.rounded_rectangle(
        (round(size * 0.055), round(size * 0.035),
         round(size * 0.945), round(size * 0.43)),
        radius=round(radius * 0.82),
        fill=(255, 255, 255, 48),
    )
    reflection = reflection.filter(
        ImageFilter.GaussianBlur(max(1, round(size * 0.045)))
    )
    reflection.putalpha(ImageChops.multiply(reflection.getchannel("A"), mask))
    canvas.alpha_composite(reflection)

    # Narrow directional specular streak.
    streak = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    sd = ImageDraw.Draw(streak)
    sd.line(
        [(round(size * 0.12), round(size * 0.16)),
         (round(size * 0.34), round(size * 0.085)),
         (round(size * 0.68), round(size * 0.085))],
        fill=(255, 255, 255, 155),
        width=max(1, round(size * 0.012)),
        joint="curve",
    )
    streak = streak.filter(ImageFilter.GaussianBlur(max(1, round(size * 0.012))))
    streak.putalpha(ImageChops.multiply(streak.getchannel("A"), mask))
    canvas.alpha_composite(streak)

    # Inner rim and lower-edge reflection.
    bevel = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    bd = ImageDraw.Draw(bevel)
    inset = max(3, round(size * 0.018))
    bd.rounded_rectangle(
        (inset, inset, size - inset - 1, size - inset - 1),
        radius=max(1, radius - inset),
        outline=(255, 255, 255, 112),
        width=max(1, round(size * 0.012)),
    )
    bd.arc(
        (inset * 2, inset * 2, size - inset * 2, size - inset * 2),
        start=18, end=162, fill=(255, 255, 255, 120),
        width=max(1, round(size * 0.012)),
    )
    bevel.putalpha(ImageChops.multiply(bevel.getchannel("A"), mask))
    canvas.alpha_composite(bevel)

    canvas.putalpha(ImageChops.multiply(canvas.getchannel("A"), mask))
    return canvas


def _safe_icon_name(value: str) -> str | None:
    # Desktop files may specify absolute icon paths. A theme cannot override
    # those safely, so only plain theme icon names are emitted.
    if not value or Path(value).is_absolute():
        return None
    if "/" in value or "\\" in value:
        return None
    name = Path(value).stem
    if not re.fullmatch(r"[A-Za-z0-9._+-]+", name):
        return None
    return name


def _load_manifest() -> dict[str, Any]:
    try:
        return json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}


def _atomic_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temp_name = tempfile.mkstemp(prefix=path.name, dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            json.dump(payload, stream, indent=2, sort_keys=True)
            stream.write("\n")
        os.replace(temp_name, path)
    except Exception:
        try:
            os.unlink(temp_name)
        except OSError:
            pass
        raise


def _write_theme(parent_theme: str) -> None:
    ICON_DIR.mkdir(parents=True, exist_ok=True)
    THEME_DIR.mkdir(parents=True, exist_ok=True)
    parents = []
    for name in (parent_theme, "Adwaita", "hicolor"):
        if name and name != "LiquidGlass" and name not in parents:
            parents.append(name)

    index = (
        "[Icon Theme]\n"
        "Name=LiquidGlass\n"
        "Comment=Procedural Liquid Glass application icons\n"
        f"Inherits={','.join(parents)}\n"
        "Directories=256x256/apps\n\n"
        "[256x256/apps]\n"
        "Size=256\n"
        "Type=Fixed\n"
        "Context=Applications\n"
    )
    (THEME_DIR / "index.theme").write_text(index, encoding="utf-8")


def generate(force: bool = False, size: int = DEFAULT_SIZE,
             radius: int = DEFAULT_RADIUS, parent_theme: str | None = None
             ) -> dict[str, Any]:
    if size < 64 or size > 1024:
        raise ValueError("size must be between 64 and 1024")
    if radius < 1 or radius >= size // 2:
        raise ValueError("radius must be positive and less than half the size")

    applications = discover_applications()
    previous = _load_manifest()
    parent_theme = parent_theme or current_icon_theme()
    _write_theme(parent_theme)

    previous_icons = previous.get("icons", {})
    next_icons: dict[str, Any] = {}
    collisions: dict[str, list[str]] = {}
    generated = cached = skipped = 0

    # One theme icon name can only resolve to one file. Keep the first
    # application according to desktop-file precedence and report collisions.
    by_icon: dict[str, dict[str, Any]] = {}
    for app in applications:
        name = _safe_icon_name(app["icon_name"])
        if name is None:
            skipped += 1
            continue
        if name in by_icon:
            first = by_icon[name]
            if first["source"] != app["source"]:
                collisions.setdefault(name, [first["desktop_id"]]).append(
                    app["desktop_id"]
                )
            continue
        by_icon[name] = app

    for icon_name, app in sorted(by_icon.items()):
        source_path = Path(app["source"])
        output_path = ICON_DIR / f"{icon_name}.png"

        try:
            source_hash = sha256_file(source_path)
            signature_payload = {
                "source_hash": source_hash,
                "engine_version": ENGINE_VERSION,
                "size": size,
                "radius": radius,
            }
            signature = hashlib.sha256(
                json.dumps(signature_payload, sort_keys=True).encode()
            ).hexdigest()

            old = previous_icons.get(icon_name, {})
            if (
                not force and old.get("signature") == signature
                and output_path.is_file()
            ):
                cached += 1
            else:
                image = render_glass(load_source(source_path, size), size, radius)
                output_path.parent.mkdir(parents=True, exist_ok=True)
                image.save(output_path, format="PNG", optimize=True)
                generated += 1

            next_icons[icon_name] = {
                "source": str(source_path),
                "source_hash": source_hash,
                "signature": signature,
                "desktop_id": app["desktop_id"],
                "application_name": app["name"],
                "output": str(output_path),
            }
        except Exception as error:
            skipped += 1
            print(f"[skip] {icon_name}: {error}", file=sys.stderr)

    # Remove only stale files that this generator previously owned.
    stale = set(previous_icons) - set(next_icons)
    for icon_name in stale:
        old_output = previous_icons[icon_name].get("output")
        if old_output:
            candidate = Path(old_output)
            try:
                candidate.resolve().relative_to(ICON_DIR.resolve())
                candidate.unlink(missing_ok=True)
            except (OSError, ValueError):
                pass

    manifest = {
        "engine_version": ENGINE_VERSION,
        "source_theme": parent_theme,
        "size": size,
        "radius": radius,
        "applications_discovered": len(applications),
        "icons": next_icons,
        "collisions": collisions,
    }
    _atomic_json(MANIFEST_PATH, manifest)

    return {
        "discovered": len(applications),
        "unique_icons": len(by_icon),
        "generated": generated,
        "cached": cached,
        "skipped": skipped,
        "collisions": collisions,
        "theme_dir": str(THEME_DIR),
        "manifest": str(MANIFEST_PATH),
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Generate a procedural LiquidGlass icon theme"
    )
    parser.add_argument("--force", action="store_true",
                        help="regenerate icons even when the cache is valid")
    parser.add_argument("--size", type=int, default=DEFAULT_SIZE)
    parser.add_argument("--radius", type=int, default=DEFAULT_RADIUS)
    parser.add_argument("--parent-theme", default=None,
                        help="theme to inherit from (default: current GNOME theme)")
    args = parser.parse_args()

    try:
        result = generate(
            force=args.force, size=args.size, radius=args.radius,
            parent_theme=args.parent_theme,
        )
    except (OSError, ValueError, RuntimeError) as error:
        print(f"LiquidGlass: {error}", file=sys.stderr)
        return 1

    print("=== LiquidGlass generator ===")
    for key, value in result.items():
        if key == "collisions" and not value:
            continue
        print(f"{key}: {value}")
    print("=============================")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
