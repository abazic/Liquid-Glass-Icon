import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {GlassEffect} from './glassEffect.js';

/**
 * A square glass tile that holds the real app icon, scaled down and centred.
 * The tile has a translucent gradient background; the GlassEffect shader
 * gives it the squircle shape, refraction, rim and highlights.
 */
export const GlassTile = GObject.registerClass(
class LiquidGlassTile extends St.Widget {
    _init(app, iconSize, settings) {
        super._init({
            style_class: 'liquid-glass-tile',
            layout_manager: new Clutter.BinLayout(),
            width: iconSize,
            height: iconSize,
        });

        this._size = iconSize;
        this._settings = settings;

        this._icon = app.create_icon_texture(iconSize);
        this._icon.set({
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
            y_expand: true,
        });
        this.add_child(this._icon);

        this._effect = new GlassEffect();
        this.add_effect_with_name('liquid-glass', this._effect);

        this.applySettings();
    }

    applySettings() {
        const s = this._settings;
        const tint = s.get_double('tint-opacity');
        const corner = Math.round(this._size * s.get_double('corner-radius'));
        const top = (tint * 1.8).toFixed(3);
        const bottom = (tint * 0.5).toFixed(3);

        this.set_style(
            `border-radius: ${corner}px;` +
            'background-gradient-direction: vertical;' +
            `background-gradient-start: rgba(255, 255, 255, ${top});` +
            `background-gradient-end: rgba(255, 255, 255, ${bottom});`);

        this._icon.icon_size = Math.max(1, Math.round(this._size * s.get_double('icon-scale')));

        this._effect.update({
            refraction: s.get_double('refraction'),
            rim: s.get_double('rim-strength'),
            specular: s.get_double('specular-strength'),
        });
    }
});
