// Color adjustment layers (LUT, vibrance, exposure, photo filter, gradient map).
// Ported from alisaitteke/photoshop-mcp src/tools/color-adjustment-tools.ts.

// Out-of-range values are clamped, as in the original.
function _color_adjustments_clamp(v, min, max, fallback) {
    var n = (typeof v === "number" && isFinite(v)) ? v : fallback;
    return Math.max(min, Math.min(max, n));
}

// Makes an adjustment layer of class typeId with settings desc; returns the new layer's name.
function _color_adjustments_make(typeId, settings) {
    __mcp_requireDoc();
    var desc = new ActionDescriptor();
    var ref = new ActionReference();
    ref.putClass(s2t("adjustmentLayer"));
    desc.putReference(s2t("null"), ref);
    var using = new ActionDescriptor();
    using.putObject(s2t("type"), s2t(typeId), settings);
    desc.putObject(s2t("using"), s2t("adjustmentLayer"), using);
    executeAction(s2t("make"), desc, DialogModes.NO);
    return app.activeDocument.activeLayer.name;
}

/**
 * @tool apply_lut
 * @desc Apply a Color Lookup (3D LUT) adjustment layer for cinematic color grading. Accepts a built-in LUT name (e.g. "Crisp_Warm.look", "Moonlight.3DL", "Candlelight.CUBE") or an absolute path to a .cube/.3dl/.look file. Not available on Photoshop 2021 (22.x) and older: returns version_unsupported without changing the document.
 * Users often say: cinematic grade, film look, teal and orange, apply LUT.
 * Use when: stylistic non-destructive color grade in one step.
 * Do NOT use when: basic tonal fixes - use adjust_curves or auto_levels.
 * Returns: { ok, summary, details: { layer_name, lut, lut_source } }.
 * Preconditions: active document. Side effects: adds a Color Lookup adjustment layer.
 * @param lut string Built-in LUT file name (e.g. "Crisp_Warm.3dl") or absolute path to a .cube/.3dl/.look file
 */
function apply_lut(a) {
    var lut = typeof a.lut === "string" ? a.lut.replace(/^\s+|\s+$/g, "") : "";
    if (!lut) throw new Error("lut parameter is required");
    // Tested on 22.0: every scripted descriptor gives a Color Lookup layer with no effect, or
    // "ICC profile is invalid" (the layer needs the profile Photoshop builds only in its UI).
    if (parseInt(app.version, 10) < 23) {
        return { ok: false, code: "version_unsupported",
            message: "Photoshop " + app.version + " cannot apply a LUT from a script (Color Lookup needs a profile only its dialog builds). Add the Color Lookup layer by hand, or use apply_gradient_map / recipe_apply_color_grade.",
            suggested_next_tool: "recipe_apply_color_grade" };
    }
    var f = new File(lut);
    var isFile = f.exists;
    var look = new ActionDescriptor();
    look.putEnumerated(s2t("lookupType"), s2t("colorLookupType"), s2t("3DLUT"));
    if (isFile) look.putPath(s2t("LUT3DFileName"), f);
    else look.putString(s2t("LUT3DFileName"), lut); // built-in LUT name
    var name = _color_adjustments_make("colorLookup", look);
    return { ok: true, summary: "Color Lookup adjustment layer created (" + lut + ")",
        details: { created: true, layer_name: name, lut: lut, lut_source: isFile ? "file" : "builtin" },
        next_suggested_tool: "preview" };
}

/**
 * @tool adjust_vibrance
 * @desc Create a Vibrance adjustment layer. Vibrance boosts muted colors while protecting skin tones.
 * Users often say: make colors pop (safely), boost saturation without clown look.
 * Returns: { ok, summary, details: { layer_name, vibrance, saturation } }.
 * Preconditions: active document. Side effects: adds a Vibrance adjustment layer.
 * @param vibrance number? Vibrance (-100 to 100, default 40)
 * @param saturation number? Saturation (-100 to 100, default 0)
 */
function adjust_vibrance(a) {
    var vib = Math.round(_color_adjustments_clamp(a.vibrance, -100, 100, 40));
    var sat = Math.round(_color_adjustments_clamp(a.saturation, -100, 100, 0));
    var d = new ActionDescriptor();
    d.putInteger(s2t("vibrance"), vib);
    d.putInteger(s2t("saturation"), sat);
    var name = _color_adjustments_make("vibrance", d);
    return { ok: true, summary: "Vibrance adjustment layer created (vibrance " + vib + ", saturation " + sat + ")",
        details: { created: true, layer_name: name, vibrance: vib, saturation: sat }, next_suggested_tool: "preview" };
}

/**
 * @tool adjust_exposure
 * @desc Create an Exposure adjustment layer (stops, offset, gamma correction).
 * Users often say: fix underexposed photo, brighten by a stop, gamma fix.
 * Returns: { ok, summary, details: { layer_name, exposure, offset, gamma } }.
 * Preconditions: active document. Side effects: adds an Exposure adjustment layer.
 * @param exposure number? Exposure in stops (-20 to 20, default 0.5)
 * @param offset number? Offset (-0.5 to 0.5, default 0)
 * @param gamma number? Gamma correction (0.01 to 9.99, default 1)
 */
