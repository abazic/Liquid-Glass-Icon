import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';

// This shader is applied to a dedicated glass overlay, never to the app icon.
const DECLARATIONS =
    'uniform float u_rim;\n' +
    'uniform float u_specular;\n' +
    'uniform float u_edge_lens;\n' +
    'uniform float u_tint;\n' +
    'uniform float u_exponent;\n';

const FRAGMENT = [
    'vec2 uv = cogl_tex_coord_in[0].xy;',
    'vec2 p = uv * 2.0 - 1.0;',
    'float d = pow(pow(abs(p.x), u_exponent) + pow(abs(p.y), u_exponent), 1.0 / u_exponent);',
    'float mask = 1.0 - smoothstep(0.965, 1.0, d);',
    'float edge = smoothstep(0.70, 0.98, d);',
    'vec2 radial = p / max(length(p), 0.0001);',
    'vec2 lightA = normalize(vec2(-0.72, -0.68));',
    'vec2 lightB = normalize(vec2(0.76, 0.62));',
    'float rimBand = smoothstep(0.78, 0.96, d) * mask;',
    'float rimFacing = 0.30 + 0.70 * max(0.0, dot(radial, lightA));',
    'float rim = rimBand * rimFacing;',
    'float specA = pow(max(0.0, dot(radial, lightA)), 12.0);',
    'float specB = pow(max(0.0, dot(radial, lightB)), 18.0) * 0.32;',
    'float broadSheen = exp(-pow((uv.y - 0.12) / 0.17, 2.0)) * (1.0 - smoothstep(0.25, 0.72, abs(uv.x - 0.34)));',
    'float edgeCaustic = edge * (0.25 + 0.75 * specA);',
    'float highlight = rim * u_rim * 0.20 + (specA + specB) * u_specular * 0.17 + broadSheen * 0.075 + edgeCaustic * u_edge_lens * 0.055;',
    'float body = (0.018 + u_tint * 0.11) * mask;',
    'vec3 glassColor = vec3(0.86, 0.94, 1.0);',
    'cogl_color_out.rgb = mix(cogl_color_in.rgb, glassColor, u_tint * 0.22);',
    'cogl_color_out.rgb += vec3(highlight);',
    'float alpha = body + rim * u_rim * 0.12 + (specA + specB) * u_specular * 0.10 + broadSheen * 0.035;',
    'cogl_color_out.a = max(cogl_color_in.a, alpha) * mask;',
].join('\n');

const UNIFORMS = [
    'u_rim',
    'u_specular',
    'u_edge_lens',
    'u_tint',
    'u_exponent',
];

export const GlassEffect = GObject.registerClass(
class LiquidGlassMaterialEffect extends Clutter.ShaderEffect {
    _init() {
        super._init();

        this._params = {
            u_rim: 1.0,
            u_specular: 0.85,
            u_edge_lens: 0.12,
            u_tint: 0.12,
            u_exponent: 5.0,
        };
        this._dirty = true;
    }

    vfunc_get_static_snippet() {
        this._dirty = true;

        const snippet = Cogl.Snippet.new(
            Cogl.SnippetHook.FRAGMENT,
            DECLARATIONS,
            null
        );
        snippet.set_replace(FRAGMENT);
        return snippet;
    }

    update(params) {
        for (const [key, value] of Object.entries(params))
            this._params['u_' + key] = value;

        this._dirty = true;
        this.queue_repaint();
    }

    vfunc_paint_target(node, paintContext) {
        if (this._dirty) {
            for (const name of UNIFORMS)
                this.set_uniform_float(name, 1, [this._params[name]]);

            this._dirty = false;
        }

        super.vfunc_paint_target(node, paintContext);
    }
});
