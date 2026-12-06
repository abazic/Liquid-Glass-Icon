import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {createBackdrop} from './backdrop.js';
import {GlassEffect} from './glassEffect.js';

/**
 * Wraps the original GNOME app icon in a separate backdrop/material stack.
 * The original icon actor is retained untouched and remains the top layer.
 */
export const GlassTile = GObject.registerClass(
class LiquidGlassTile extends St.Widget {
    _init(iconActor, iconSize, settings) {
        super._init({
            style_class: 'liquid-glass-tile',
            layout_manager: new Clutter.BinLayout(),
            width: iconSize,
            height: iconSize,
            reactive: false,
        });

        this._iconActor = iconActor;
        this._iconSize = iconSize;
        this._settings = settings;

        const backdrop = createBackdrop(settings);
        this._backdrop = backdrop.actor;
        this._blur = backdrop.blur;

        this._overlay = new St.Widget({
            style_class: 'liquid-glass-overlay',
            reactive: false,
            x_expand: true,
            y_expand: true,
        });

        this._material = new GlassEffect();
        this._overlay.add_effect_with_name('liquid-glass-material', this._material);

        // Paint order: blurred scene, procedural glass material, sharp app logo.
        this.add_child(this._backdrop);
        this.add_child(this._overlay);

        this._iconActor.set({
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: false,
            y_expand: false,
        });
        this.add_child(this._iconActor);

        this.applySettings();
    }

    applySettings() {
        const settings = this._settings;
        const tint = settings.get_double('tint-opacity');
        const radius = settings.get_double('corner-radius') * 100.0;
        const scale = settings.get_double('icon-scale');
        const iconSize = Math.max(1, Math.round(this._iconSize * scale));
        const blurRadius = Math.max(0, Math.round(settings.get_double('blur-radius')));

        // BACKGROUND blur cannot reuse a cached backdrop and is comparatively
        // expensive. Disable the effect entirely at zero instead of keeping an
        // active offscreen effect that produces no visible blur.
        this._blur.set_enabled(blurRadius > 0);
        this._blur.set_radius(blurRadius);
        this._blur.set_brightness(settings.get_double('blur-brightness'));

        this._backdrop.set_style(
            'border-radius: ' + radius + '%;' +
            'background-color: rgba(218, 232, 255, ' + tint + ');' +
            'border: 1px solid rgba(255, 255, 255, ' + Math.min(0.32, tint + 0.12) + ');'
        );

        this._overlay.set_style(
            'border-radius: ' + radius + '%;' +
            'background-color: rgba(255, 255, 255, 0.002);'
        );

        this._iconActor.set_size(iconSize, iconSize);

        this._material.update({
            rim: settings.get_double('rim-strength'),
            specular: settings.get_double('specular-strength'),
            edge_lens: settings.get_double('refraction'),
            tint,
        });
    }
});
