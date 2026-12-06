import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';

// Fragment shader that runs on the offscreen texture of a glass tile.
// It does four things:
//   1. masks the tile to a squircle (superellipse),
//   2. bends the sampled pixels near the edge (fake lens refraction),
//   3. adds a thin bright rim,
//   4. adds a specular highlight from the top-left and a faint one bottom-right.
const SHADER = `
uniform sampler2D tex;
uniform float u_refraction;
uniform float u_rim;
uniform float u_specular;
uniform float u_exponent;

void main() {
    vec2 uv = cogl_tex_coord_in[0].st;
    vec2 p = uv * 2.0 - 1.0;

    // superellipse distance: 1.0 exactly on the outline
    float d = pow(pow(abs(p.x), u_exponent) + pow(abs(p.y), u_exponent), 1.0 / u_exponent);
    float mask = 1.0 - smoothstep(0.975, 1.0, d);

    // lens: pull samples toward the centre as we get close to the edge
    float edge = smoothstep(0.55, 1.0, d);
    vec2 dir = p / max(length(p), 0.0001);
    vec2 sample_uv = uv - p * 0.5 * edge * edge * u_refraction;
    vec4 c = texture2D(tex, sample_uv);

    // rim light
    float rim = smoothstep(0.88, 0.97, d) * mask;

    // specular highlights (texture y goes down, so top-left is (-1, -1))
    float s1 = pow(max(0.0, dot(dir, normalize(vec2(-0.7, -0.7)))), 6.0);
    float s2 = pow(max(0.0, dot(dir, normalize(vec2(0.7, 0.7)))), 10.0) * 0.35;

    // soft sheen across the upper part of the glass
    float sheen = smoothstep(0.65, 0.0, uv.y) * 0.10 * (1.0 - edge);

    float light = rim * u_rim * 0.25 + rim * (s1 + s2) * u_specular + sheen;

    c.rgb += vec3(light);
    c.a = clamp(c.a + light, 0.0, 1.0);

    cogl_color_out = c * mask;
}
`;

// GNOME 47/48 expose the type on Cogl, some builds on Clutter.
const FRAGMENT = Cogl.ShaderType?.FRAGMENT ?? Clutter.ShaderType?.FRAGMENT_SHADER;

export const GlassEffect = GObject.registerClass(
class LiquidGlassEffect extends Clutter.ShaderEffect {
    _init() {
        super._init({shader_type: FRAGMENT});

        this._params = {
            u_refraction: 0.12,
            u_rim: 0.9,
            u_specular: 0.6,
            u_exponent: 5.0,
        };

        this.set_shader_source(SHADER);
    }

    /**
     * @param {object} p partial set of {refraction, rim, specular, exponent}
     */
    update(p) {
        for (const [key, value] of Object.entries(p))
            this._params[`u_${key}`] = value;
        this.queue_repaint();
    }

    vfunc_paint_target(node, paintContext) {
        this.set_uniform_value('tex', 0);
        // GJS turns integer-valued numbers into ints, which breaks float
        // uniforms, hence the tiny offset.
        for (const [name, value] of Object.entries(this._params))
            this.set_uniform_value(name, parseFloat(value - 1e-6));

        super.vfunc_paint_target(node, paintContext);
    }
});
