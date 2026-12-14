// Artboard helpers (ExtendScript has no Artboard class: artboards are LayerSets with the
// Action Manager keys artboardEnabled + artboard.artboardRect).
function _artboard_num(d, k) {
    try { return d.getDouble(k); } catch (e) {}
    try { return d.getUnitDoubleValue(k); } catch (e2) {}
    return 0;
}

function _artboard_isArtboard(id) {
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
function _artboard_activeId() {
    try {
        var layer = app.activeDocument.activeLayer;
        while (layer) {
            if (layer.typename === "LayerSet" && _artboard_isArtboard(layer.id)) return layer.id;
            if (!layer.parent || layer.parent.typename === "Document") break;
            layer = layer.parent;
        }
    } catch (e) {}
    return null;
}

function _artboard_list() {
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
    var activeId = _artboard_activeId();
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
            var left = _artboard_num(rect, s2t("left")), top = _artboard_num(rect, s2t("top"));
            var right = _artboard_num(rect, s2t("right")), bottom = _artboard_num(rect, s2t("bottom"));
            abs.push({ id: id, name: name, left: left, top: top, right: right, bottom: bottom,
                width: right - left, height: bottom - top, is_active: activeId !== null && id === activeId });
        } catch (eSkip) {}
    }
    return abs;
}

