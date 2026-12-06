import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class LiquidGlassIconPrefs extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        const page = new Adw.PreferencesPage({
            title: 'Liquid Glass',
            icon_name: 'applications-graphics-symbolic',
        });
        window.add(page);

        const where = new Adw.PreferencesGroup({title: 'Apply to'});
        page.add(where);
        this._addSwitch(where, settings, 'apply-to-grid', 'App Grid and Overview search');
        this._addSwitch(where, settings, 'apply-to-dash', 'Dash');

        const blur = new Adw.PreferencesGroup({title: 'Backdrop'});
        page.add(blur);
        this._addSpin(blur, settings, 'blur-radius', 'Background blur', 'Blur radius behind each glass tile', 0, 48, 1, 0);
        this._addSpin(blur, settings, 'blur-brightness', 'Backdrop brightness', 'Brightness of the blurred scene', 0.4, 1.2, 0.05, 2);

        const look = new Adw.PreferencesGroup({title: 'Glass material'});
        page.add(look);
        this._addSpin(look, settings, 'refraction', 'Edge lens', 'Strength of the refractive-looking edge caustic', 0, 0.4, 0.01, 2);
        this._addSpin(look, settings, 'rim-strength', 'Rim light', 'Directional light along the glass edge', 0, 2, 0.05, 2);
        this._addSpin(look, settings, 'specular-strength', 'Specular highlight', 'Strength of the glass reflections', 0, 2, 0.05, 2);
        this._addSpin(look, settings, 'tint-opacity', 'Glass tint', 'Opacity of the cool translucent glass body', 0, 0.5, 0.01, 2);
        this._addSpin(look, settings, 'corner-radius', 'Squircle radius', 'Corner rounding as a fraction of tile size', 0.05, 0.5, 0.01, 2);
        this._addSpin(look, settings, 'icon-scale', 'Icon scale', 'Size of the original app icon inside the tile', 0.4, 1, 0.01, 2);
    }

    _addSwitch(group, settings, key, title) {
        const row = new Adw.SwitchRow({title});
        settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(row);
    }

    _addSpin(group, settings, key, title, subtitle, lower, upper, step, digits) {
        const row = new Adw.SpinRow({
            title,
            subtitle,
            digits,
            adjustment: new Gtk.Adjustment({
                lower,
                upper,
                step_increment: step,
                page_increment: step * 5,
            }),
        });
        settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
        group.add(row);
    }
}
