#!/usr/bin/env python3
"""Discover visible desktop applications and resolve their source icons.

The resolver follows the active GTK/GNOME icon theme inheritance chain and
indexes theme directories once per theme. It does not modify system files.
"""
from __future__ import annotations

import configparser
import json
import os
import subprocess
from pathlib import Path
from typing import Any

HOME = Path.home()
DATA_HOME = Path(os.environ.get("XDG_DATA_HOME", HOME / ".local/share"))
MANIFEST_PATH = DATA_HOME / "liquid-glass" / "manifest.json"
SUPPORTED_EXTENSIONS = (".png", ".svg", ".xpm", ".webp")
APP_DIRS = [
    HOME / ".local/share/applications",
    Path("/usr/local/share/applications"),
    Path("/usr/share/applications"),
]


def _data_dirs() -> list[Path]:
    result = [Path(os.environ.get("XDG_DATA_HOME", HOME / ".local/share"))]
    result.extend(
        Path(p) for p in os.environ.get(
            "XDG_DATA_DIRS", "/usr/local/share:/usr/share"
        ).split(":") if p
    )
    # Keep order and remove duplicates.
    return list(dict.fromkeys(result))


def icon_base_dirs() -> list[Path]:
    bases = [HOME / ".icons"]
    bases.extend(p / "icons" for p in _data_dirs())
    bases.append(Path("/usr/share/pixmaps"))
    return list(dict.fromkeys(p for p in bases if p.exists()))


def current_icon_theme() -> str:
    """Read GNOME's icon-theme setting; fall back safely outside GNOME."""
    try:
        result = subprocess.run(
            ["gsettings", "get", "org.gnome.desktop.interface", "icon-theme"],
            check=True, capture_output=True, text=True, timeout=3,
        )
        value = result.stdout.strip().strip("'\\\"")
        if value == "LiquidGlass":
            try:
                manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
                value = manifest.get("source_theme") or "Adwaita"
            except (OSError, json.JSONDecodeError):
                value = "Adwaita"
        if value:
            return value
    except (OSError, subprocess.SubprocessError):
        pass
    return "Adwaita"


def _read_theme_index(theme_dir: Path) -> tuple[list[str], list[str]]:
    index = theme_dir / "index.theme"
    if not index.is_file():
        return [], []

    parser = configparser.ConfigParser(interpolation=None, strict=False)
    parser.optionxform = str
    try:
        parser.read(index, encoding="utf-8")
        section = parser["Icon Theme"]
    except (OSError, KeyError, configparser.Error):
        return [], []

    inherits = [
        item.strip() for item in section.get("Inherits", "").split(",")
        if item.strip()
    ]
    directories = []
    for key in ("Directories", "ScaledDirectories"):
        directories.extend(
            item.strip() for item in section.get(key, "").split(",")
            if item.strip()
        )
    return inherits, list(dict.fromkeys(directories))


def theme_chain(theme_name: str, bases: list[Path]) -> list[str]:
    """Return the active theme followed by inherited themes, without cycles."""
    ordered: list[str] = []
    visited: set[str] = set()
    queue = [theme_name]

    while queue:
        name = queue.pop(0)
        if not name or name in visited:
            continue
        visited.add(name)
        ordered.append(name)

        theme_dir = next(
            (base / name for base in bases
             if (base / name / "index.theme").is_file()),
            None,
        )
        if theme_dir is None:
            continue

        inherits, _ = _read_theme_index(theme_dir)
        queue.extend(parent for parent in inherits if parent not in visited)

    # hicolor is the freedesktop fallback and should come after theme parents.
    if "hicolor" not in visited:
        ordered.append("hicolor")

    return ordered


