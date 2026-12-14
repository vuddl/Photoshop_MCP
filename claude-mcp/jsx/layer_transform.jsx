// Layer transform tools ported from src/tools/layer-transform-tools.ts.

function _layer_transform_requireLayer(doc, verb) {
    var layer = doc.activeLayer;
    if (layer.isBackgroundLayer) throw new Error("Cannot " + verb + " background layer");
    return layer;
}

/**
 * @tool fit_layer_to_document
 * @desc Scale the active layer to the document canvas, keeping aspect ratio, and center it. `fillDocument: false` (default) fits inside and may letterbox; `true` covers the canvas and may crop the layer.
 *
 * Use when: a placed layer should match the canvas size.
 * Do NOT use when: you want a specific percent — use scale_layer.
 * Do NOT use when: the document canvas itself should change size — use resize_image or crop_document.
 *
 * Returns: confirmation of the fit.
 * Preconditions: active document and active layer. Side effects: transforms that layer. Does not change document dimensions. Reversible with undo.
 * @param fillDocument boolean? If true, fills entire canvas (may crop). If false, fits within canvas (may have margins). Default false
 * @history Fit Layer to Document
 */
function fit_layer_to_document(a) {
    var doc = __mcp_requireDoc();
    var fill = a.fillDocument === true;
    var layer = _layer_transform_requireLayer(doc, "transform");
    var cw = doc.width.as("px"), ch = doc.height.as("px");
    var b = layer.bounds;
    var left = b[0].as("px"), top = b[1].as("px");
    var lw = b[2].as("px") - left, lh = b[3].as("px") - top;
    if (!(lw > 0) || !(lh > 0)) throw new Error("Layer has no pixels (empty bounding rectangle). Fill the layer before fitting.");
    var wr = cw / lw, hr = ch / lh;
    var factor = fill ? Math.max(wr, hr) : Math.min(wr, hr);
    var pct = factor * 100;
    layer.resize(pct, pct, AnchorPosition.MIDDLECENTER);
    // Resize kept the center, so move the old center onto the canvas center.
    layer.translate(cw / 2 - (left + lw / 2), ch / 2 - (top + lh / 2));
    return { ok: true, summary: "Layer " + (fill ? "filled" : "fitted") + " to document", fitted: true, mode: fill ? "fill" : "fit",
        originalSize: { width: lw, height: lh }, newSize: { width: lw * factor, height: lh * factor },
        scaleFactor: factor, scalePercent: pct, context: getContextInfo() };
}

/**
 * @tool scale_layer
 * @desc Scale the active layer by a percentage (100 leaves the size unchanged). `centerAnchor` true (default) scales from the center; false scales from the top-left.
 *
 * Use when: a numeric percent scale on one layer.
 * Do NOT use when: the layer should fit the canvas automatically — use fit_layer_to_document.
 * Do NOT use when: the document dimensions should change — use resize_image.
 * Do NOT use when: the layer has no pixels yet — fill it first. An empty layer fails with an empty bounding rectangle.
 *
 * Returns: the scale percent applied.
 * Preconditions: active document and active layer. Side effects: transforms that layer, one history step. 100% does not change size; any other percent is not idempotent. Reversible with undo.
 * @param scalePercent number Scale percentage, min 1 (e.g. 50 for 50%, 200 for 200%)
 * @param centerAnchor boolean? Scale from center (true) or top-left (false). Default true
 */
function scale_layer(a) {
    var doc = __mcp_requireDoc();
    var pct = a.scalePercent;
    if (typeof pct !== "number" || !isFinite(pct) || pct < 1) throw new Error("scalePercent must be a number >= 1");
    var layer = _layer_transform_requireLayer(doc, "transform");
    var b = null;
    try { b = layer.bounds; } catch (e) {}
    if (b && (!(b[2].as("px") - b[0].as("px") > 0) || !(b[3].as("px") - b[1].as("px") > 0))) {
        throw new Error("Layer has no pixels (empty bounding rectangle). Fill the layer before scaling.");
    }
    layer.resize(pct, pct, a.centerAnchor === false ? AnchorPosition.TOPLEFT : AnchorPosition.MIDDLECENTER);
    return { ok: true, summary: "Layer scaled to " + pct + "%", scaled: true, percent: pct };
}

/**
 * @tool move_layer
 * @desc Move the active layer by specified offset
 * @param deltaX number Horizontal offset in pixels (can be negative)
 * @param deltaY number Vertical offset in pixels (can be negative)
 */
function move_layer(a) {
    var doc = __mcp_requireDoc();
    if (typeof a.deltaX !== "number" || typeof a.deltaY !== "number") throw new Error("deltaX and deltaY must be numbers");
    var layer = _layer_transform_requireLayer(doc, "move");
    layer.translate(a.deltaX, a.deltaY);
    return { ok: true, summary: "Layer moved by (" + a.deltaX + ", " + a.deltaY + ")px", moved: true, deltaX: a.deltaX, deltaY: a.deltaY };
}

/**
 * @tool rotate_layer
 * @desc Rotate the active layer by `degrees` (positive is clockwise) around its center. The document canvas does not rotate.
 *
 * Use when: one layer needs a rotation.
 * Do NOT use when: the layer should scale or move in pixels — use scale_layer or move_layer.
 * Do NOT use when: the whole canvas orientation should change — this tool does not rotate the document.
 *
 * Returns: the degrees applied.
 * Preconditions: active document and active layer. Side effects: transforms that layer, one history step. A second call adds another rotation. Reversible with undo.
 * @param degrees number Rotation angle in degrees (positive = clockwise, negative = counter-clockwise)
 */
function rotate_layer(a) {
    var doc = __mcp_requireDoc();
    if (typeof a.degrees !== "number" || !isFinite(a.degrees)) throw new Error("degrees must be a number");
    var layer = _layer_transform_requireLayer(doc, "rotate");
    layer.rotate(a.degrees, AnchorPosition.MIDDLECENTER);
    return { ok: true, summary: "Layer rotated " + a.degrees + " degrees", rotated: true, degrees: a.degrees };
}
