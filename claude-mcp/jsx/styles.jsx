// Layer styles. Ported from alisaitteke/photoshop-mcp src/tools/style-tools.ts (photoshop_apply_layer_style).

function _styles_clamp(v, min, max, fallback) {
    var n = (typeof v === "number" && isFinite(v)) ? v : fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
}

/**
 * @tool apply_layer_style
 * @desc Apply a layer style (drop shadow, outer glow, stroke, bevel & emboss) to the active layer via Action Manager layer effects.
 * Users often say: add shadow, glow effect, outline this layer, stroke, bevel, 3D button look.
 * Use when: quick presentational effects on the active layer (cards, buttons, mockups, text pop).
 * Do NOT use when: you need full custom layer-effects control - use run_jsx with a custom layerEffects descriptor.
 * Returns: { ok, summary, details: { style, layer_name } }.
 * Preconditions: active document with an active pixel/text layer. Side effects: sets the chosen effect on the active layer (replaces the layer's existing effects). Drop shadow uses the given angle (Use Global Light is off).
 * @param style string? drop_shadow, outer_glow, stroke or bevel_emboss (default drop_shadow)
 * @param red number? Effect color red (0-255, default 0)
 * @param green number? Effect color green (0-255, default 0)
 * @param blue number? Effect color blue (0-255, default 0)
 * @param opacity number? Effect opacity (0-100, default 60)
 * @param size number? Blur/size in pixels, stroke width for stroke (0-250, default 10)
 * @param distance number? Offset distance in pixels, drop shadow only (0-250, default 8)
 * @param angle number? Light angle in degrees, drop shadow / bevel (-360 to 360, default 120)
 */
function apply_layer_style(a) {
    var doc = __mcp_requireDoc();
    if (doc.activeLayer.isBackgroundLayer) throw new Error("Layer styles cannot go on the Background layer - select another layer or unlock it first");
    var style = a.style;
    if (style !== "outer_glow" && style !== "stroke" && style !== "bevel_emboss") style = "drop_shadow";
    var red = _styles_clamp(a.red, 0, 255, 0);
    var green = _styles_clamp(a.green, 0, 255, 0);
    var blue = _styles_clamp(a.blue, 0, 255, 0);
    var opacity = _styles_clamp(a.opacity, 0, 100, 60);
    var size = _styles_clamp(a.size, 0, 250, 10);
    var distance = _styles_clamp(a.distance, 0, 250, 8);
    var angle = _styles_clamp(a.angle, -360, 360, 120);

    var rgb = new ActionDescriptor();
    rgb.putDouble(c2t("Rd  "), red);
    rgb.putDouble(c2t("Grn "), green);
    rgb.putDouble(c2t("Bl  "), blue);

    var effects = new ActionDescriptor();
    effects.putUnitDouble(c2t("Scl "), c2t("#Prc"), 100);
    var fx = new ActionDescriptor();
    fx.putBoolean(c2t("enab"), true);
    if (style === "drop_shadow") {
        fx.putEnumerated(c2t("Md  "), c2t("BlnM"), c2t("Mltp"));
        fx.putObject(c2t("Clr "), c2t("RGBC"), rgb);
        fx.putUnitDouble(c2t("Opct"), c2t("#Prc"), opacity);
        fx.putBoolean(c2t("uglg"), false);
        fx.putUnitDouble(c2t("lagl"), c2t("#Ang"), angle);
        fx.putUnitDouble(c2t("Dstn"), c2t("#Pxl"), distance);
        fx.putUnitDouble(c2t("Ckmt"), c2t("#Pxl"), 0);
        fx.putUnitDouble(c2t("blur"), c2t("#Pxl"), size);
        fx.putUnitDouble(c2t("Nose"), c2t("#Prc"), 0);
        fx.putBoolean(c2t("AntA"), false);
        fx.putBoolean(s2t("layerConceals"), true);
        effects.putObject(c2t("DrSh"), c2t("DrSh"), fx);
    } else if (style === "outer_glow") {
        fx.putEnumerated(c2t("Md  "), c2t("BlnM"), c2t("Scrn"));
        fx.putObject(c2t("Clr "), c2t("RGBC"), rgb);
        fx.putUnitDouble(c2t("Opct"), c2t("#Prc"), opacity);
        fx.putUnitDouble(c2t("Ckmt"), c2t("#Pxl"), 0);
        fx.putUnitDouble(c2t("blur"), c2t("#Pxl"), size);
        fx.putUnitDouble(c2t("Nose"), c2t("#Prc"), 0);
        fx.putUnitDouble(c2t("ShdN"), c2t("#Prc"), 0);
        fx.putBoolean(c2t("AntA"), true);
        effects.putObject(c2t("OrGl"), c2t("OrGl"), fx);
    } else if (style === "stroke") {
        fx.putEnumerated(s2t("style"), s2t("frameStyle"), s2t("outsetFrame"));
        fx.putEnumerated(s2t("paintType"), s2t("frameFill"), s2t("solidColor"));
        fx.putEnumerated(c2t("Md  "), c2t("BlnM"), c2t("Nrml"));
        fx.putUnitDouble(c2t("Opct"), c2t("#Prc"), opacity);
        fx.putUnitDouble(c2t("Sz  "), c2t("#Pxl"), size);
        fx.putObject(c2t("Clr "), c2t("RGBC"), rgb);
        fx.putBoolean(s2t("overprint"), false);
        effects.putObject(s2t("frameFX"), s2t("frameFX"), fx);
    } else {
        fx.putEnumerated(c2t("bvlS"), c2t("BESL"), c2t("InrB"));
        fx.putEnumerated(c2t("bvlT"), c2t("BSLT"), c2t("SfBl"));
        fx.putEnumerated(c2t("bvlD"), c2t("BESD"), c2t("In  "));
        fx.putUnitDouble(c2t("srg "), c2t("#Prc"), 100);
        fx.putUnitDouble(c2t("blur"), c2t("#Pxl"), size);
        fx.putUnitDouble(c2t("Sftn"), c2t("#Pxl"), 0);
        fx.putUnitDouble(c2t("lagl"), c2t("#Ang"), angle);
        fx.putUnitDouble(c2t("Lald"), c2t("#Ang"), 30);
        var hi = new ActionDescriptor();
        hi.putDouble(c2t("Rd  "), 255);
        hi.putDouble(c2t("Grn "), 255);
        hi.putDouble(c2t("Bl  "), 255);
        fx.putEnumerated(c2t("hglM"), c2t("BlnM"), c2t("Scrn"));
        fx.putObject(c2t("hglC"), c2t("RGBC"), hi);
        fx.putUnitDouble(c2t("hglO"), c2t("#Prc"), 75);
        fx.putEnumerated(c2t("sdwM"), c2t("BlnM"), c2t("Mltp"));
        fx.putObject(c2t("sdwC"), c2t("RGBC"), rgb);
        fx.putUnitDouble(c2t("sdwO"), c2t("#Prc"), opacity);
        effects.putObject(c2t("ebbl"), c2t("ebbl"), fx);
    }

    var desc = new ActionDescriptor();
    var ref = new ActionReference();
    ref.putProperty(c2t("Prpr"), c2t("Lefx"));
    ref.putEnumerated(c2t("Lyr "), c2t("Ordn"), c2t("Trgt"));
    desc.putReference(c2t("null"), ref);
    desc.putObject(c2t("T   "), c2t("Lefx"), effects);
    executeAction(c2t("setd"), desc, DialogModes.NO);

    return { ok: true, summary: "Layer style " + style + " applied",
        details: { style: style, layer_name: doc.activeLayer.name }, next_suggested_tool: "preview" };
}