function adjust_exposure(a) {
    var exposure = _color_adjustments_clamp(a.exposure, -20, 20, 0.5);
    var offset = _color_adjustments_clamp(a.offset, -0.5, 0.5, 0);
    var gamma = _color_adjustments_clamp(a.gamma, 0.01, 9.99, 1);
    var d = new ActionDescriptor();
    d.putEnumerated(s2t("presetKind"), s2t("presetKindType"), s2t("presetKindCustom"));
    d.putDouble(s2t("exposure"), exposure);
    d.putDouble(s2t("offset"), offset);
    d.putDouble(s2t("gammaCorrection"), gamma);
    var name = _color_adjustments_make("exposure", d);
    return { ok: true, summary: "Exposure adjustment layer created (" + exposure + " stops)",
        details: { created: true, layer_name: name, exposure: exposure, offset: offset, gamma: gamma },
        next_suggested_tool: "preview" };
}

/**
 * @tool apply_photo_filter
 * @desc Create a Photo Filter adjustment layer (warming/cooling/custom tint with density control).
 * Users often say: warm it up, cool it down, add a tint, golden hour look.
 * Returns: { ok, summary, details: { layer_name, color, density } }.
 * Preconditions: active document. Side effects: adds a Photo Filter adjustment layer.
 * @param red number? Filter color red (0-255, default 236; warming)
 * @param green number? Filter color green (0-255, default 138; warming)
 * @param blue number? Filter color blue (0-255, default 0; warming)
 * @param density number? Filter density percent (0-100, default 25)
 * @param preserve_luminosity boolean? Preserve luminosity (default true)
 */
function apply_photo_filter(a) {
    var r = _color_adjustments_clamp(a.red, 0, 255, 236);
    var g = _color_adjustments_clamp(a.green, 0, 255, 138);
    var b = _color_adjustments_clamp(a.blue, 0, 255, 0);
    var density = _color_adjustments_clamp(a.density, 0, 100, 25);
    var preserve = a.preserve_luminosity !== false;
    var rgb = new ActionDescriptor();
    rgb.putDouble(c2t("Rd  "), r);
    rgb.putDouble(c2t("Grn "), g);
    rgb.putDouble(c2t("Bl  "), b);
    var f = new ActionDescriptor();
    f.putEnumerated(s2t("type"), s2t("photoFilterType"), s2t("photoFilterColor"));
    f.putObject(c2t("Clr "), c2t("RGBC"), rgb);
    f.putUnitDouble(c2t("Dns "), c2t("#Prc"), density);
    f.putBoolean(s2t("preserveLuminosity"), preserve);
    var name = _color_adjustments_make("photoFilter", f);
    return { ok: true, summary: "Photo Filter adjustment layer created (density " + density + "%)",
        details: { created: true, layer_name: name, color: { red: r, green: g, blue: b }, density: density },
        next_suggested_tool: "preview" };
}

function _color_adjustments_grayStop(location, gray) {
    var stop = new ActionDescriptor();
    var g = new ActionDescriptor();
    g.putDouble(c2t("Gry "), gray);
    stop.putObject(c2t("Clr "), c2t("Grsc"), g);
    stop.putEnumerated(c2t("Type"), c2t("Clry"), c2t("UsrS"));
    stop.putInteger(c2t("Lctn"), location);
    stop.putInteger(c2t("Mdpn"), 50);
    return stop;
}

function _color_adjustments_xferStop(location) {
    var stop = new ActionDescriptor();
    stop.putUnitDouble(c2t("Opct"), c2t("#Prc"), 100);
    stop.putInteger(c2t("Lctn"), location);
    stop.putInteger(c2t("Mdpn"), 50);
    return stop;
}

/**
 * @tool apply_gradient_map
 * @desc Create a Gradient Map adjustment layer (black to white by default) for duotone/B&W tonal remapping.
 * Users often say: duotone look, gradient map B&W, remap tones.
 * Returns: { ok, summary, details: { layer_name, reverse } }.
 * Preconditions: active document. Side effects: adds a Gradient Map adjustment layer.
 * @param reverse boolean? Reverse the gradient, white to black (default false)
 */
function apply_gradient_map(a) {
    var reverse = a.reverse === true;
    var grad = new ActionDescriptor();
    grad.putString(c2t("Nm  "), "MCP Gradient Map");
    grad.putEnumerated(c2t("GrdF"), c2t("GrdF"), c2t("CstS"));
    grad.putDouble(c2t("Intr"), 4096);
    var colors = new ActionList();
    // Grsc gray is ink percent: 100 = black, 0 = white.
    colors.putObject(c2t("Clrt"), _color_adjustments_grayStop(reverse ? 4096 : 0, 100));
    colors.putObject(c2t("Clrt"), _color_adjustments_grayStop(reverse ? 0 : 4096, 0));
    grad.putList(c2t("Clrs"), colors);
    var xfer = new ActionList();
    xfer.putObject(c2t("TrnS"), _color_adjustments_xferStop(0));
    xfer.putObject(c2t("TrnS"), _color_adjustments_xferStop(4096));
    grad.putList(c2t("Trns"), xfer);
    var gm = new ActionDescriptor();
    gm.putObject(c2t("Grad"), c2t("Grdn"), grad);
    var name = _color_adjustments_make("gradientMapClass", gm);
    return { ok: true, summary: "Gradient Map adjustment layer created" + (reverse ? " (reversed)" : ""),
        details: { created: true, layer_name: name, reverse: reverse }, next_suggested_tool: "preview" };
}
