// Layer property tools ported from src/tools/layer-properties-tools.ts (blend mode map from blend-mode.ts).

// UI / schema token -> ExtendScript BlendMode member. COLOR is the UI name of BlendMode.COLORBLEND.
var _layer_properties_BLEND = {
    NORMAL: "NORMAL", DISSOLVE: "DISSOLVE", DARKEN: "DARKEN", MULTIPLY: "MULTIPLY", COLORBURN: "COLORBURN",
    LINEARBURN: "LINEARBURN", DARKERCOLOR: "DARKERCOLOR", LIGHTEN: "LIGHTEN", SCREEN: "SCREEN",
    COLORDODGE: "COLORDODGE", LINEARDODGE: "LINEARDODGE", LIGHTERCOLOR: "LIGHTERCOLOR", OVERLAY: "OVERLAY",
    SOFTLIGHT: "SOFTLIGHT", HARDLIGHT: "HARDLIGHT", VIVIDLIGHT: "VIVIDLIGHT", LINEARLIGHT: "LINEARLIGHT",
    PINLIGHT: "PINLIGHT", HARDMIX: "HARDMIX", DIFFERENCE: "DIFFERENCE", EXCLUSION: "EXCLUSION",
    SUBTRACT: "SUBTRACT", DIVIDE: "DIVIDE", HUE: "HUE", SATURATION: "SATURATION", COLOR: "COLORBLEND",
    COLORBLEND: "COLORBLEND", LUMINOSITY: "LUMINOSITY", PASSTHROUGH: "PASSTHROUGH"
};

// Action Manager fallback when the DOM enum lacks the member.
var _layer_properties_BLEND_AM = { DARKERCOLOR: "darkerColor", LIGHTERCOLOR: "lighterColor", COLORBLEND: "color" };

function _layer_properties_targetRef() {
    var ref = new ActionReference();
    ref.putEnumerated(s2t("layer"), s2t("ordinal"), s2t("targetEnum"));
    return ref;
}

/**
 * @tool rasterize_layer
 * @desc Rasterize the active layer (convert text/smart object to normal layer)
 */
function rasterize_layer(a) {
    var doc = __mcp_requireDoc();
    var layer = doc.activeLayer;
    if (layer.typename === "LayerSet") throw new Error("Cannot rasterize a layer group — select a single layer");
    var originalKind = String(layer.kind);
    if (layer.kind === LayerKind.NORMAL) return { ok: true, summary: "Layer is already rasterized", message: "Layer is already rasterized", kind: "NORMAL" };
    var desc;
    if (layer.kind === LayerKind.TEXT) {
        layer.rasterize(RasterizeType.TEXTCONTENTS);
    } else if (layer.kind === LayerKind.SMARTOBJECT) {
        desc = new ActionDescriptor();
        desc.putReference(s2t("null"), _layer_properties_targetRef());
        executeAction(s2t("rasterizePlaced"), desc, DialogModes.NO);
    } else {
        try {
            layer.rasterize(RasterizeType.ENTIRELAYER);
        } catch (eDom) {
            desc = new ActionDescriptor();
            desc.putReference(s2t("null"), _layer_properties_targetRef());
            executeAction(s2t("rasterizeLayer"), desc, DialogModes.NO);
        }
    }
    return { ok: true, summary: "Layer rasterized", rasterized: true, originalKind: originalKind, newKind: "NORMAL" };
}

/**
 * @tool set_layer_opacity
 * @desc Set the active layer opacity to an absolute 0–100 value. The number replaces the current opacity; it is not added to it.
 *
 * Use when: the active layer should be more or less transparent.
 * Do NOT use when: the layer should be fully hidden from the stack — use set_layer_visibility.
 * Do NOT use when: fading into the background with a mask gradient — use recipe_gradient_fade.
 *
 * Returns: the opacity that was set.
 * Preconditions: active document and active layer. Side effects: opacity only. The same value is idempotent. Reversible with undo.
 * @param opacity number Opacity value (0-100)
 */
