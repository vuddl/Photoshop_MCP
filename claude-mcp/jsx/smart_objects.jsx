// Smart Object tools. Ported from alisaitteke/photoshop-mcp src/tools/smart-object-tools.ts.

function _smart_objects_findLayer(container, name) {
    for (var i = 0; i < container.layers.length; i++) {
        if (container.layers[i].name === name) return container.layers[i];
    }
    for (var j = 0; j < container.layerSets.length; j++) {
        var nested = _smart_objects_findLayer(container.layerSets[j], name);
        if (nested) return nested;
    }
    return null;
}

// Makes the named layer active (or keeps the active one); returns null or an {ok:false} envelope.
function _smart_objects_select(layerName) {
    var doc = __mcp_requireDoc();
    var name = typeof layerName === "string" ? layerName.replace(/^\s+|\s+$/g, "") : "";
    if (!name) return null;
    var target = _smart_objects_findLayer(doc, name);
    if (!target) {
        return { ok: false, code: "layer_not_found", message: "Layer not found: " + name, suggested_next_tool: "get_layers" };
    }
    doc.activeLayer = target;
    return null;
}

function _smart_objects_notSmart(layer) {
    return { ok: false, code: "unsupported_layer_kind",
        message: "Target layer \"" + layer.name + "\" is not a Smart Object (kind=" + layer.kind + ").",
        suggested_next_tool: "get_layers" };
}

/**
 * @tool convert_to_smart_object
 * @desc Convert the active layer (or a named layer) to an embedded Smart Object.
 * Users often say: convert to smart object, make smart layer, embed layer.
 * Use when: non-destructive transforms/filters are needed on a raster or shape layer.
 * Do NOT use when: the layer is already a Smart Object - returns success with already_smart_object.
 * Do NOT use on background layers - unlock or duplicate first.
 * Returns: { ok, summary, details: { layer_name, kind, already_smart_object? } }.
 * Preconditions: active document; target layer must be selected or named. Side effects: one history step.
 * @param layer_name string? Exact layer name (recursive search). Default: active layer.
 */
function convert_to_smart_object(a) {
    var err = _smart_objects_select(a.layer_name);
    if (err) return err;
    var layer = app.activeDocument.activeLayer;
    if (layer.isBackgroundLayer) {
        return { ok: false, code: "background_layer",
            message: "Cannot convert background layer to Smart Object. Unlock or duplicate it first." };
    }
    if (layer.kind === LayerKind.SMARTOBJECT) {
        return { ok: true, summary: "Layer is already a Smart Object",
            details: { already_smart_object: true, layer_name: layer.name, kind: String(layer.kind), context: getContextInfo() } };
    }
    try {
        executeAction(s2t("newPlacedLayer"), undefined, DialogModes.NO);
    } catch (e) {
        return { ok: false, code: "smart_object_error", message: "Convert to Smart Object failed: " + (e.message || e) };
    }
    var conv = app.activeDocument.activeLayer;
    return { ok: true, summary: a.layer_name ? "Layer \"" + a.layer_name + "\" converted to Smart Object" : "Active layer converted to Smart Object",
        details: { layer_name: conv.name, kind: String(conv.kind), context: getContextInfo() }, next_suggested_tool: "preview" };
}

/**
 * @tool replace_smart_object_contents
 * @desc Replace the embedded contents of a Smart Object layer from an image file. Preserves transforms, warps, and Smart Filters on the layer.
 * Users often say: replace smart object, swap mockup screen, relink embedded file.
 * Use when: updating a mockup or template Smart Object with a new asset file.
 * Do NOT use when: the target is not a Smart Object - convert first or use place_image.
 * Do NOT use for linked Smart Objects that need Relink to File - this replaces embedded contents.
 * Returns: { ok, summary, details: { layer_name, file_path } }.
 * Preconditions: Smart Object layer active or named; file_path must exist (absolute). Side effects: replaces embedded pixels.
 * @param file_path string Absolute path to the replacement image file (JPEG, PNG, PSD, etc.)
 * @param layer_name string? Exact Smart Object layer name. Default: active layer.
 */
