import { LayerExtension, type Layer } from "@deck.gl/core";

/** Fades a layer in between two zoom levels inside the shader, so it follows every frame of a zoom. */
export class ZoomFade extends LayerExtension<{ from: number; to: number }> {
  static override extensionName = "ZoomFade";
  /** deck.gl calls this with the layer as `this` and hands the extension over. */
  override getShaders(this: Layer, extension: ZoomFade) {
    const { from, to } = extension.opts;
    return {
      inject: {
        "vs:#decl": "out float vZoomFade;\n",
        "vs:#main-end": `vZoomFade = smoothstep(${from.toFixed(2)}, ${to.toFixed(2)}, log2(project.scale));\n`,
        "fs:#decl": "in float vZoomFade;\n",
        "fs:DECKGL_FILTER_COLOR": "color.a *= vZoomFade;\n",
      },
    };
  }
}
