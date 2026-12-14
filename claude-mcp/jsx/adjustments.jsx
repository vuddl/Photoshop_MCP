// Destructive adjustments and Curves layer. Ported from alisaitteke/photoshop-mcp src/tools/adjustment-tools.ts.

function _adjustments_rasterizeIfNeeded(layer) {
    if (layer.kind === LayerKind.TEXT || layer.kind === LayerKind.SMARTOBJECT) {
        layer.rasterize(RasterizeType.ENTIRELAYER);
    }
}

function _adjustments_num(v, name, min, max) {
    if (typeof v !== "number" || !isFinite(v) || v < min || v > max) {
        throw new Error(name + " must be a number between " + min + " and " + max);
    }
    return v;
}

function _adjustments_hueSat(h, s, l) {
    var desc = new ActionDescriptor();
    desc.putEnumerated(s2t("presetKind"), s2t("presetKindType"), s2t("presetKindCustom"));
    desc.putBoolean(c2t("Clrz"), false);
    var list = new ActionList();
    var adj = new ActionDescriptor();
    adj.putEnumerated(c2t("Chnl"), c2t("Chnl"), c2t("Cmps"));
    adj.putInteger(c2t("H   "), h);
    adj.putInteger(c2t("Strt"), s);
    adj.putInteger(c2t("Lght"), l);
    list.putObject(c2t("Hst2"), adj);
    desc.putList(c2t("Adjs"), list);
    executeAction(c2t("HStr"), desc, DialogModes.NO);
}

/**
 * @tool adjust_brightness_contrast
 * @desc Apply Image > Adjustments > Brightness/Contrast once to the active layer. Values are deltas on pixels, not an adjustment layer.
 * Users often say: fix exposure, add contrast, brighten, darken.
 * Use when: a quick brightness/contrast pass on the current raster layer.
 * Do NOT use when: exposure in stops on an editable layer - use adjust_exposure.
 * Do NOT use when: a non-destructive tonal curve - use adjust_curves.
 * Do NOT use when: automatic black and white points - use auto_levels.
 * Returns: the brightness and contrast values applied.
 * Preconditions: active document and active layer. Text and Smart Objects are rasterized first. Side effects: destructive pixels, one history step. Calling again applies another delta. Reversible with undo.
 * @param brightness number Brightness adjustment (-100 to 100)
 * @param contrast number Contrast adjustment (-100 to 100)
 * @history Brightness/Contrast
 */
function adjust_brightness_contrast(a) {
    var b = _adjustments_num(a.brightness, "brightness", -100, 100);
    var c = _adjustments_num(a.contrast, "contrast", -100, 100);
    var layer = __mcp_requireDoc().activeLayer;
    _adjustments_rasterizeIfNeeded(layer);
    layer.adjustBrightnessContrast(b, c);
    return { ok: true, summary: "Brightness/Contrast adjusted: brightness " + b + ", contrast " + c,
        adjustment: "Brightness/Contrast", brightness: b, contrast: c };
}

/**
 * @tool adjust_hue_saturation
 * @desc Shift hue, saturation, and lightness on the active layer via Image > Adjustments > Hue/Saturation. Values are applied once to pixels, not stored as an adjustment layer.
 * Use when: a direct color shift on the current layer is enough.
 * Do NOT use when: the change must stay editable - use adjust_vibrance or adjust_curves.
 * Do NOT use when: the user wants a cinematic grade - use recipe_apply_color_grade.
 * Returns: the hue, saturation, and lightness that were applied.
 * Preconditions: active document and active layer. Text and Smart Objects are rasterized first, and a non-Normal blend mode is reset to Normal. Side effects: destructive pixel edit, one history step. Reversible with undo.
 * @param hue number Hue shift (-180 to 180)
 * @param saturation number Saturation adjustment (-100 to 100)
 * @param lightness number Lightness adjustment (-100 to 100)
 * @history Hue/Saturation
 */
function adjust_hue_saturation(a) {
    var h = Math.round(_adjustments_num(a.hue, "hue", -180, 180));
    var s = Math.round(_adjustments_num(a.saturation, "saturation", -100, 100));
    var l = Math.round(_adjustments_num(a.lightness, "lightness", -100, 100));
    var layer = __mcp_requireDoc().activeLayer;
    _adjustments_rasterizeIfNeeded(layer);
    if (layer.blendMode !== BlendMode.NORMAL) layer.blendMode = BlendMode.NORMAL;
    try {
        _adjustments_hueSat(h, s, l);
    } catch (e) {
        // older descriptor layout (no channel, Hsrt class)
        var legacy = new ActionDescriptor();
        legacy.putEnumerated(s2t("presetKind"), s2t("presetKindType"), s2t("presetKindCustom"));
        legacy.putBoolean(c2t("Clrz"), false);
        var list = new ActionList();
        var item = new ActionDescriptor();
        item.putInteger(c2t("H   "), h);
        item.putInteger(c2t("Strt"), s);
        item.putInteger(c2t("Lght"), l);
        list.putObject(c2t("Hsrt"), item);
        legacy.putList(c2t("Adjs"), list);
        executeAction(c2t("HStr"), legacy, DialogModes.NO);
    }
    return { ok: true, summary: "Hue/Saturation adjusted: hue " + h + ", saturation " + s + ", lightness " + l,
        adjustment: "Hue/Saturation", hue: h, saturation: s, lightness: l };
}

