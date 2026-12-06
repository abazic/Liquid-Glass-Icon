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
        this._addSwitch(where, settings, 'apply-to-dash', 'Dash');
        this._addSwitch(where, settings, 'apply-to-grid', 'App grid');

        const look = new Adw.PreferencesGroup({title: 'Look'});
        page.add(look);
        this._addSpin(look, settings, 'refraction', 'Refraction', 'How much the edge bends the icon', 0, 0.4, 0.01, 2);
        this._addSpin(look, settings, 'rim-strength', 'Rim light', 'Brightness of the glass edge', 0, 2, 0.05, 2);
        this._addSpin(look, settings, 'specular-strength', 'Specular highlight', 'Strength of the corner glints', 0, 2, 0.05, 2);
        this._addSpin(look, settings, 'tint-opacity', 'Tint opacity', 'Whiteness of the glass body', 0, 0.5, 0.01, 2);
        this._addSpin(look, settings, 'corner-radius', 'Corner radius', 'Fraction of the tile size', 0.05, 0.5, 0.01, 2);
        this._addSpin(look, settings, 'icon-scale', 'Icon scale', 'Size of the app icon inside the tile', 0.4, 1, 0.01, 2);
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
