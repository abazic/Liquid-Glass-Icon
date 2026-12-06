import Shell from 'gi://Shell';
import St from 'gi://St';

/**
 * A transparent actor whose BACKGROUND blur samples the scene behind it.
 * Keep this separate from the material shader: the shader only receives the
 * tile's own content, while Shell.BlurEffect is responsible for the backdrop.
 */
export function createBackdrop(settings) {
    const actor = new St.Widget({
        style_class: 'liquid-glass-backdrop',
        reactive: false,
        x_expand: true,
        y_expand: true,
    });

    const blur = new Shell.BlurEffect({
        brightness: settings.get_double('blur-brightness'),
        radius: Math.round(settings.get_double('blur-radius')),
        mode: Shell.BlurMode.BACKGROUND,
    });

    actor.add_effect_with_name('liquid-glass-background-blur', blur);
    return {actor, blur};
}
