// Selection and layer-mask tools (ported from selection-tools.ts and its ExtendScript snippets).

function _selection_has() {
    var ref = new ActionReference();
    ref.putProperty(s2t("property"), s2t("selection"));
    ref.putEnumerated(c2t("Dcmn"), c2t("Ordn"), c2t("Trgt"));
    return executeActionGet(ref).hasKey(s2t("selection"));
}

function _selection_require() {
    if (!_selection_has()) throw new Error("selection_required: Active pixel selection required (use select_rectangle first)");
}

function _selection_bounds(doc) {
    try {
        var b = doc.selection.bounds;
        var l = b[0].as("px"), t = b[1].as("px"), r = b[2].as("px"), btm = b[3].as("px");
        return { left: l, top: t, right: r, bottom: btm, width: r - l, height: btm - t };
    } catch (e) {
        return null;
    }
}

function _selection_num(a, key) {
    if (typeof a[key] !== "number" || !isFinite(a[key])) throw new Error(key + " must be a number");
    return a[key];
}

function _selection_pixels(a) {
    if (typeof a.pixels !== "number" || !isFinite(a.pixels)) throw new Error("pixels must be a finite number >= 1");
    return Math.max(1, Math.round(a.pixels));
}

// Expn / Cntc / Fthr through Action Manager, DOM fallback.
function _selection_modify(charId, domName, a, verb) {
    var px = _selection_pixels(a);
    var doc = __mcp_requireDoc();
    _selection_require();
    try {
        var desc = new ActionDescriptor();
        desc.putUnitDouble(c2t(charId === "Fthr" ? "Rds " : "By  "), c2t("#Pxl"), px);
        executeAction(c2t(charId), desc, DialogModes.NO);
    } catch (e) {
        doc.selection[domName](new UnitValue(px, "px"));
    }
    var r = { ok: true, summary: "Selection " + verb + " by " + px + "px", has_selection: true, pixels: px, operation: domName, context: getContextInfo() };
    var b = _selection_bounds(doc);
    if (b) r.bounds = b;
    return r;
}

function _selection_hasLayerMask() {
    var ref = new ActionReference();
    var args = new ActionDescriptor();
    ref.putProperty(c2t("Prpr"), c2t("UsrM"));
    ref.putEnumerated(c2t("Lyr "), c2t("Ordn"), c2t("Trgt"));
    args.putReference(c2t("null"), ref);
    try {
        return executeAction(c2t("getd"), args, DialogModes.NO).hasKey(c2t("UsrM"));
    } catch (e) {
        return false;
    }
}

/**
 * @tool get_selection_bounds
 * @desc Read the active pixel selection bounds in document pixels (read-only).
 *
 * Use when: verifying selection exists and its size/position before mask, fill, or recipe steps.
 * Do NOT use when: creating or modifying a selection — use select_rectangle or select_subject.
 *
 * Returns: JSON { ok, summary, has_selection, bounds?, context, next_suggested_tool }.
 * Preconditions: active document. Side effects: none.
 */
function get_selection_bounds(a) {
    var doc = __mcp_requireDoc();
    var has = _selection_has();
    var r = { ok: true, summary: has ? "Active pixel selection present" : "No active pixel selection", has_selection: has,
        context: getContextInfo(), next_suggested_tool: has ? "preview" : "select_rectangle" };
    if (has) {
        var b = _selection_bounds(doc);
        if (!b) throw new Error("Failed to read selection bounds");
        r.bounds = b;
    }
    return r;
}

/**
 * @tool select_ellipse
 * @desc Create an elliptical pixel selection from a bounding box (anti-aliased).
 *
 * Use when: circular or oval masks, vignettes, or radial edits inside a region.
 * Do NOT use when: a rectangular region is enough — use select_rectangle.
 *
 * Returns: JSON { ok, summary, shape, bounds?, context }.
 * Preconditions: active document; right > left and bottom > top. Side effects: replaces current selection.
 * @param left number Left edge of bounding box in pixels
 * @param top number Top edge of bounding box in pixels
 * @param right number Right edge of bounding box in pixels
 * @param bottom number Bottom edge of bounding box in pixels
 */
