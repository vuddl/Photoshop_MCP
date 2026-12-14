// Layer stacking-order tools ported from src/tools/layer-ordering-tools.ts.

function _layer_ordering_find(container, name) {
    for (var i = 0; i < container.layers.length; i++) {
        if (container.layers[i].name === name) return container.layers[i];
    }
    for (var j = 0; j < container.layerSets.length; j++) {
        var nested = _layer_ordering_find(container.layerSets[j], name);
        if (nested) return nested;
    }
    return null;
}

// Index of layer among its siblings (DOM objects are not ===, so compare ids).
function _layer_ordering_index(siblings, layer) {
    for (var i = 0; i < siblings.length; i++) {
        if (siblings[i].id === layer.id) return i;
    }
    return -1;
}

/**
 * @tool move_layer_to_position
 * @desc Reorder the active layer relative to a named layer. `position` is ABOVE, BELOW, TOP, or BOTTOM of `targetLayerName`. This changes stacking order, not canvas pixels.
 *
 * Use when: the active layer must sit above or below a specific other layer.
 * Do NOT use when: it should go to the top or bottom of the whole stack — use move_layer_to_top or move_layer_to_bottom.
 * Do NOT use when: it should move one step — use move_layer_up or move_layer_down.
 * Do NOT use when: you mean a pixel offset on the canvas — use move_layer.
 *
 * Returns: confirmation of the new stack position.
 * Preconditions: active document, an active layer, and an existing targetLayerName. Side effects: stacking order only. Reversible with undo.
 * @param targetLayerName string Name of the layer to move relative to (searched in groups too, first match wins)
 * @param position string Position relative to target layer: ABOVE, BELOW, TOP, BOTTOM (TOP/BOTTOM mean inside the target, so the target must be a group)
 */
function move_layer_to_position(a) {
    var doc = __mcp_requireDoc();
    var name = a.targetLayerName, position = a.position;
    if (typeof name !== "string" || name === "") throw new Error("targetLayerName is required");
    var placement;
    if (position === "ABOVE") placement = ElementPlacement.PLACEBEFORE;
    else if (position === "BELOW") placement = ElementPlacement.PLACEAFTER;
    else if (position === "TOP") placement = ElementPlacement.PLACEATBEGINNING;
    else if (position === "BOTTOM") placement = ElementPlacement.PLACEATEND;
    else throw new Error("Invalid position. Use: ABOVE, BELOW, TOP, or BOTTOM");
    var active = doc.activeLayer;
    var target = _layer_ordering_find(doc, name);
    if (!target) throw new Error("Target layer not found: " + name);
    active.move(target, placement);
    return { ok: true, summary: "Layer moved " + position + ' "' + name + '"', moved: true, layerName: active.name,
        position: position, relativeTo: target.name, context: getContextInfo() };
}

/**
 * @tool move_layer_to_top
 * @desc Move the active layer to the top of the layer stack
 */
function move_layer_to_top(a) {
    var doc = __mcp_requireDoc();
    var layer = doc.activeLayer;
    if (doc.layers.length > 0 && doc.layers[0].id !== layer.id) layer.move(doc.layers[0], ElementPlacement.PLACEBEFORE);
    return { ok: true, summary: "Layer moved to top", moved: true, layerName: layer.name, position: "top", context: getContextInfo() };
}

/**
 * @tool move_layer_to_bottom
 * @desc Move the active layer to the bottom of the layer stack (just above the Background layer when there is one)
 */
function move_layer_to_bottom(a) {
    var doc = __mcp_requireDoc();
    var layer = doc.activeLayer;
    if (layer.isBackgroundLayer) throw new Error("Cannot move background layer");
    var bottom = doc.layers[doc.layers.length - 1];
    if (bottom.id !== layer.id) {
        layer.move(bottom, bottom.isBackgroundLayer ? ElementPlacement.PLACEBEFORE : ElementPlacement.PLACEAFTER);
    }
    return { ok: true, summary: "Layer moved to bottom", moved: true, layerName: layer.name, position: "bottom", context: getContextInfo() };
}

/**
 * @tool move_layer_up
 * @desc Move the active layer up one position in the layer stack (within its group)
 */
function move_layer_up(a) {
    var doc = __mcp_requireDoc();
    var layer = doc.activeLayer;
    var siblings = layer.parent.layers;
    var i = _layer_ordering_index(siblings, layer);
    if (i <= 0) return { ok: true, summary: "Layer is already at the top", moved: false, message: "Layer is already at the top", context: getContextInfo() };
    layer.move(siblings[i - 1], ElementPlacement.PLACEBEFORE);
    return { ok: true, summary: "Layer moved up", moved: true, layerName: layer.name, direction: "up", context: getContextInfo() };
}

/**
 * @tool move_layer_down
 * @desc Move the active layer down one position in the layer stack (within its group)
 */
function move_layer_down(a) {
    var doc = __mcp_requireDoc();
    var layer = doc.activeLayer;
    var siblings = layer.parent.layers;
    var i = _layer_ordering_index(siblings, layer);
    if (i === -1 || i >= siblings.length - 1 || siblings[i + 1].isBackgroundLayer) {
        return { ok: true, summary: "Layer is already at the bottom", moved: false, message: "Layer is already at the bottom", context: getContextInfo() };
    }
    layer.move(siblings[i + 1], ElementPlacement.PLACEAFTER);
    return { ok: true, summary: "Layer moved down", moved: true, layerName: layer.name, direction: "down", context: getContextInfo() };
}
