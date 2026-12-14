// Gradient and clipping mask tools (ported from mask-tools.ts and its ExtendScript snippets).

function _masks_findLayer(container, name) {
    for (var i = 0; i < container.layers.length; i++) if (container.layers[i].name === name) return container.layers[i];
    for (var j = 0; j < container.layerSets.length; j++) {
        var n = _masks_findLayer(container.layerSets[j], name);
        if (n) return n;
    }
    return null;
}

// Activates layer_name if given (recursive search); returns {layer} or {err}.
function _masks_target(a) {
    var doc = __mcp_requireDoc();
    var name = typeof a.layer_name === "string" ? a.layer_name.replace(/^\s+|\s+$/g, "") : "";
    if (name) {
        var l = _masks_findLayer(doc, name);
        if (!l) return { err: { ok: false, code: "layer_not_found", message: "Layer not found: " + name, suggested_next_tool: "get_layers" } };
        doc.activeLayer = l;
    }
    if (!doc.activeLayer) return { err: { ok: false, code: "no_active_layer", message: "No active layer", suggested_next_tool: "get_layers" } };
    return { layer: doc.activeLayer };
}

function _masks_hasMask() {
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

function _masks_point(x, y) {
    var d = new ActionDescriptor();
    d.putUnitDouble(c2t("Hrzn"), c2t("#Pxl"), x);
    d.putUnitDouble(c2t("Vrtc"), c2t("#Pxl"), y);
    return d;
}

function _masks_stop(location, gray) {
    var d = new ActionDescriptor();
    d.putInteger(c2t("Lctn"), location);
    d.putInteger(c2t("Mdpn"), 50);
    if (gray !== undefined) {
        var g = new ActionDescriptor();
        g.putDouble(c2t("Gry "), gray);
        d.putObject(c2t("Clr "), c2t("Grsc"), g);
        d.putEnumerated(c2t("Type"), c2t("Clry"), c2t("UsrS"));
    } else {
        d.putUnitDouble(c2t("Opct"), c2t("#Prc"), 100.0);
    }
    return d;
}

function _masks_clampInt(v, min, max, fallback) {
    if (typeof v !== "number" || !isFinite(v)) return fallback;
    return Math.max(min, Math.min(max, Math.round(v)));
}

/**
 * @tool apply_gradient_mask
 * @desc Apply a linear black-to-white gradient on the active layer mask channel (fade/blend).
 *
 * Users often say: fade into background, gradient mask, blend subject, soft edge fade.
 *
 * This paints on an existing layer mask — not a Gradient Fill layer.
 * Use when: softening edges or fading a layer into the background through its mask.
 * Do NOT use when: subject is not isolated — use recipe_remove_background or create_layer_mask first.
 *
 * Returns: JSON { ok, summary, applied, direction, angle, mask_auto_created }.
 * Preconditions: active document and active layer. Creates a mask if none exists (from the selection if there is one, else reveal-all).
 * Side effects: modifies layer mask pixels; one history step.
 * @param direction string? Fade direction on the mask: top_to_bottom, bottom_to_top, left_to_right, right_to_left (default bottom_to_top)
 * @param start_pct number? Gradient start along fade axis, 0-100 (default 0)
 * @param end_pct number? Gradient end along fade axis, 0-100 (default 100)
 * @param angle_deg number? Angle reported in the result (default 0 for horizontal, 90 for vertical directions); the gradient itself follows direction
 * @history Gradient Mask
 */
function apply_gradient_mask(a) {
    var dirs = { bottom_to_top: 1, top_to_bottom: 1, left_to_right: 1, right_to_left: 1 };
    var dir = (typeof a.direction === "string" && dirs.hasOwnProperty(a.direction)) ? a.direction : "bottom_to_top";
    var s = _masks_clampInt(a.start_pct, 0, 100, 0), e = _masks_clampInt(a.end_pct, 0, 100, 100);
    var p = {
        bottom_to_top: [50, e, 50, s], top_to_bottom: [50, s, 50, e],
        left_to_right: [s, 50, e, 50], right_to_left: [e, 50, s, 50]
    }[dir];
    var horizontal = dir === "left_to_right" || dir === "right_to_left";
    var angle = typeof a.angle_deg === "number" ? a.angle_deg : (horizontal ? 0 : 90);

    var doc = __mcp_requireDoc();
    var layer = doc.activeLayer;
    if (!layer) throw new Error("No active layer");
    var autoCreated = false;
    if (!_masks_hasMask()) {
        var hasSel = false;
        try { hasSel = !!doc.selection.bounds; } catch (eSel) {}
        var md = new ActionDescriptor();
        var at = new ActionReference();
        md.putClass(s2t("new"), s2t("channel"));
        at.putEnumerated(s2t("channel"), s2t("channel"), s2t("mask"));
        md.putReference(s2t("at"), at);
        md.putEnumerated(s2t("using"), s2t("userMaskEnabled"), s2t(hasSel ? "revealSelection" : "revealAll"));
        executeAction(s2t("make"), md, DialogModes.NO);
        autoCreated = true;
    }

    // Target the mask channel.
    var selRef = new ActionReference();
    selRef.putEnumerated(c2t("Chnl"), c2t("Ordn"), c2t("Trgt"));
    var selDesc = new ActionDescriptor();
    selDesc.putReference(c2t("null"), selRef);
    selDesc.putBoolean(c2t("MkVs"), true);
    executeAction(c2t("slct"), selDesc, DialogModes.NO);

    var w = doc.width.as("px"), h = doc.height.as("px");
    var g = new ActionDescriptor();
    g.putObject(c2t("From"), c2t("Pnt "), _masks_point(w * p[0] / 100, h * p[1] / 100));
    g.putObject(c2t("T   "), c2t("Pnt "), _masks_point(w * p[2] / 100, h * p[3] / 100));
    g.putEnumerated(c2t("Md  "), c2t("BlnM"), c2t("Nrml"));
    g.putEnumerated(c2t("Type"), c2t("GrdT"), c2t("Lnr "));
    g.putBoolean(c2t("Dthr"), true);
    g.putBoolean(c2t("UsMs"), true);
    g.putBoolean(c2t("Rvrs"), false);
    var grad = new ActionDescriptor();
    grad.putString(c2t("Nm  "), "Black, White");
    grad.putEnumerated(c2t("GrdF"), c2t("GrdF"), c2t("CstS"));
    grad.putDouble(c2t("Intr"), 4096.0);
    var colors = new ActionList();
    colors.putObject(c2t("Clrt"), _masks_stop(0, 100.0));
    colors.putObject(c2t("Clrt"), _masks_stop(4096, 0.0));
    grad.putList(c2t("Clrs"), colors);
    var xfer = new ActionList();
    xfer.putObject(c2t("TrnS"), _masks_stop(0));
    xfer.putObject(c2t("TrnS"), _masks_stop(4096));
    grad.putList(c2t("Trns"), xfer);
    g.putObject(c2t("Grad"), c2t("Grdn"), grad);
    executeAction(c2t("Grdn"), g, DialogModes.NO);

    try { doc.activeChannels = doc.componentChannels; } catch (eRestore) { doc.activeLayer = layer; }
    return { ok: true, summary: "Gradient applied on layer mask", applied: true, direction: dir, angle: angle, mask_auto_created: autoCreated };
}

/**
 * @tool create_clipping_mask
 * @desc Create a clipping mask on the active layer (or a named layer).
 *
 * Users often say: clip to layer below, clipping mask, clip this layer, mask to shape below.
 *
 * Use when: the active layer should be visible only where the layer directly below it has opaque pixels.
 * Do NOT use when: the layer is already clipped — returns success with already_clipping.
 * Do NOT use when: the layer is the bottom-most layer — there is no base layer to clip into.
 *
 * Returns: JSON { ok, summary, layer_name, is_clipping, already_clipping?, context }.
 * Preconditions: active document; target layer must sit directly above the base layer below it in the same group/stack.
 * Side effects: one history step (groupEvent).
 * @param layer_name string? Exact layer name (recursive search). Default: active layer.
 */
function create_clipping_mask(a) {
    var tg = _masks_target(a);
    if (tg.err) return tg.err;
    var layer = tg.layer;
    var stack = layer.parent.layers, below = null;
    for (var i = 0; i < stack.length; i++) {
        if (stack[i] === layer) { if (i < stack.length - 1) below = stack[i + 1]; break; }
    }
    if (!below) {
        return { ok: false, code: "no_base_layer_below", suggested_next_tool: "get_layers",
            message: "No base layer below the active layer — nothing to clip into. The target layer must sit directly above the layer it should clip to." };
    }
    var where = a.layer_name ? ' on "' + layer.name + '"' : " on active layer";
    if (layer.grouped === true) {
        return { ok: true, summary: "Layer is already a clipping mask" + where, layer_name: layer.name, is_clipping: true, already_clipping: true, context: getContextInfo() };
    }
    var desc = new ActionDescriptor();
    var ref = new ActionReference();
    ref.putEnumerated(s2t("layer"), s2t("ordinal"), s2t("targetEnum"));
    desc.putReference(s2t("null"), ref);
    executeAction(s2t("groupEvent"), desc, DialogModes.NO);
    return { ok: true, summary: "Clipping mask created" + where, layer_name: app.activeDocument.activeLayer.name, is_clipping: true, context: getContextInfo() };
}

/**
 * @tool release_clipping_mask
 * @desc Release (remove) the clipping mask from the active layer (or a named layer).
 *
 * Users often say: unclip, release clipping mask, remove clipping mask.
 *
 * Use when: a clipped layer should become independent again.
 * Do NOT use when: the layer is not clipped — returns not_clipping error.
 *
 * Returns: JSON { ok, summary, layer_name, is_clipping: false, context }.
 * Preconditions: active document; target layer must currently be a clipping mask (grouped).
 * Side effects: sets layer.grouped = false; one history step.
 * @param layer_name string? Exact layer name (recursive search). Default: active layer.
 */
function release_clipping_mask(a) {
    var tg = _masks_target(a);
    if (tg.err) return tg.err;
    var layer = tg.layer;
    if (layer.grouped !== true) {
        return { ok: false, code: "not_clipping", message: 'Layer "' + layer.name + '" is not a clipping mask', suggested_next_tool: "get_layers" };
    }
    layer.grouped = false;
    return { ok: true, summary: "Clipping mask released from " + (a.layer_name ? '"' + layer.name + '"' : "active layer"),
        layer_name: layer.name, is_clipping: false, context: getContextInfo() };
}
