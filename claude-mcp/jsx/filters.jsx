// Filters on the active layer. Ported from alisaitteke/photoshop-mcp src/tools/filter-tools.ts.

// Rasterizes text / smart-object layers, then requires a normal (raster) layer.
function _filters_prepLayer() {
    var layer = __mcp_requireDoc().activeLayer;
    var was = false;
    if (layer.kind === LayerKind.TEXT || layer.kind === LayerKind.SMARTOBJECT) {
        layer.rasterize(RasterizeType.ENTIRELAYER);
        was = true;
    }
    if (layer.kind !== LayerKind.NORMAL) {
        throw new Error("Can only apply filters to normal (raster) layers. Layer kind: " + layer.kind);
    }
    return { layer: layer, wasRasterized: was };
}

// No auto-rasterize: returns an {ok:false} envelope for layers the filter cannot take.
function _filters_requireFilterable(layer) {
    if (layer.isBackgroundLayer) {
        return { ok: false, code: "background_layer",
            message: "Cannot apply filters to the Background layer - convert to a normal layer first (rasterize_layer).",
            suggested_next_tool: "rasterize_layer" };
    }
    if (layer.kind === LayerKind.TEXT || layer.kind === LayerKind.SMARTOBJECT) {
        return { ok: false, code: "layer_not_raster",
            message: "Cannot apply filters to text or Smart Object layers - rasterize first (rasterize_layer).",
            suggested_next_tool: "rasterize_layer" };
    }
    if (layer.kind !== LayerKind.NORMAL) {
        return { ok: false, code: "layer_not_raster",
            message: "Can only apply filters to normal (raster) layers. Layer kind: " + layer.kind + ". Rasterize first (rasterize_layer).",
            suggested_next_tool: "rasterize_layer" };
    }
    return null;
}

function _filters_num(v, name, min, max) {
    if (typeof v !== "number" || !isFinite(v) || v < min || v > max) {
        throw new Error(name + " must be a number between " + min + " and " + max);
    }
    return v;
}

/**
 * @tool apply_gaussian_blur
 * @desc Apply Gaussian Blur filter to the active layer. Text and Smart Objects are rasterized first.
 * @param radius number Blur radius in pixels (0.1-250)
 * @history Gaussian Blur
 */
function apply_gaussian_blur(a) {
    var radius = _filters_num(a.radius, "radius", 0.1, 250);
    var p = _filters_prepLayer();
    p.layer.applyGaussianBlur(radius);
    return { ok: true, summary: "Gaussian Blur applied with radius " + radius + "px", filter: "Gaussian Blur",
        radius: radius, wasRasterized: p.wasRasterized, context: getContextInfo() };
}

/**
 * @tool apply_sharpen
 * @desc Apply Unsharp Mask to the active raster layer (amount, radius, threshold). This is a pixel filter on one layer, not a web-export sharpen pass.
 * Use when: sharpening one layer in the open document.
 * Do NOT use when: preparing a file for the web - use recipe_prepare_for_web.
 * Do NOT use when: you want edge extraction for an overlay sharpen - use apply_high_pass.
 * Returns: the amount, radius, and threshold applied.
 * Preconditions: active document and a normal raster layer. Text and Smart Objects are rasterized first, which drops live type and smart-object edits. Side effects: changes pixels in one history step. Reversible with undo.
 * @param amount number Sharpening amount in percent (1-500)
 * @param radius number Radius in pixels (0.1-250)
 * @param threshold number? Threshold levels (0-255, default 0)
 * @history Unsharp Mask
 */
function apply_sharpen(a) {
    var amount = _filters_num(a.amount, "amount", 1, 500);
    var radius = _filters_num(a.radius, "radius", 0.1, 250);
    var threshold = a.threshold === undefined || a.threshold === null ? 0 : _filters_num(a.threshold, "threshold", 0, 255);
    var p = _filters_prepLayer();
    p.layer.applyUnSharpMask(amount, radius, threshold);
    return { ok: true, summary: "Unsharp Mask applied: amount " + amount + "%, radius " + radius + "px, threshold " + threshold,
        filter: "Unsharp Mask", amount: amount, radius: radius, threshold: threshold };
}

/**
 * @tool apply_noise
 * @desc Apply Add Noise to the active raster layer (amount percent, UNIFORM or GAUSSIAN, optional monochromatic).
 * Use when: grain or noise on one raster layer.
 * Do NOT use when: the goal is blur or sharpen - use apply_gaussian_blur or apply_sharpen.
 * Returns: the amount, distribution, and monochromatic flag applied.
 * Preconditions: active document and a normal raster layer. Text and Smart Objects are rasterized first. Side effects: destructive pixels, one history step. A second call adds more noise. Reversible with undo.
 * @param amount number Noise amount in percent (0.1-400)
 * @param distribution string? UNIFORM or GAUSSIAN (default UNIFORM)
 * @param monochromatic boolean? Apply monochromatic noise (default false)
 * @history Add Noise
 */