/**
 * @tool auto_levels
 * @desc Run Auto Levels on the active layer. Photoshop sets the black, white, and gray points; there is no amount parameter.
 * Users often say: fix flat image, auto tone, make it pop (mild).
 * Use when: a one-shot automatic level fix on the current layer.
 * Do NOT use when: only contrast should move - use auto_contrast.
 * Do NOT use when: you want a specific brightness and contrast delta - use adjust_brightness_contrast.
 * Do NOT use when: the correction must stay an editable adjustment layer - use adjust_curves.
 * Returns: confirmation that Auto Levels ran.
 * Preconditions: active document and active layer. Text and Smart Objects are rasterized first. Side effects: destructive pixels, one history step. Reversible with undo.
 * @history Auto Levels
 */
function auto_levels(a) {
    var layer = __mcp_requireDoc().activeLayer;
    _adjustments_rasterizeIfNeeded(layer);
    layer.autoLevels();
    return { ok: true, summary: "Auto Levels applied", adjustment: "Auto Levels" };
}

/**
 * @tool auto_contrast
 * @desc Run Auto Contrast on the active layer. Photoshop picks the contrast; there is no amount parameter.
 * Use when: a one-shot automatic contrast fix on the current layer.
 * Do NOT use when: you need numeric brightness and contrast - use adjust_brightness_contrast.
 * Do NOT use when: black, white, and gray points should move - use auto_levels.
 * Do NOT use when: a non-destructive curve - use adjust_curves.
 * Returns: confirmation that Auto Contrast ran.
 * Preconditions: active document and active layer. Text and Smart Objects are rasterized first. Side effects: destructive pixels, one history step. Reversible with undo.
 * @history Auto Contrast
 */
function auto_contrast(a) {
    var layer = __mcp_requireDoc().activeLayer;
    _adjustments_rasterizeIfNeeded(layer);
    layer.autoContrast();
    return { ok: true, summary: "Auto Contrast applied", adjustment: "Auto Contrast" };
}

/**
 * @tool adjust_curves
 * @desc Create a Curves adjustment layer on the active document.
 * Users often say: make it pop, S-curve, fix flat image, auto tone, improve contrast.
 * Use when: global tonal correction via a non-destructive Curves adjustment layer.
 * Do NOT use when: stylistic cinematic grade - use recipe_apply_color_grade.
 * Returns: { ok, summary, details: { layer_name, preset } }.
 * Preconditions: active document. Side effects: adds Curves adjustment layer.
 * @param preset string? auto_tone (S-curve) or neutral (identity curve) (default auto_tone)
 */
function adjust_curves(a) {
    __mcp_requireDoc();
    var preset = a.preset === "neutral" ? "neutral" : "auto_tone";
    var desc = new ActionDescriptor();
    var ref = new ActionReference();
    ref.putClass(s2t("adjustmentLayer"));
    desc.putReference(s2t("null"), ref);
    var pts = new ActionList();
    var p0 = new ActionDescriptor(), p1 = new ActionDescriptor();
    p0.putDouble(c2t("Hrzn"), preset === "neutral" ? 0 : 12);
    p0.putDouble(c2t("Vrtc"), 0);
    p1.putDouble(c2t("Hrzn"), preset === "neutral" ? 255 : 243);
    p1.putDouble(c2t("Vrtc"), 255);
    pts.putObject(c2t("Pnt "), p0);
    pts.putObject(c2t("Pnt "), p1);
    var pair = new ActionDescriptor();
    pair.putList(c2t("Crv "), pts);
    var chRef = new ActionReference();
    chRef.putEnumerated(c2t("Chnl"), c2t("Chnl"), c2t("Cmps"));
    pair.putReference(c2t("Chnl"), chRef);
    var adjs = new ActionList();
    adjs.putObject(c2t("CrvA"), pair);
    var curves = new ActionDescriptor();
    curves.putList(c2t("Adjs"), adjs);
    var using = new ActionDescriptor();
    using.putObject(s2t("type"), s2t("curves"), curves);
    desc.putObject(s2t("using"), s2t("adjustmentLayer"), using);
    executeAction(s2t("make"), desc, DialogModes.NO);
    var name = app.activeDocument.activeLayer.name;
    return { ok: true, summary: "Curves adjustment layer created (" + preset + ")",
        details: { layer_name: name, preset: preset, created: true }, next_suggested_tool: "preview" };
}

/**
 * @tool desaturate
 * @desc Desaturate the active layer (convert to grayscale). Text and Smart Objects are rasterized first; a non-Normal blend mode is reset to Normal.
 * @history Desaturate
 */
function desaturate(a) {
    var layer = __mcp_requireDoc().activeLayer;
    if (layer.blendMode !== BlendMode.NORMAL) layer.blendMode = BlendMode.NORMAL;
    _adjustments_rasterizeIfNeeded(layer);
    try {
        layer.desaturate();
    } catch (eDom) {
        try {
            executeAction(s2t("desaturate"), undefined, DialogModes.NO);
        } catch (eAction) {
            _adjustments_hueSat(0, -100, 0);
        }
    }
    return { ok: true, summary: "Layer desaturated (converted to grayscale)", adjustment: "Desaturate" };
}

/**
 * @tool invert
 * @desc Invert colors of the active layer. Text and Smart Objects are rasterized first.
 * @history Invert
 */
function invert(a) {
    var layer = __mcp_requireDoc().activeLayer;
    _adjustments_rasterizeIfNeeded(layer);
    layer.invert();
    return { ok: true, summary: "Colors inverted", adjustment: "Invert" };
}