function set_layer_opacity(a) {
    var doc = __mcp_requireDoc();
    var v = a.opacity;
    if (typeof v !== "number" || !isFinite(v) || v < 0 || v > 100) throw new Error("opacity must be a number from 0 to 100");
    var layer = doc.activeLayer;
    layer.opacity = v;
    return { ok: true, summary: "Layer opacity set to " + v + "%", updated: true, property: "opacity", value: layer.opacity,
        layerName: layer.name, context: getContextInfo() };
}

/**
 * @tool set_layer_blend_mode
 * @desc Set the blend mode of the active layer.
 *
 * `COLOR` is the Photoshop UI name (Colorize); it is mapped to ExtendScript `BlendMode.COLORBLEND`.
 * @param blendMode string Blend mode (Photoshop UI name): NORMAL, DISSOLVE, DARKEN, MULTIPLY, COLORBURN, LINEARBURN, DARKERCOLOR, LIGHTEN, SCREEN, COLORDODGE, LINEARDODGE, LIGHTERCOLOR, OVERLAY, SOFTLIGHT, HARDLIGHT, VIVIDLIGHT, LINEARLIGHT, PINLIGHT, HARDMIX, DIFFERENCE, EXCLUSION, SUBTRACT, DIVIDE, HUE, SATURATION, COLOR, LUMINOSITY. COLOR maps to BlendMode.COLORBLEND. DARKERCOLOR / LIGHTERCOLOR use Action Manager if the DOM enum is missing.
 */
function set_layer_blend_mode(a) {
    var doc = __mcp_requireDoc();
    var requested = typeof a.blendMode === "string" ? a.blendMode : "";
    var key = requested.replace(/^\s+|\s+$/g, "").toUpperCase();
    var token = /^[A-Z]+$/.test(key) && _layer_properties_BLEND.hasOwnProperty(key) ? _layer_properties_BLEND[key] : null;
    if (!token) throw new Error('unknown blendMode "' + requested + '"');
    var layer = doc.activeLayer;
    var applied = false;
    try {
        if (typeof BlendMode !== "undefined" && BlendMode[token] !== undefined) {
            layer.blendMode = BlendMode[token];
            applied = true;
        }
    } catch (eDom) {}
    if (!applied) {
        var amKey = _layer_properties_BLEND_AM[token];
        if (!amKey) throw new Error("Invalid enumeration value: BlendMode." + token);
        var desc = new ActionDescriptor();
        desc.putReference(c2t("null"), _layer_properties_targetRef());
        var to = new ActionDescriptor();
        to.putEnumerated(c2t("Md  "), c2t("BlnM"), s2t(amKey));
        desc.putObject(c2t("T   "), c2t("Lyr "), to);
        executeAction(c2t("setd"), desc, DialogModes.NO);
    }
    return { ok: true, summary: "Layer blend mode set to " + requested, updated: true, property: "blendMode",
        value: String(layer.blendMode), layerName: layer.name, context: getContextInfo() };
}

/**
 * @tool set_layer_visibility
 * @desc Show or hide the active layer
 * @param visible boolean Whether the layer should be visible
 */
function set_layer_visibility(a) {
    var doc = __mcp_requireDoc();
    if (typeof a.visible !== "boolean") throw new Error("visible must be true or false");
    var layer = doc.activeLayer;
    layer.visible = a.visible;
    return { ok: true, summary: "Layer " + (a.visible ? "shown" : "hidden"), visible: layer.visible, name: layer.name };
}

/**
 * @tool set_layer_locked
 * @desc Set the all-lock flag on the active layer. `locked: true` blocks further edits to that layer; `false` clears the lock.
 *
 * Use when: the user asks to lock or unlock the current layer.
 * Do NOT use when: the layer should only be hidden — use set_layer_visibility.
 * Do NOT use when: a different layer is the target — use select_layer_by_name first.
 *
 * Returns: confirmation of the lock state.
 * Preconditions: active document and active layer. Side effects: sets layer.allLocked. The same boolean is idempotent. Reversible with undo or by calling again with the opposite value.
 * @param locked boolean Whether the layer should be locked
 */