function select_ellipse(a) {
    var l = _selection_num(a, "left"), t = _selection_num(a, "top"), r = _selection_num(a, "right"), b = _selection_num(a, "bottom");
    if (r <= l || b <= t) throw new Error("Invalid ellipse bounds: right must be greater than left and bottom greater than top");
    var doc = __mcp_requireDoc();
    var desc = new ActionDescriptor();
    var ref = new ActionReference();
    ref.putProperty(c2t("Chnl"), c2t("fsel"));
    desc.putReference(c2t("null"), ref);
    var e = new ActionDescriptor();
    e.putUnitDouble(c2t("Top "), c2t("#Pxl"), t);
    e.putUnitDouble(c2t("Left"), c2t("#Pxl"), l);
    e.putUnitDouble(c2t("Btom"), c2t("#Pxl"), b);
    e.putUnitDouble(c2t("Rght"), c2t("#Pxl"), r);
    desc.putObject(c2t("T   "), c2t("Elps"), e);
    desc.putBoolean(c2t("AntA"), true);
    executeAction(c2t("setd"), desc, DialogModes.NO);
    var res = { ok: true, summary: "Elliptical selection created", has_selection: true, shape: "ellipse", context: getContextInfo() };
    var bb = _selection_bounds(doc);
    if (bb) res.bounds = bb;
    return res;
}

/**
 * @tool expand_selection
 * @desc Expand the active pixel selection outward by a pixel amount.
 *
 * Use when: growing a tight subject selection or adding padding before feather/fill.
 * Do NOT use when: no selection exists — create one first.
 *
 * Returns: JSON { ok, summary, pixels, bounds?, context }.
 * Preconditions: active document and active pixel selection. Side effects: modifies selection.
 * @param pixels number Pixels to expand by (minimum 1)
 */
function expand_selection(a) { return _selection_modify("Expn", "expand", a, "expanded"); }

/**
 * @tool contract_selection
 * @desc Contract (shrink) the active pixel selection inward by a pixel amount.
 *
 * Use when: tightening a loose selection or trimming halo after expand.
 * Do NOT use when: no selection exists — create one first.
 *
 * Returns: JSON { ok, summary, pixels, bounds?, context }.
 * Preconditions: active document and active pixel selection. Side effects: modifies selection.
 * @param pixels number Pixels to contract by (minimum 1)
 */
function contract_selection(a) { return _selection_modify("Cntc", "contract", a, "contracted"); }

/**
 * @tool feather_selection
 * @desc Feather (soften) the edges of the active pixel selection.
 *
 * Use when: soft transitions before fill, mask, or delete operations.
 * Do NOT use when: a hard edge is required or no selection exists.
 *
 * Returns: JSON { ok, summary, pixels, bounds?, context }.
 * Preconditions: active document and active pixel selection. Side effects: modifies selection edges.
 * @param pixels number Feather radius in pixels (minimum 1)
 */
function feather_selection(a) { return _selection_modify("Fthr", "feather", a, "feathered"); }

/**
 * @tool save_selection
 * @desc Save the active pixel selection to a new alpha channel.
 *
 * Use when: preserving a selection for later reload or batch workflows.
 * Do NOT use when: no selection exists — create one first.
 *
 * Returns: JSON { ok, summary, channel_name, context }.
 * Preconditions: active document and active pixel selection. Side effects: adds alpha channel.
 * @param channel_name string? Name for the new alpha channel (auto-generated if omitted)
 * @history Save Selection
 */
function save_selection(a) {
    var doc = __mcp_requireDoc();
    _selection_require();
    var name = (typeof a.channel_name === "string" && a.channel_name.length > 0) ? a.channel_name : "MCP Selection " + new Date().getTime();
    var chan = doc.channels.add();
    chan.name = name;
    chan.kind = ChannelType.SELECTEDAREA;
    try {
        doc.selection.store(chan);
    } catch (e) {
        doc.selection.store(chan, SelectionType.REPLACE);
    }
    return { ok: true, summary: 'Selection saved to channel "' + chan.name + '"', channel_name: chan.name, context: getContextInfo() };
}

/**
 * @tool select_rectangle
 * @desc Create a rectangular pixel selection from corner coordinates.
 *
 * Use when: masking, cropping a region, or preparing for layer mask.
 * Do NOT use when: subject isolation is needed — use recipe_remove_background.
 *
 * Returns: selection bounds [left, top, right, bottom] and the resulting selection_bounds.
 * Preconditions: active document. Side effects: replaces, adds, subtracts, or intersects the current selection.
 * @param left number Left edge in pixels
 * @param top number Top edge in pixels
 * @param right number Right edge in pixels
 * @param bottom number Bottom edge in pixels
 * @param mode string? How this rectangle combines with the current selection: replace, add, subtract, intersect (default replace)
 */