def _index_theme(theme_dir: Path) -> dict[str, Path]:
    """Index icon basenames in declared theme directories (plus safe fallback)."""
    _, directories = _read_theme_index(theme_dir)
    search_roots = [theme_dir / relative for relative in directories]
    search_roots = [root for root in search_roots if root.is_dir()]

    # Some third-party themes omit Directories in index.theme. In that case,
    # scan only this theme directory rather than silently missing its icons.
    if not search_roots:
        search_roots = [theme_dir]

    index: dict[str, Path] = {}
    for root in search_roots:
        for current, _, filenames in os.walk(root):
            for filename in filenames:
                path = Path(current) / filename
                suffix = path.suffix.lower()
                if suffix not in SUPPORTED_EXTENSIONS:
                    continue
                key = path.stem
                # First match wins: declared directory order is significant.
                index.setdefault(key, path)
    return index


def _resolve_icon(
    icon_value: str,
    themes: list[str],
    bases: list[Path],
    indexes: dict[str, dict[str, Path]],
) -> Path | None:
    if not icon_value:
        return None

    candidate = Path(icon_value).expanduser()
    if candidate.is_absolute():
        return candidate.resolve() if candidate.is_file() else None

    requested_name = candidate.name
    requested_suffix = candidate.suffix.lower()
    icon_name = candidate.stem if requested_suffix else requested_name

    if requested_suffix and requested_suffix not in SUPPORTED_EXTENSIONS:
        return None

    for theme in themes:
        for base in bases:
            theme_dir = base / theme
            if not theme_dir.is_dir():
                continue
            if theme not in indexes:
                indexes[theme] = _index_theme(theme_dir)
            match = indexes[theme].get(icon_name)
            if match and (
                not requested_suffix or match.suffix.lower() == requested_suffix
            ):
                return match.resolve()

    # Legacy pixmaps are not an icon theme and have no inheritance metadata.
    pixmaps = [base for base in bases if base.name == "pixmaps"]
    for directory in pixmaps:
        for suffix in ([requested_suffix] if requested_suffix else SUPPORTED_EXTENSIONS):
            match = directory / f"{icon_name}{suffix}"
            if match.is_file():
                return match.resolve()
    return None


def discover_applications() -> list[dict[str, Any]]:
    bases = icon_base_dirs()
    active_theme = current_icon_theme()
    themes = theme_chain(active_theme, bases)
    theme_indexes: dict[str, dict[str, Path]] = {}

    applications: list[dict[str, Any]] = []
    seen_desktop_ids: set[str] = set()

    # Earlier directories have higher precedence (user > local > system).
    for app_dir in APP_DIRS:
        if not app_dir.is_dir():
            continue

        for desktop_file in sorted(app_dir.rglob("*.desktop")):
            relative = desktop_file.relative_to(app_dir).as_posix()
            desktop_id = relative.replace("/", "-")
            if desktop_id in seen_desktop_ids:
                continue
            seen_desktop_ids.add(desktop_id)

            parser = configparser.ConfigParser(
                interpolation=None, strict=False
            )
            parser.optionxform = str
            try:
                parser.read(desktop_file, encoding="utf-8")
                entry = parser["Desktop Entry"]
                if entry.get("Type", "Application") != "Application":
                    continue
                if entry.getboolean("Hidden", fallback=False):
                    continue
                if entry.getboolean("NoDisplay", fallback=False):
                    continue
                icon_value = entry.get("Icon", "").strip()
                if not icon_value:
                    continue
            except (OSError, KeyError, configparser.Error, ValueError):
                continue

            source = _resolve_icon(
                icon_value, themes, bases, theme_indexes
            )
            if source is None:
                continue

            applications.append({
                "desktop_id": desktop_id,
                "desktop_file": str(desktop_file),
                "name": entry.get("Name", desktop_file.stem),
                "icon_name": icon_value,
                "source": str(source),
            })

    return applications


if __name__ == "__main__":
    apps = discover_applications()
    print(f"Discovered {len(apps)} visible applications with resolvable icons")
    for app in apps:
        print(f'{app["desktop_id"]}: {app["icon_name"]} -> {app["source"]}')