function set_layer_locked(a) {
    var doc = __mcp_requireDoc();
    if (typeof a.locked !== "boolean") throw new Error("locked must be true or false");
    var layer = doc.activeLayer;
    layer.allLocked = a.locked;
    return { ok: true, summary: "Layer " + (a.locked ? "locked" : "unlocked"), locked: layer.allLocked, name: layer.name };
}

/**
 * @tool rename_layer
 * @desc Rename the active layer. Does not change pixels, order, or visibility.
 *
 * Use when: the active layer needs a stable name for a later select_layer_by_name.
 * Do NOT use when: many layers should be renamed by kind — use recipe_organize_layers.
 * Do NOT use when: a different layer is the target — use select_layer_by_name first.
 *
 * Returns: the new layer name.
 * Preconditions: active document and active layer. Side effects: the name only. Setting the same name is idempotent. Reversible with undo.
 * @param name string New name for the layer
 */
function rename_layer(a) {
    var doc = __mcp_requireDoc();
    if (typeof a.name !== "string" || a.name === "") throw new Error("name is required");
    var layer = doc.activeLayer;
    var oldName = layer.name;
    layer.name = a.name;
    return { ok: true, summary: "Layer renamed to: " + layer.name, oldName: oldName, newName: layer.name };
}

/**
 * @tool duplicate_layer
 * @desc Duplicate the active layer. The duplicate becomes the active layer; returns its name and, when available, its layer id.
 * @param newName string? Name for the duplicated layer (optional)
 * @history Duplicate Layer
 */
function duplicate_layer(a) {
    var doc = __mcp_requireDoc();
    var layer = doc.activeLayer;
    var dup = layer.duplicate();
    if (a.newName) dup.name = a.newName;
    // DOM duplicate() leaves the original active; follow-up tools must target the copy.
    doc.activeLayer = dup;
    var result = { ok: true, summary: "Layer duplicated", originalName: layer.name, newName: dup.name, activated: true };
    try { result.newLayerId = dup.id; } catch (e) {}
    return result;
}

/**
 * @tool merge_visible_layers
 * @desc Merge every visible layer into one layer. Hidden layers stay in the stack.
 *
 * Use when: the user wants visible layers combined and hidden layers kept.
 * Do NOT use when: every layer, including hidden ones, should become a single Background — use flatten_image.
 * Do NOT use when: only two named layers should combine — this always merges all visible layers.
 *
 * Returns: confirmation that visible layers were merged.
 * Preconditions: active document with at least one visible layer. Side effects: destroys the separate visible layers in one history step. Reversible with undo.
 */
function merge_visible_layers(a) {
    var doc = __mcp_requireDoc();
    // Merge Visible is unavailable while the active layer is hidden: activate a visible one first.
    if (!doc.activeLayer.visible) {
        for (var i = 0; i < doc.layers.length; i++) {
            if (doc.layers[i].visible) { doc.activeLayer = doc.layers[i]; break; }
        }
    }
    doc.mergeVisibleLayers();
    return { ok: true, summary: "All visible layers merged", merged: true };
}

/**
 * @tool flatten_image
 * @desc Flatten the active document into a single Background layer. Hidden layers are discarded.
 *
 * Use when: the user explicitly wants one background layer and no remaining layer stack.
 * Do NOT use when: hidden layers should survive — use merge_visible_layers.
 * Do NOT use when: layers must stay editable.
 *
 * Returns: confirmation that the document was flattened.
 * Preconditions: active document. Side effects: destroys every layer, mask, and hidden pixel. undo can restore the stack while history still holds it.
 */
function flatten_image(a) {
    var doc = __mcp_requireDoc();
    doc.flatten();
    return { ok: true, summary: "Image flattened (all layers merged to background)", flattened: true };
}
