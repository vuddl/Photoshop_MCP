// Artboard helpers (ExtendScript has no Artboard class: artboards are LayerSets with the
// Action Manager keys artboardEnabled + artboard.artboardRect).
function _document_num(d, k) {
    try { return d.getDouble(k); } catch (e) {}
    try { return d.getUnitDoubleValue(k); } catch (e2) {}
    return 0;
}

function _document_isArtboard(id) {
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
function _document_activeId() {
    try {
        var layer = app.activeDocument.activeLayer;
        while (layer) {
            if (layer.typename === "LayerSet" && _document_isArtboard(layer.id)) return layer.id;
            if (!layer.parent || layer.parent.typename === "Document") break;
            layer = layer.parent;
        }
    } catch (e) {}
    return null;
}

function _document_list() {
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
    var activeId = _document_activeId();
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
            var left = _document_num(rect, s2t("left")), top = _document_num(rect, s2t("top"));
            var right = _document_num(rect, s2t("right")), bottom = _document_num(rect, s2t("bottom"));
            abs.push({ id: id, name: name, left: left, top: top, right: right, bottom: bottom,
                width: right - left, height: bottom - top, is_active: activeId !== null && id === activeId });
        } catch (eSkip) {}
    }
    return abs;
}

// By id (number) or unique name; {ambiguous:true,...} when several share the name; null if none.
function _document_find(id, name) {
    var abs = _document_list();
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
 * @tool create_document
 * @desc Create a new empty Photoshop document with specified dimensions and color mode.
 *
 * Use when: starting a design from scratch or no document is open.
 * Do NOT use when: opening an existing file — use open_image.
 *
 * Returns: created document id and name.
 * Preconditions: none. Side effects: creates a new document and makes it active.
 * @param width number? Document width in pixels, >= 1. Default 1920 when the request names no size.
 * @param height number? Document height in pixels, >= 1. Default 1080 when the request names no size.
 * @param resolution number? Document resolution in DPI (default 72)
 * @param colorMode string? Color mode: RGB, CMYK or Grayscale (default RGB)
 */
function create_document(a) {
    var width = typeof a.width === "number" && a.width > 0 ? a.width : 1920;
    var height = typeof a.height === "number" && a.height > 0 ? a.height : 1080;
    var resolution = a.resolution || 72;
    var colorMode = a.colorMode || "RGB";
    var modes = { RGB: NewDocumentMode.RGB, CMYK: NewDocumentMode.CMYK, Grayscale: NewDocumentMode.GRAYSCALE };
    if (!modes.hasOwnProperty(colorMode)) throw new Error("colorMode must be RGB, CMYK or Grayscale");
    var doc = app.documents.add(UnitValue(width, "px"), UnitValue(height, "px"), resolution, "New Document", modes[colorMode]);
    return {
        ok: true,
        summary: "Document created: " + width + "x" + height + "px at " + resolution + "dpi (" + colorMode + ")",
        document: { id: doc.id, name: doc.name, width: width, height: height, resolution: resolution, colorMode: colorMode },
        next_suggested_tool: "get_state"
    };
}

/**
 * @tool get_document_info
 * @desc Read the active document id, name, size, resolution, and color mode. Does not change pixels or which tab is active.
 *
 * Use when: you need dimensions or color mode of the front document only.
 * Do NOT use when: several documents are open and you need every tab — use list_documents.
 * Do NOT use when: you also need the active layer and selection — use get_state.
 *
 * Returns: document context JSON.
 * Preconditions: an open document. Side effects: none.
 */
function get_document_info(a) {
    __mcp_requireDoc();
    return getContextInfo();
}

/**
 * @tool list_documents
 * @desc List every open Photoshop document with id, dimensions, saved flag, artboard_count, and which tab is active.
 *
 * Use when: multiple documents are open and you need document_id before switching tabs, previewing, or closing a specific file.
 * Do NOT use when: you only need the active document — use get_document_info or get_state.
 *
 * Returns: JSON { ok, summary, details: { count, documents[] (id, name, width, height, resolution, saved, artboard_count, is_active), active_document_id, context } }.
 * Preconditions: none (safe when zero documents open). Side effects: briefly activates each tab to read artboard_count, then restores the original active document.
 */
function list_documents(a) {
    var docs = [];
    var activeId = null;
    try { if (app.documents.length > 0) activeId = app.activeDocument.id; } catch (eA) {}
    for (var i = 0; i < app.documents.length; i++) {
        var d = app.documents[i];
        var e = { id: d.id, name: d.name, is_active: activeId !== null && d.id === activeId, artboard_count: 0, saved: null };
        try { e.width = d.width.as("px"); } catch (eW) {}
        try { e.height = d.height.as("px"); } catch (eH) {}
        try { e.resolution = d.resolution; } catch (eR) {}
        try { e.saved = d.saved; } catch (eS) {}
        try {
            app.activeDocument = d;
            e.artboard_count = _document_list().length;
        } catch (eAb) {}
        docs.push(e);
    }
    if (activeId !== null) {
        for (var r = 0; r < app.documents.length; r++) {
            if (app.documents[r].id === activeId) {
                try { app.activeDocument = app.documents[r]; } catch (eRest) {}
                break;
            }
        }
    }
    var n = docs.length;
    return {
        ok: true,
        summary: n === 0 ? "No documents open" : n + " open document" + (n === 1 ? "" : "s"),
        details: { count: n, documents: docs, active_document_id: activeId, context: getContextInfo() },
        next_suggested_tool: n === 0 ? "create_document" : "get_document_info"
    };
}

/**
 * @tool set_active_document
 * @desc Switch the active document tab by document_id (preferred), zero-based index, or name.
 *
 * Use when: working across multiple open files and mutations must target a specific document.
 * Do NOT use when: only one document is open — it is already active.
 * Do NOT use document_name when duplicate names exist — use document_id from list_documents.
 *
 * Returns: JSON { ok, summary, details: { activated: { id, name }, context } }.
 * Preconditions: target document must be open. Provide exactly one of document_id, index, or document_name. Side effects: changes active tab.
 * @param document_id number? Unique internal document id from list_documents (preferred)
 * @param index number? Zero-based tab order index (leftmost tab is 0)
 * @param document_name string? Document name/title (ambiguous if multiple tabs share the same name)
 */
function set_active_document(a) {
    var n = 0;
    if (a.document_id !== undefined && a.document_id !== null) n++;
    if (a.index !== undefined && a.index !== null) n++;
    if (typeof a.document_name === "string" && a.document_name.length > 0) n++;
    if (n !== 1) {
        return { ok: false, code: "invalid_arguments",
            message: "Exactly one of document_id, index, or document_name is required to set the active document",
            suggested_next_tool: "list_documents" };
    }
    var target = null, i;
    if (a.document_id !== undefined && a.document_id !== null) {
        for (i = 0; i < app.documents.length; i++) {
            if (app.documents[i].id === a.document_id) { target = app.documents[i]; break; }
        }
        if (!target) return { ok: false, code: "document_not_found", message: "No open document with id " + a.document_id, suggested_next_tool: "list_documents" };
    } else if (a.index !== undefined && a.index !== null) {
        if (a.index < 0 || a.index >= app.documents.length || a.index !== Math.floor(a.index)) {
            return { ok: false, code: "document_not_found",
                message: "Document index out of range: " + a.index + " (open count: " + app.documents.length + ")",
                suggested_next_tool: "list_documents" };
        }
        target = app.documents[a.index];
    } else {
        var matches = [];
        for (i = 0; i < app.documents.length; i++) {
            if (app.documents[i].name === a.document_name) matches.push(app.documents[i]);
        }
        if (matches.length === 0) return { ok: false, code: "document_not_found", message: 'No open document named "' + a.document_name + '"', suggested_next_tool: "list_documents" };
        if (matches.length > 1) {
            var ids = [];
            for (i = 0; i < matches.length; i++) ids.push(matches[i].id);
            return { ok: false, code: "ambiguous_name",
                message: 'Multiple open documents named "' + a.document_name + '". Use document_id instead.',
                suggested_next_tool: "list_documents", suggested_args: { matching_document_ids: ids } };
        }
        target = matches[0];
    }
    app.activeDocument = target;
    return {
        ok: true,
        summary: 'Active document set to "' + target.name + '"',
        details: { activated: { id: target.id, name: target.name }, context: getContextInfo() },
        next_suggested_tool: "get_document_info"
    };
}

/**
 * @tool save_document
 * @desc Save the active document to disk in PSD, JPEG, or PNG format (saves a copy; the open document keeps its own file).
 *
 * Use when: user requests export/save with a specific path and format.
 * Do NOT use when: web-optimized resize+sharpen pipeline is needed — use recipe_prepare_for_web.
 *
 * Returns: confirmation with saved path and format.
 * Preconditions: active document; path required. Side effects: writes file to disk.
 * @param path string Full path where to save the document
 * @param format string? File format: PSD, JPEG or PNG (default PSD)
 * @param quality number? Quality for JPEG, 1-12 (default 8)
 */
function save_document(a) {
    var doc = __mcp_requireDoc();
    if (!a.path) throw new Error("path is required");
    var format = a.format ? String(a.format).toUpperCase() : "PSD";
    var quality = a.quality === undefined ? 8 : a.quality;
    if (quality < 1 || quality > 12) throw new Error("quality must be 1-12");
    var file = new File(a.path);
    var opts;
    if (format === "JPEG") {
        opts = new JPEGSaveOptions();
        opts.quality = Math.round(quality);
        opts.embedColorProfile = true;
    } else if (format === "PNG") {
        opts = new PNGSaveOptions();
        opts.compression = 9;
    } else if (format === "PSD") {
        opts = new PhotoshopSaveOptions();
        opts.embedColorProfile = true;
    } else {
        throw new Error("format must be PSD, JPEG or PNG");
    }
    doc.saveAs(file, opts, true);
    return { ok: true, summary: "Document saved as " + format + " to: " + file.fsName, path: file.fsName, format: format };
}

/**
 * @tool close_document
 * @desc Close a Photoshop document tab. Defaults to the active document; pass document_id to close a specific open file.
 *
 * Use when: the user is done with a file, or when cleaning up extra open tabs after list_documents.
 * Do NOT use when: you only need to switch tabs — use set_active_document.
 *
 * Returns: confirmation that the document closed.
 * Preconditions: target document is open. Side effects: closes that tab; save=true writes unsaved changes first.
 * @param save boolean? Whether to save changes before closing (default false)
 * @param document_id number? Id from list_documents (default: the active document)
 */
function close_document(a) {
    var doc = __mcp_requireDoc();
    if (a.document_id !== undefined && a.document_id !== null) {
        doc = null;
        for (var i = 0; i < app.documents.length; i++) {
            if (app.documents[i].id === a.document_id) { doc = app.documents[i]; break; }
        }
        if (!doc) throw new Error("No open document with id " + a.document_id);
    }
    var name = doc.name;
    doc.close(a.save ? SaveOptions.SAVECHANGES : SaveOptions.DONOTSAVECHANGES);
    return { ok: true, closed: true, name: name,
        summary: a.save ? "Document closed and saved" : "Document closed without saving", context: getContextInfo() };
}