function select_rectangle(a) {
    var l = _selection_num(a, "left"), t = _selection_num(a, "top"), r = _selection_num(a, "right"), b = _selection_num(a, "bottom");
    var mode = a.mode === undefined ? "replace" : a.mode;
    var types = { add: "EXTEND", subtract: "DIMINISH", intersect: "INTERSECT" };
    if (mode !== "replace" && !types.hasOwnProperty(mode)) throw new Error("mode must be one of replace, add, subtract, intersect");
    var doc = __mcp_requireDoc();
    if (mode === "replace") {
        var desc = new ActionDescriptor();
        var ref = new ActionReference();
        ref.putProperty(c2t("Chnl"), c2t("fsel"));
        desc.putReference(c2t("null"), ref);
        var rect = new ActionDescriptor();
        rect.putUnitDouble(c2t("Top "), c2t("#Pxl"), t);
        rect.putUnitDouble(c2t("Left"), c2t("#Pxl"), l);
        rect.putUnitDouble(c2t("Btom"), c2t("#Pxl"), b);
        rect.putUnitDouble(c2t("Rght"), c2t("#Pxl"), r);
        desc.putObject(c2t("T   "), c2t("Rctn"), rect);
        desc.putBoolean(c2t("AntA"), true);
        executeAction(c2t("setd"), desc, DialogModes.NO);
    } else {
        doc.selection.select([[l, t], [r, t], [r, b], [l, b]], SelectionType[types[mode]], 0, true);
    }
    var res = { ok: true, summary: "Rectangular selection created: (" + l + ", " + t + ") to (" + r + ", " + b + ")",
        selection: "rectangle", mode: mode, bounds: [l, t, r, b] };
    var bb = _selection_bounds(doc);
    if (bb) res.selection_bounds = bb;
    return res;
}

/**
 * @tool select_all
 * @desc Select every pixel of the active document. Does not change layer pixels.
 *
 * Use when: the next fill, mask, or filter should cover the whole canvas.
 * Do NOT use when: only a region is needed — use select_rectangle or select_subject.
 * Do NOT use when: the selection should be cleared — use deselect.
 *
 * Returns: confirmation that the document is selected.
 * Preconditions: active document. Side effects: replaces the current selection. Idempotent. Reversible with undo.
 */
function select_all(a) {
    __mcp_requireDoc().selection.selectAll();
    return { ok: true, summary: "All selected", selection: "all" };
}

/**
 * @tool deselect
 * @desc Clear the current pixel selection. Pixels are unchanged.
 *
 * Use when: a selection should be cleared before the next edit.
 * Do NOT use when: you want the inverse region selected — use invert_selection.
 * Do NOT use when: you want every pixel selected — use select_all.
 *
 * Returns: confirmation that the selection was cleared.
 * Preconditions: active document. Safe when nothing is selected. Side effects: selection only. Idempotent. Reversible with undo if a selection existed.
 */
function deselect(a) {
    __mcp_requireDoc().selection.deselect();
    return { ok: true, summary: "Selection cleared", deselected: true };
}

/**
 * @tool invert_selection
 * @desc Invert the current pixel selection: selected pixels become unselected and the rest become selected. Layer pixels are unchanged.
 *
 * Use when: a selection exists and the user wants the opposite region.
 * Do NOT use when: no selection exists — create one with select_rectangle or select_all.
 * Do NOT use when: the layer colors should invert — use invert.
 *
 * Returns: confirmation that the selection was inverted.
 * Preconditions: active document and an existing selection. Side effects: selection only. Calling twice restores the original selection. Reversible with undo.
 */
function invert_selection(a) {
    __mcp_requireDoc().selection.invert();
    return { ok: true, summary: "Selection inverted", inverted: true };
}

/**
 * @tool create_layer_mask
 * @desc Create a layer mask on the active layer from the current selection (reveal selection).
 *
 * Users often say: mask this, hide the background, non-destructive cutout (after selection).
 *
 * Use when: non-destructive hide/show after a selection exists.
 * Do NOT use when: no selection exists — create selection first or use recipe_remove_background. Without a selection the mask reveals all.
 *
 * Returns: maskCreated, fromSelection (maskCreated false with a message if the layer already has a mask).
 * Preconditions: active document and active selection. Side effects: adds mask to active layer.
 */
function create_layer_mask(a) {
    __mcp_requireDoc();
    if (_selection_hasLayerMask()) {
        return { ok: true, summary: "Layer already has a mask", maskCreated: false, fromSelection: false, message: "Layer already has a mask" };
    }
    var fromSel = _selection_has();
    var desc = new ActionDescriptor();
    var at = new ActionReference();
    desc.putClass(s2t("new"), s2t("channel"));
    at.putEnumerated(s2t("channel"), s2t("channel"), s2t("mask"));
    desc.putReference(s2t("at"), at);
    desc.putEnumerated(s2t("using"), s2t("userMaskEnabled"), s2t(fromSel ? "revealSelection" : "revealAll"));
    executeAction(s2t("make"), desc, DialogModes.NO);
    return { ok: true, summary: fromSel ? "Layer mask created from selection" : "Layer mask created (reveal all, no selection)", maskCreated: true, fromSelection: fromSel };
}