// By id (number) or unique name; {ambiguous:true,...} when several share the name; null if none.
function _artboard_find(id, name) {
    var abs = _artboard_list();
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

// Duplicate of the active document cropped to one artboard's rect. Caller closes it.
function _artboard_dupCrop(ab) {
    var dup = app.activeDocument.duplicate();
    var w = dup.width.as("px"), h = dup.height.as("px");
    var left = Math.max(0, Math.min(w - 1, ab.left));
    var top = Math.max(0, Math.min(h - 1, ab.top));
    var right = Math.max(left + 1, Math.min(w, ab.right));
    var bottom = Math.max(top + 1, Math.min(h, ab.bottom));
    dup.crop([new UnitValue(left, "px"), new UnitValue(top, "px"), new UnitValue(right, "px"), new UnitValue(bottom, "px")]);
    return dup;
}

// PNG/JPEG via Save for Web; WEBP/AVIF via native Save As (PS 23.2+ only).
function _artboard_exportDoc(doc, outFile, format, quality) {
    if (format === "PNG" || format === "JPEG") {
        var opts = new ExportOptionsSaveForWeb();
        if (format === "PNG") {
            opts.format = SaveDocumentType.PNG;
            opts.PNG8 = false;
        } else {
            opts.format = SaveDocumentType.JPEG;
            opts.quality = quality;
        }
        doc.exportDocument(outFile, ExportType.SAVEFORWEB, opts);
        return { ok: true, method: "save_for_web" };
    }
    var names = format === "WEBP" ? ["WebPSaveOptions"] : ["AVIFSaveOptions", "AvifSaveOptions"];
    var lastError = "class not found";
    for (var c = 0; c < names.length; c++) {
        try {
            var Ctor = $.global[names[c]];
            if (!Ctor) continue;
            var o = new Ctor();
            try { o.quality = quality; } catch (eQ) {}
            doc.saveAs(outFile, o, true, Extension.LOWERCASE);
            return { ok: true, method: "native_save_as" };
        } catch (eSave) {
            lastError = eSave.message || String(eSave);
        }
    }
    return { ok: false, code: "version_unsupported",
        message: format + " export not available in this Photoshop build: " + lastError,
        suggested_next_tool: "save_document" };
}

function _artboard_quality(q) {
    return (typeof q === "number" && isFinite(q)) ? Math.max(0, Math.min(100, Math.round(q))) : 80;
}

function _artboard_format(f) {
    var u = f ? String(f).toUpperCase() : "PNG";
    if (u !== "PNG" && u !== "JPEG" && u !== "WEBP" && u !== "AVIF") throw new Error("format must be PNG, JPEG, WEBP or AVIF");
    return u;
}

function _artboard_safeName(name) {
    var s = String(name), out = "", bad = '\\/:*?"<>|';
    for (var i = 0; i < s.length; i++) {
        var ch = s.charAt(i);
        out += bad.indexOf(ch) >= 0 ? "_" : ch;
    }
    return out;
}

function _artboard_make(left, top, right, bottom, name) {
    function putName(desc) {
        if (!name) return;
        var using = new ActionDescriptor();
        using.putString(c2t("Nm  "), name);
        desc.putObject(c2t("Usng"), s2t("artboardSection"), using);
    }
    try {
        var desc = new ActionDescriptor();
        var ref = new ActionReference();
        ref.putClass(s2t("artboardSection"));
        desc.putReference(s2t("null"), ref);
        putName(desc);
        var rect = new ActionDescriptor();
        rect.putDouble(s2t("top"), top);
        rect.putDouble(s2t("left"), left);
        rect.putDouble(s2t("bottom"), bottom);
        rect.putDouble(s2t("right"), right);
        desc.putObject(s2t("artboardRect"), s2t("classFloatRect"), rect);
        executeAction(s2t("make"), desc, DialogModes.NO);
        return;
    } catch (eFloat) {}
    var d2 = new ActionDescriptor();
    var r2 = new ActionReference();
    r2.putClass(s2t("artboardSection"));
    d2.putReference(s2t("null"), r2);
    putName(d2);
    var rect2 = new ActionDescriptor();
    rect2.putUnitDouble(c2t("Top "), c2t("#Pxl"), top);
    rect2.putUnitDouble(c2t("Left"), c2t("#Pxl"), left);
    rect2.putUnitDouble(c2t("Btom"), c2t("#Pxl"), bottom);
    rect2.putUnitDouble(c2t("Rght"), c2t("#Pxl"), right);
    d2.putObject(s2t("artboardRect"), s2t("rectangle"), rect2);
    executeAction(s2t("make"), d2, DialogModes.NO);
}

/**
 * @tool list_artboards
 * @desc List artboards in the active document with id, name, pixel bounds, and which one contains the active layer.
 *
 * Users often say: artboards, multi-screen, iPhone and iPad frames, device layouts.
 *
 * Use when: the document is an artboard file (UI/multi-screen) and you need artboard_id before export or edits.
 * Do NOT use when: listing open document tabs — use list_documents.
 *
 * Returns: JSON { ok, summary, details: { count, artboards[] } }. Empty list if the document has no artboards.
 * Preconditions: active document. Side effects: none.
 */
function list_artboards(a) {
    __mcp_requireDoc();
    var abs = _artboard_list();
    return {
        ok: true,
        summary: abs.length === 0 ? "No artboards in the active document" : abs.length + " artboard(s)",
        details: { count: abs.length, artboards: abs, context: getContextInfo() },
        next_suggested_tool: abs.length === 0 ? "create_artboard" : "export_artboards"
    };
}

/**
 * @tool create_artboard
 * @desc Create a Photoshop artboard (AM artboardSection) at an explicit origin or placed to the right of existing artboards.
 *
 * Users often say: add iPhone frame, new artboard, multi-screen layout.
 *
 * Use when: building a multi-device / multi-screen document. First artboard converts a regular canvas into an artboard document.
 * Do NOT use when: you only need a new document tab — use create_document.
 *
 * Returns: JSON { ok, summary, details: { artboard, count } }.
 * Preconditions: active document. Side effects: adds an artboard layer group.
 * @param width number Artboard width in pixels (>= 1)
 * @param height number Artboard height in pixels (>= 1)
 * @param name string? Artboard name (default Artboard)
 * @param left number? Left origin in pixels (default: 32px to the right of existing artboards, or 0)
 * @param top number? Top origin in pixels (default: aligned with existing artboards, or 0)
 * @history Create Artboard
 */
function create_artboard(a) {
    var doc = __mcp_requireDoc();
    if (typeof a.width !== "number" || !(a.width >= 1) || typeof a.height !== "number" || !(a.height >= 1)) {
        return { ok: false, code: "invalid_arguments", message: "width and height must be positive pixel sizes" };
    }
    var w = Math.round(a.width), h = Math.round(a.height);
    var name = (typeof a.name === "string" && a.name.replace(/^\s+|\s+$/g, "")) ? a.name.replace(/^\s+|\s+$/g, "") : "Artboard";
    var left, top;
    if (typeof a.left === "number" && typeof a.top === "number") {
        left = a.left; top = a.top;
    } else {
        var abs0 = _artboard_list();
        left = 0; top = 0;
        if (abs0.length > 0) {
            var maxRight = abs0[0].right, minTop = abs0[0].top;
            for (var i = 1; i < abs0.length; i++) {
                if (abs0[i].right > maxRight) maxRight = abs0[i].right;
                if (abs0[i].top < minTop) minTop = abs0[i].top;
            }
            left = maxRight + 32; top = minTop;
        }
        if (typeof a.left === "number") left = a.left;
        if (typeof a.top === "number") top = a.top;
    }
    try { var bg = doc.backgroundLayer; if (bg) bg.isBackgroundLayer = false; } catch (eBg) {}
    try {
        _artboard_make(left, top, left + w, top + h, name);
    } catch (eMake) {
        return { ok: false, code: "version_unsupported", message: "Could not create artboard: " + (eMake.message || String(eMake)),
            suggested_next_tool: "get_capabilities" };
    }
    var layer = doc.activeLayer;
    try { layer.name = name; } catch (eName) {}
    var abs = _artboard_list();
    var created = null;
    try { created = _artboard_find(layer.id, null); } catch (eFind) {}
    return {
        ok: true,
        summary: 'Created artboard "' + (created ? created.name : name) + '" (' + w + "x" + h + ")",
        details: {
            artboard: created || { id: layer.id, name: layer.name, left: left, top: top, right: left + w, bottom: top + h, width: w, height: h, is_active: true },
            artboards: abs, count: abs.length, context: getContextInfo()
        },
        next_suggested_tool: "preview"
    };
}

/**
 * @tool set_active_artboard
 * @desc Select an artboard layer group by artboard_id (preferred) or unique name so subsequent edits and Select All target that board.
 *
 * Use when: switching between device frames in an artboard document.
 * Do NOT use when: switching document tabs — use set_active_document.
 *
 * Returns: JSON { ok, summary, details: { artboard } }.
 * Preconditions: target artboard exists (list_artboards). Side effects: changes the active layer.
 * @param artboard_id number? Layer id from list_artboards / get_state
 * @param name string? Exact artboard name (ambiguous if duplicates — use artboard_id)
 */
function set_active_artboard(a) {
    __mcp_requireDoc();
    var id = (typeof a.artboard_id === "number" && isFinite(a.artboard_id)) ? Math.floor(a.artboard_id) : undefined;
    var name = (typeof a.name === "string" && a.name.replace(/^\s+|\s+$/g, "")) ? a.name.replace(/^\s+|\s+$/g, "") : undefined;
    if (id === undefined && !name) {
        return { ok: false, code: "invalid_arguments", message: "Provide artboard_id or name", suggested_next_tool: "list_artboards" };
    }
    var found = _artboard_find(id, name);
    if (!found) return { ok: false, code: "artboard_not_found", message: "Artboard not found", suggested_next_tool: "list_artboards" };
    if (found.ambiguous) {
        return { ok: false, code: "ambiguous_name", message: 'Multiple artboards named "' + found.name + '" — use artboard_id',
            suggested_next_tool: "list_artboards" };
    }
    var desc = new ActionDescriptor();
    var ref = new ActionReference();
    ref.putIdentifier(s2t("layer"), found.id);
    desc.putReference(c2t("null"), ref);
    desc.putBoolean(c2t("MkVs"), false);
    executeAction(c2t("slct"), desc, DialogModes.NO);
    var abs = _artboard_list();
    var current = _artboard_find(found.id, null);
    return {
        ok: true,
        summary: 'Active artboard is "' + found.name + '"',
        details: { artboard: current || found, artboards: abs, context: getContextInfo() },
        next_suggested_tool: "preview"
    };
}

/**
 * @tool export_artboards
 * @desc Export every artboard in the active document to a folder (duplicate + crop to artboardRect, then PNG/JPEG/WebP/AVIF).
 *
 * Users often say: export all artboards, multi-screen PNG.
 *
 * Use when: delivering one file per artboard.
 * Do NOT use when: exporting the whole canvas once — use export_as.
 *
 * Returns: JSON { ok, summary, details: { exported[], failed[], folder } }.
 * Preconditions: document with at least one artboard. Side effects: writes files; does not modify the original. WebP/AVIF need Photoshop 23.2+.
 * @param folder string Absolute output folder (created if missing)
 * @param format string? Export format: PNG, JPEG, WEBP or AVIF (default PNG)
 * @param quality number? Quality 0-100 for JPEG/WebP/AVIF (default 80)
 */
function export_artboards(a) {
    __mcp_requireDoc();
    var folderPath = typeof a.folder === "string" ? a.folder.replace(/^\s+|\s+$/g, "") : "";
    if (!folderPath) return { ok: false, code: "invalid_arguments", message: "folder parameter is required" };
    var format = _artboard_format(a.format);
    var q = _artboard_quality(a.quality);
    var ext = format === "JPEG" ? "jpg" : format.toLowerCase();
    var abs = _artboard_list();
    if (abs.length === 0) {
        return { ok: false, code: "artboard_not_found", message: "Document has no artboards", suggested_next_tool: "create_artboard" };
    }
    var folder = new Folder(folderPath);
    if (!folder.exists && !folder.create()) throw new Error("Cannot create folder: " + folderPath);
    var used = {}, exported = [], failed = [];
    for (var i = 0; i < abs.length; i++) {
        var ab = abs[i];
        var base = _artboard_safeName(ab.name || ("Artboard_" + ab.id));
        if (used[base]) base = base + "_" + ab.id;
        used[base] = true;
        var dup = null;
        try {
            dup = _artboard_dupCrop(ab);
            var outFile = new File(folder.fsName + "/" + base + "." + ext);
            var res = _artboard_exportDoc(dup, outFile, format, q);
            dup.close(SaveOptions.DONOTSAVECHANGES);
            dup = null;
            if (res.ok === false) failed.push({ id: ab.id, name: ab.name, error: res.message });
            else exported.push({ id: ab.id, name: ab.name, path: outFile.fsName, method: res.method });
        } catch (eExp) {
            if (dup) { try { dup.close(SaveOptions.DONOTSAVECHANGES); } catch (eClose) {} }
            failed.push({ id: ab.id, name: ab.name, error: eExp.message || String(eExp) });
        }
    }
    if (exported.length === 0) {
        return { ok: false, code: "version_unsupported",
            message: "No artboards exported. First error: " + (failed.length ? failed[0].error : "unknown"),
            suggested_next_tool: "export_as" };
    }
    return {
        ok: true,
        summary: "Exported " + exported.length + " artboard(s) to " + folder.fsName,
        details: { count: exported.length, exported: exported, failed: failed, folder: folder.fsName, format: format, context: getContextInfo() },
        next_suggested_tool: "preview"
    };
}
