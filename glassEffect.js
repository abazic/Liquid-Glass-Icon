import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';

// GNOME 51 replaced Clutter.ShaderEffect's set_shader_source() /
// set_uniform_value() with a static Cogl snippet and set_uniform_float().
// Both variants are kept here and picked at load time.
const SHADER_PROTO = Clutter.ShaderEffect.prototype;
const NEW_API = typeof SHADER_PROTO.set_uniform_float === 'function' &&
    typeof SHADER_PROTO.set_shader_source !== 'function';

/* ------------------------------------------------------------------ */
/* GNOME 51+                                                           */
/* ------------------------------------------------------------------ */

// The snippet runs after the texture was sampled, so `cogl_color_out`
// already holds the pixel. There is no second texture lookup here, which
// means no refraction on 51: only squircle mask, rim light, specular
// highlights and a soft sheen.
const SNIPPET_DECLARATIONS = `
uniform float u_rim;
uniform float u_specular;
uniform float u_exponent;
`;

const SNIPPET_CODE = `
vec2 uv = cogl_tex_coord0_in.xy;
vec2 p = uv * 2.0 - 1.0;

float d = pow(pow(abs(p.x), u_exponent) + pow(abs(p.y), u_exponent), 1.0 / u_exponent);
float mask = 1.0 - smoothstep(0.975, 1.0, d);
float edge = smoothstep(0.55, 1.0, d);
vec2 dir = p / max(length(p), 0.0001);

float rim = smoothstep(0.88, 0.97, d) * mask;
float s1 = pow(max(0.0, dot(dir, normalize(vec2(-0.7, -0.7)))), 6.0);
float s2 = pow(max(0.0, dot(dir, normalize(vec2(0.7, 0.7)))), 10.0) * 0.35;
float sheen = smoothstep(0.65, 0.0, uv.y) * 0.10 * (1.0 - edge);

float light = rim * u_rim * 0.25 + rim * (s1 + s2) * u_specular + sheen;

cogl_color_out.rgb += vec3(light);
cogl_color_out.a = clamp(cogl_color_out.a + light, 0.0, 1.0);
cogl_color_out *= mask;
`;

const UNIFORMS_51 = ['u_rim', 'u_specular', 'u_exponent'];

const GlassEffect51 = GObject.registerClass(
class LiquidGlassEffect51 extends Clutter.ShaderEffect {
    _init() {
        super._init();

        this._params = {
            u_refraction: 0.12, // unused on 51
            u_rim: 0.9,
            u_specular: 0.6,
            u_exponent: 5.0,
        };
        this._dirty = true;
    }

    vfunc_get_static_snippet() {
        // A rebuilt pipeline forgets its uniforms.
        this._dirty = true;
        return Cogl.Snippet.new(
            Cogl.SnippetHook.FRAGMENT, SNIPPET_DECLARATIONS, SNIPPET_CODE);
    }

    update(p) {
        for (const [key, value] of Object.entries(p))
            this._params[`u_${key}`] = value;
        this._dirty = true;
        this.queue_repaint();
    }

    vfunc_paint_target(node, paintContext) {
        if (this._dirty) {
            for (const name of UNIFORMS_51)
                this.set_uniform_float(name, 1, [this._params[name]]);
            this._dirty = false;
        }
        super.vfunc_paint_target(node, paintContext);
    }
});

/* ------------------------------------------------------------------ */
/* GNOME 47 - 50                                                       */
/* ------------------------------------------------------------------ */

// Full version: squircle mask, edge refraction, rim light, highlights.
const LEGACY_SHADER = `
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

const GlassEffectLegacy = GObject.registerClass(
class LiquidGlassEffectLegacy extends Clutter.ShaderEffect {
    _init() {
        super._init({shader_type: FRAGMENT});

        this._params = {
            u_refraction: 0.12,
            u_rim: 0.9,
            u_specular: 0.6,
            u_exponent: 5.0,
        };

        this.set_shader_source(LEGACY_SHADER);
    }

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

/**
 * Shader effect for a glass tile.
 * update({refraction, rim, specular, exponent}) changes the parameters;
 * `refraction` is ignored on GNOME 51+.
 */
export const GlassEffect = NEW_API ? GlassEffect51 : GlassEffectLegacy;
