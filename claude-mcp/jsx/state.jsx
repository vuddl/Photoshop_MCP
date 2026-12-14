// Artboard helpers (ExtendScript has no Artboard class: artboards are LayerSets with the
// Action Manager keys artboardEnabled + artboard.artboardRect).
function _state_num(d, k) {
    try { return d.getDouble(k); } catch (e) {}
    try { return d.getUnitDoubleValue(k); } catch (e2) {}
    return 0;
}

function _state_isArtboard(id) {
    try {
        var r = new ActionReference();
        r.putProperty(s2t("property"), s2t("artboardEnabled"));
        r.putIdentifier(s2t("layer"), id);
        var d = executeActionGet(r);
        return d.hasKey(s2t("artboardEnabled")) && d.getBoolean(s2t("artboardEnabled"));
    } catch (e) {
        return false;
    }
}

// Id of the artboard that contains the active layer, or null.
function _state_activeId() {
    try {
        var layer = app.activeDocument.activeLayer;
        while (layer) {
            if (layer.typename === "LayerSet" && _state_isArtboard(layer.id)) return layer.id;
            if (!layer.parent || layer.parent.typename === "Document") break;
            layer = layer.parent;
        }
    } catch (e) {}
    return null;
}

function _state_list() {
    var abs = [];
    if (app.documents.length === 0) return abs;
    var count = 0;
    try {
        var rc = new ActionReference();
        rc.putProperty(s2t("property"), s2t("numberOfLayers"));
        rc.putEnumerated(s2t("document"), s2t("ordinal"), s2t("targetEnum"));
        count = executeActionGet(rc).getInteger(s2t("numberOfLayers"));
    } catch (e) {
        return abs;
    }
    var activeId = _state_activeId();
    for (var i = 1; i <= count; i++) {
        try {
            var r = new ActionReference();
            r.putProperty(s2t("property"), s2t("artboardEnabled"));
            r.putIndex(s2t("layer"), i);
            var d = executeActionGet(r);
            if (!d.hasKey(s2t("artboardEnabled")) || !d.getBoolean(s2t("artboardEnabled"))) continue;

            var ri = new ActionReference();
            ri.putProperty(s2t("property"), s2t("layerID"));
            ri.putIndex(s2t("layer"), i);
            var id = executeActionGet(ri).getInteger(s2t("layerID"));

            var rn = new ActionReference();
            rn.putProperty(s2t("property"), s2t("name"));
            rn.putIndex(s2t("layer"), i);
            var name = executeActionGet(rn).getString(s2t("name"));

            var rr = new ActionReference();
            rr.putProperty(s2t("property"), s2t("artboard"));
            rr.putIndex(s2t("layer"), i);
            var rect = executeActionGet(rr).getObjectValue(s2t("artboard")).getObjectValue(s2t("artboardRect"));
            var left = _state_num(rect, s2t("left")), top = _state_num(rect, s2t("top"));
            var right = _state_num(rect, s2t("right")), bottom = _state_num(rect, s2t("bottom"));
            abs.push({ id: id, name: name, left: left, top: top, right: right, bottom: bottom,
                width: right - left, height: bottom - top, is_active: activeId !== null && id === activeId });
        } catch (eSkip) {}
    }
    return abs;
}

// By id (number) or unique name; {ambiguous:true,...} when several share the name; null if none.
function _state_find(id, name) {
    var abs = _state_list();
    var i;
    if (typeof id === "number") {
        for (i = 0; i < abs.length; i++) if (abs[i].id === id) return abs[i];
        return null;
    }
    if (name) {
        var m = [];
        for (i = 0; i < abs.length; i++) if (abs[i].name === name) m.push(abs[i]);
        if (m.length === 1) return m[0];
        if (m.length > 1) return { ambiguous: true, count: m.length, name: name };
    }
    return null;
}

/**
 * @tool get_state
 * @desc Return a cheap read-only snapshot of Photoshop session state (active document, layer, selection).
 *
 * Use when: before any tool that needs an active document/layer, or after an error to recover context.
 * Do NOT use when: you only need a visual preview — use preview instead.
 *
 * Returns: JSON with hasDocument, openDocumentCount, documents[] (id, name, width, height, saved, is_active for every open file), document (id, name, path, saved, width, height, resolution, colorMode, bitsPerChannel, layerCount, hasSelection, layers[] up to 40 top-level layers, artboards), activeLayer, activeArtboard. path is omitted until the file has been saved. Capture document.id and pass it as document_id on later calls. Artboard ids come from document.artboards[].id.
 * Preconditions: none (safe on empty session). Side effects: none.
 */
function get_state(a) {
    var c = getContextInfo();
    if (c.hasDocument && c.document) {
        var doc = app.activeDocument;
        try { c.document.saved = doc.saved; } catch (e1) {}
        try { c.document.path = doc.fullName.fsName; } catch (e2) {}
        try { c.document.bitsPerChannel = String(doc.bitsPerChannel); } catch (e3) {}
        try { c.document.hasSelection = !!doc.selection.bounds; } catch (e4) { c.document.hasSelection = false; }
        c.document.layers = [];
        try {
            var n = Math.min(doc.layers.length, 40);
            for (var i = 0; i < n; i++) {
                var l = doc.layers[i];
                var e = { name: String(l.name) };
                try { e.kind = String(l.kind); } catch (eK) {}
                try { e.visible = l.visible; } catch (eV) {}
                c.document.layers.push(e);
            }
        } catch (eL) {}
        var abs = _state_list();
        c.document.artboards = abs;
        c.document.artboardCount = abs.length;
        c.activeArtboard = null;
        for (var j = 0; j < abs.length; j++) {
            if (abs[j].is_active) { c.activeArtboard = abs[j]; break; }
        }
    }
    c.documents = [];
    var activeId = null;
    try { if (app.documents.length > 0) activeId = app.activeDocument.id; } catch (eA) {}
    for (var k = 0; k < app.documents.length; k++) {
        var d = app.documents[k];
        var en = { id: null, name: "", is_active: false };
        try { en.id = d.id; } catch (x1) {}
        try { en.name = String(d.name); } catch (x2) {}
        try { en.width = d.width.as("px"); } catch (x3) {}
        try { en.height = d.height.as("px"); } catch (x4) {}
        try { en.saved = d.saved; } catch (x5) {}
        en.is_active = activeId !== null && en.id === activeId;
        c.documents.push(en);
    }
    return c;
}

/**
 * @tool get_capabilities
 * @desc Return version-aware feature flags for the installed Photoshop (Select Subject v2, Generative Fill, etc.).
 *
 * Use when: once per session before suggesting AI-powered features or gated recipes.
 * Do NOT use when: Photoshop version is already known from get_version.
 *
 * Returns: JSON { version, features: { select_subject_v2, generative_fill, ... } }.
 * Preconditions: none. Side effects: none.
 */
function get_capabilities(a) {
    var m = String(app.version).match(/(\d+)\.?(\d*)/);
    var major = m ? parseInt(m[1], 10) : 0;
    var minor = m && m[2] ? parseInt(m[2], 10) : 0;
    var gen = major >= 25;
    return {
        version: app.version,
        features: {
            select_subject_v2: major >= 23,
            generative_fill: gen,
            generative_remove: gen,
            generative_expand: gen,
            generative_upscale: major >= 27,
            sky_replacement_native: gen,
            // shortcut: neural filters need their UXP bridge, which this server does not have.
            neural_filters: false,
            uxp_bridge_reachable: false,
            execute_as_modal_timeout: gen,
            uxp_plugin_api: major > 23 || (major === 23 && minor >= 5)
        }
    };
}