function apply_noise(a) {
    var amount = _filters_num(a.amount, "amount", 0.1, 400);
    var dist = a.distribution || "UNIFORM";
    if (dist !== "UNIFORM" && dist !== "GAUSSIAN") throw new Error("distribution must be UNIFORM or GAUSSIAN");
    var mono = a.monochromatic === true;
    var p = _filters_prepLayer();
    p.layer.applyAddNoise(amount, NoiseDistribution[dist], mono);
    return { ok: true, summary: "Add Noise applied: " + amount + "% (" + dist + (mono ? ", monochromatic" : "") + ")",
        filter: "Add Noise", amount: amount, distribution: dist, monochromatic: mono };
}

/**
 * @tool apply_motion_blur
 * @desc Apply Motion Blur to the active raster layer (angle in degrees, distance in pixels).
 * Use when: directional streak blur on one layer.
 * Do NOT use when: a round blur is enough - use apply_gaussian_blur.
 * Do NOT use when: blur should keep edges - use apply_smart_blur.
 * Returns: the angle and radius applied.
 * Preconditions: active document and a normal raster layer. Text and Smart Objects are rasterized first. Side effects: destructive pixels, one history step. Reversible with undo.
 * @param angle number Blur angle in degrees (-360 to 360)
 * @param radius number Blur distance in pixels (1-999)
 * @history Motion Blur
 */
function apply_motion_blur(a) {
    var angle = _filters_num(a.angle, "angle", -360, 360);
    var radius = _filters_num(a.radius, "radius", 1, 999);
    var p = _filters_prepLayer();
    p.layer.applyMotionBlur(angle, radius);
    return { ok: true, summary: "Motion Blur applied: angle " + angle + " deg, radius " + radius + "px",
        filter: "Motion Blur", angle: angle, radius: radius };
}

/**
 * @tool apply_high_pass
 * @desc Apply the High Pass filter to the active raster layer - edge/detail extraction for sharpening workflows or frequency separation prep.
 * Users often say: high pass filter, sharpen edges, extract details, frequency separation high layer.
 * Use when: sharpening via overlay blend, detail extraction, or prepping a high-frequency layer.
 * Do NOT use on text, Smart Objects, or the Background layer - rasterize or convert first (rasterize_layer).
 * Returns: { ok, summary, details: { filter, radius, context } }.
 * Preconditions: active document; normal (raster) layer selected. Side effects: one history step.
 * @param radius number Edge retention radius in pixels (0.1-250)
 */
function apply_high_pass(a) {
    var radius = _filters_num(a.radius, "radius", 0.1, 250);
    var layer = __mcp_requireDoc().activeLayer;
    var err = _filters_requireFilterable(layer);
    if (err) return err;
    try {
        var desc = new ActionDescriptor();
        desc.putUnitDouble(c2t("Rds "), c2t("#Pxl"), radius);
        executeAction(s2t("highPass"), desc, DialogModes.NO);
    } catch (e) {
        return { ok: false, code: "filter_failed",
            message: "High Pass filter failed: " + e.message + ". If the layer is text or a Smart Object, rasterize first (rasterize_layer).",
            suggested_next_tool: "rasterize_layer" };
    }
    return { ok: true, summary: "High Pass filter applied (radius " + radius + "px)",
        details: { filter: "High Pass", radius: radius, context: getContextInfo() }, next_suggested_tool: "preview" };
}

/**
 * @tool apply_smart_blur
 * @desc Apply the Smart Blur filter to the active raster layer - edge-preserving blur for smoothing skin or simplifying backgrounds.
 * Users often say: smart blur, edge-preserving blur, smooth skin blur, blur but keep edges.
 * Use when: subtle smoothing that respects edges (portraits, product cleanup).
 * Do NOT use on text, Smart Objects, or the Background layer - rasterize first (rasterize_layer).
 * Do NOT use when: uniform blur is enough - use apply_gaussian_blur.
 * Returns: { ok, summary, details: { filter, radius, threshold, mode, quality, context } }.
 * Preconditions: active document; normal (raster) layer selected. Side effects: one history step.
 * @param radius number Blur radius (0.1-100)
 * @param threshold number Blur threshold - higher values restrict blur to stronger edges (0.1-100)
 * @param mode string? NORMAL, EDGEONLY or OVERLAYEDGE (default NORMAL)
 * @param quality string? LOW, MEDIUM or HIGH (default MEDIUM)
 */
function apply_smart_blur(a) {
    var radius = _filters_num(a.radius, "radius", 0.1, 100);
    var threshold = _filters_num(a.threshold, "threshold", 0.1, 100);
    var mode = (a.mode === "EDGEONLY" || a.mode === "OVERLAYEDGE") ? a.mode : "NORMAL";
    var quality = (a.quality === "LOW" || a.quality === "HIGH") ? a.quality : "MEDIUM";
    var layer = __mcp_requireDoc().activeLayer;
    var err = _filters_requireFilterable(layer);
    if (err) return err;
    try {
        layer.applySmartBlur(radius, threshold, SmartBlurQuality[quality], SmartBlurMode[mode]);
    } catch (e) {
        return { ok: false, code: "filter_failed",
            message: "Smart Blur filter failed: " + e.message + ". If the layer is text or a Smart Object, rasterize first (rasterize_layer).",
            suggested_next_tool: "rasterize_layer" };
    }
    return { ok: true, summary: "Smart Blur applied (radius " + radius + "px, threshold " + threshold + ")",
        details: { filter: "Smart Blur", radius: radius, threshold: threshold, mode: mode, quality: quality,
            context: getContextInfo() }, next_suggested_tool: "preview" };
}
