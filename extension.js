import {Extension, InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as AppDisplay from 'resource:///org/gnome/shell/ui/appDisplay.js';
import * as Dash from 'resource:///org/gnome/shell/ui/dash.js';

import {GlassTile} from './glassTile.js';

export default class LiquidGlassIcon extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._tiles = new Set();
        this._injections = new InjectionManager();
        this._enabled = true;

        const extension = this;

        // DashIcon inherits AppIcon, so one hook covers both Shell surfaces.
        // Other AppIcons include app-grid and app-search results in the Overview.
        this._injections.overrideMethod(
            AppDisplay.AppIcon.prototype,
            '_createIcon',
            original => function (iconSize) {
                if (!extension._enabled)
                    return original.call(this, iconSize);

                const isDashIcon = this instanceof Dash.DashIcon;
                const setting = isDashIcon ? 'apply-to-dash' : 'apply-to-grid';

                if (!extension._settings.get_boolean(setting))
                    return original.call(this, iconSize);

                const originalIcon = original.call(this, iconSize);
                const tile = new GlassTile(originalIcon, iconSize, extension._settings);

                extension._tiles.add(tile);
                tile.connect('destroy', () => extension._tiles?.delete(tile));

                return tile;
            }
        );

        this._settingsId = this._settings.connect('changed', (_settings, key) => {
            if (key === 'apply-to-dash' || key === 'apply-to-grid') {
                this._refreshIcons();
                return;
            }

            for (const tile of this._tiles)
                tile.applySettings();
        });

        this._refreshIcons();
    }

    disable() {
        this._enabled = false;

        if (this._settingsId) {
            this._settings.disconnect(this._settingsId);
            this._settingsId = 0;
        }

        this._injections?.clear();
        this._injections = null;

        // Rebind every existing BaseIcon to the restored AppIcon method.
        // BaseIcon.update() recreates its child actor through that method.
        this._refreshIcons();

        this._tiles?.clear();
        this._tiles = null;
        this._settings = null;
    }

    _refreshIcons() {
        const visited = new Set();

        const walk = actor => {
            if (!actor || visited.has(actor))
                return;

            visited.add(actor);

            if (actor instanceof AppDisplay.AppIcon &&
                actor.icon &&
                typeof actor.icon.update === 'function') {
                // AppIcon binds _createIcon in its constructor. Refresh that
                // bound callback too; a prototype patch alone misses old icons.
                actor.icon.createIcon = actor._createIcon.bind(actor);
                actor.icon.update();
            }

            if (typeof actor.get_children === 'function') {
                for (const child of actor.get_children())
                    walk(child);
            }
        };

        try {
            walk(global.stage);
        } catch (error) {
            console.error('[liquid-glass-icon] icon refresh failed: ' + error);
        }
    }
}