/**
 * @tool delete_layer_mask
 * @desc Delete the layer mask from active layer
 */
function delete_layer_mask(a) {
    __mcp_requireDoc();
    if (!_selection_hasLayerMask()) return { ok: true, summary: "Layer has no mask", maskDeleted: false, message: "Layer has no mask" };
    var desc = new ActionDescriptor();
    var ref = new ActionReference();
    ref.putEnumerated(c2t("Chnl"), c2t("Chnl"), c2t("Msk "));
    desc.putReference(c2t("null"), ref);
    executeAction(c2t("Dlt "), desc, DialogModes.NO);
    return { ok: true, summary: "Layer mask deleted", maskDeleted: true };
}

/**
 * @tool apply_layer_mask
 * @desc Bake the active layer mask into its pixels and remove the mask. Pixels the mask hid are deleted.
 *
 * Use when: the user wants the mask permanently applied.
 * Do NOT use when: the mask should stay editable — leave it, or create one with create_layer_mask.
 * Do NOT use when: the mask should be discarded without changing pixels — use delete_layer_mask.
 *
 * Returns: confirmation that the mask was applied.
 * Preconditions: active document and an active layer that has a mask. Side effects: destroys masked-out pixels and the mask. Reversible with undo while history holds it.
 */
function apply_layer_mask(a) {
    __mcp_requireDoc();
    if (!_selection_hasLayerMask()) throw new Error("Active layer has no layer mask");
    var desc = new ActionDescriptor();
    var ref = new ActionReference();
    ref.putEnumerated(c2t("Chnl"), c2t("Chnl"), c2t("Msk "));
    desc.putReference(c2t("null"), ref);
    desc.putBoolean(c2t("Aply"), true);
    executeAction(c2t("Dlt "), desc, DialogModes.NO);
    return { ok: true, summary: "Layer mask applied (merged to layer)", maskApplied: true };
}

/**
 * @tool select_subject
 * @desc Run Select Subject on the active layer (creates a pixel selection only, no mask).
 *
 * Users often say: cut out, isolate subject, select person, select object.
 *
 * Use when: you need a subject selection for masking, fill, or further edits.
 * Do NOT use when: full background removal with mask — use recipe_remove_background.
 *
 * Returns: JSON { ok, summary, selected, method }.
 * Preconditions: PS >= 23 for the best (v2) model; PS 2020-2022 use the older autoCutout. Active document, non-Background active layer with a recognizable subject.
 * Side effects: replaces current selection.
 * @param sample_all_layers boolean? Sample all layers for autoCutout fallback (default false)
 */
function select_subject(a) {
    var doc = __mcp_requireDoc();
    var method = "selectSubject";
    try {
        doc.selection.selectSubject();
    } catch (eDom) {
        try {
            var d = new ActionDescriptor();
            d.putBoolean(s2t("sampleAllLayers"), a.sample_all_layers === true);
            executeAction(s2t("autoCutout"), d, DialogModes.NO);
            method = "autoCutout";
        } catch (e) {
            throw new Error("Select Subject is not available: " + (e.message || e));
        }
    }
    if (!_selection_has()) throw new Error("Select Subject produced no selection");
    return { ok: true, summary: "Subject selected via " + method, selected: true, method: method };
}

/**
 * @tool content_aware_fill
 * @desc Fill the current pixel selection using Content-Aware Fill.
 *
 * Users often say: remove distraction, erase object, content aware fill, inpaint selection.
 *
 * Use when: a rectangular or other selection covers the area to remove/replace.
 * Do NOT use when: no selection exists — use select_rectangle first.
 * Do NOT use when: generative remove is requested — use this fill or manual touch-up.
 *
 * Returns: JSON { ok, summary, filled }.
 * Preconditions: active document and active pixel selection.
 * Side effects: modifies pixels inside selection; deselects afterward.
 * @history Content-Aware Fill
 */
function content_aware_fill(a) {
    var doc = __mcp_requireDoc();
    _selection_require();
    var desc = new ActionDescriptor();
    desc.putEnumerated(s2t("using"), s2t("fillContents"), s2t("contentAware"));
    executeAction(s2t("fill"), desc, DialogModes.NO);
    doc.selection.deselect();
    return { ok: true, summary: "Content-aware fill applied", filled: true };
}