function replace_smart_object_contents(a) {
    var path = typeof a.file_path === "string" ? a.file_path.replace(/^\s+|\s+$/g, "") : "";
    if (!path) throw new Error("file_path is required.");
    if (!/^([A-Za-z]:[\\\/]|[\\\/])/.test(path)) throw new Error("file_path must be an absolute path.");
    var f = new File(path);
    if (!f.exists) throw new Error("Replacement file not found: " + path);
    var err = _smart_objects_select(a.layer_name);
    if (err) return err;
    var layer = app.activeDocument.activeLayer;
    if (layer.kind !== LayerKind.SMARTOBJECT) return _smart_objects_notSmart(layer);
    var desc = new ActionDescriptor();
    desc.putPath(c2t("null"), f);
    desc.putInteger(c2t("PgNm"), 1);
    executeAction(s2t("placedLayerReplaceContents"), desc, DialogModes.NO);
    return { ok: true, summary: "Smart Object contents replaced from " + path,
        details: { layer_name: app.activeDocument.activeLayer.name, file_path: path, context: getContextInfo() },
        next_suggested_tool: "preview" };
}

/**
 * @tool edit_smart_object_contents
 * @desc Open a Smart Object for editing (double-click / Edit Contents). The embedded .psb becomes the active document until you save and close it.
 * Users often say: edit smart object, open embedded file, double-click smart layer.
 * Use when: modifying pixels inside an embedded Smart Object non-destructively.
 * Do NOT use when: replacing the whole asset - use replace_smart_object_contents.
 * Returns: { ok, summary, details: { parent_document, embedded_document, layer_name } }.
 * Preconditions: Smart Object layer active or named.
 * Side effects: active document switches to the embedded .psb - save/close it to return to the parent document.
 * @param layer_name string? Exact Smart Object layer name. Default: active layer.
 */
function edit_smart_object_contents(a) {
    var err = _smart_objects_select(a.layer_name);
    if (err) return err;
    var parent = app.activeDocument;
    var layer = parent.activeLayer;
    if (layer.kind !== LayerKind.SMARTOBJECT) return _smart_objects_notSmart(layer);
    var parentInfo = { name: parent.name, id: parent.id };
    var soName = layer.name;
    try {
        executeAction(s2t("placedLayerEditContents"), new ActionDescriptor(), DialogModes.NO);
    } catch (e) {
        return { ok: false, code: "smart_object_error", message: "Edit Smart Object contents failed: " + (e.message || e) };
    }
    var emb = app.activeDocument;
    return { ok: true, summary: "Smart Object opened for editing - active document is now the embedded contents",
        details: { parent_document: parentInfo, embedded_document: { name: emb.name, id: emb.id }, layer_name: soName,
            context: getContextInfo() }, next_suggested_tool: "preview" };
}

/**
 * @tool create_smart_object_via_copy
 * @desc Create an independent Smart Object via Copy - unlinked duplicate with its own embedded contents.
 * Users often say: new smart object via copy, independent smart copy, duplicate smart object separately.
 * Use when: you need a second Smart Object that does not share embedded data with the original.
 * Do NOT use when: you want linked instances - use duplicate_layer (Layer via Copy).
 * Returns: { ok, summary, details: { source_layer_name, new_layer_name, kind } }.
 * Preconditions: Smart Object layer active or named. Side effects: adds a new Smart Object layer.
 * @param layer_name string? Source Smart Object layer name. Default: active layer.
 */
function create_smart_object_via_copy(a) {
    var err = _smart_objects_select(a.layer_name);
    if (err) return err;
    var src = app.activeDocument.activeLayer;
    if (src.kind !== LayerKind.SMARTOBJECT) return _smart_objects_notSmart(src);
    var srcName = src.name;
    try {
        executeAction(s2t("placedLayerMakeCopy"), undefined, DialogModes.NO);
    } catch (e) {
        return { ok: false, code: "smart_object_error", message: "New Smart Object via Copy failed: " + (e.message || e) };
    }
    var copy = app.activeDocument.activeLayer;
    return { ok: true, summary: "New Smart Object created via copy",
        details: { source_layer_name: srcName, new_layer_name: copy.name, kind: String(copy.kind), context: getContextInfo() },
        next_suggested_tool: "preview" };
}
