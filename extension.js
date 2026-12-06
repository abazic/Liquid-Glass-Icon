import {Extension, InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as AppDisplay from 'resource:///org/gnome/shell/ui/appDisplay.js';
import * as Dash from 'resource:///org/gnome/shell/ui/dash.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {GlassTile} from './glassTile.js';

export default class LiquidGlassIcon extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._tiles = new Set();
        this._injections = new InjectionManager();

        const self = this;

        // AppIcon is used by both the app grid and the dash (DashIcon extends it).
        this._injections.overrideMethod(AppDisplay.AppIcon.prototype, '_createIcon',
            original => function (iconSize) {
                // `this` is the AppIcon instance
                const isDash = this instanceof Dash.DashIcon;
                const key = isDash ? 'apply-to-dash' : 'apply-to-grid';

                if (!self._settings.get_boolean(key))
                    return original.call(this, iconSize);

                const tile = new GlassTile(this.app, iconSize, self._settings);
                self._tiles.add(tile);
                tile.connect('destroy', () => self._tiles?.delete(tile));
                return tile;
            });

        this._settingsId = this._settings.connect('changed', (_s, key) => {
            if (key === 'apply-to-dash' || key === 'apply-to-grid')
                this._refreshIcons();
            else
                this._tiles.forEach(tile => tile.applySettings());
        });

        this._refreshIcons();
    }

    disable() {
        if (this._settingsId) {
            this._settings.disconnect(this._settingsId);
            this._settingsId = null;
        }

        this._injections?.clear();
        this._injections = null;

        // Rebuild icons so they go back to the stock look.
        this._refreshIcons();

        this._tiles?.clear();
        this._tiles = null;
        this._settings = null;
    }

    // Icons that already exist hold a bound reference to the old _createIcon,
    // so re-bind it and rebuild the texture.
    _refreshIcons() {
        const walk = actor => {
            if (actor instanceof AppDisplay.AppIcon) {
                const base = actor.icon;
                if (base && typeof base.createIcon === 'function') {
                    base.createIcon = actor._createIcon.bind(actor);
                    if (typeof base._createIconTexture === 'function' && base.iconSize)
                        base._createIconTexture(base.iconSize);
                }
            }
            for (const child of actor.get_children())
                walk(child);
        };

        try {
            walk(Main.layoutManager.overviewGroup);
        } catch (e) {
            console.error(`[liquid-glass-icon] refresh failed: ${e}`);
        }
    }
}
