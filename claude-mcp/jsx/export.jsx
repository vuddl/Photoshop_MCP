// Artboard helpers (ExtendScript has no Artboard class: artboards are LayerSets with the
// Action Manager keys artboardEnabled + artboard.artboardRect).
function _export_num(d, k) {
    try { return d.getDouble(k); } catch (e) {}
    try { return d.getUnitDoubleValue(k); } catch (e2) {}
    return 0;
}

function _export_isArtboard(id) {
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
function _export_activeId() {
    try {
        var layer = app.activeDocument.activeLayer;
        while (layer) {
            if (layer.typename === "LayerSet" && _export_isArtboard(layer.id)) return layer.id;
            if (!layer.parent || layer.parent.typename === "Document") break;
            layer = layer.parent;
        }
    } catch (e) {}
    return null;
}

function _export_list() {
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
    var activeId = _export_activeId();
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
            var left = _export_num(rect, s2t("left")), top = _export_num(rect, s2t("top"));
            var right = _export_num(rect, s2t("right")), bottom = _export_num(rect, s2t("bottom"));
            abs.push({ id: id, name: name, left: left, top: top, right: right, bottom: bottom,
                width: right - left, height: bottom - top, is_active: activeId !== null && id === activeId });
        } catch (eSkip) {}
    }
    return abs;
}

// By id (number) or unique name; {ambiguous:true,...} when several share the name; null if none.
function _export_find(id, name) {
    var abs = _export_list();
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
function _export_dupCrop(ab) {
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
function _export_exportDoc(doc, outFile, format, quality) {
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

function _export_quality(q) {
    return (typeof q === "number" && isFinite(q)) ? Math.max(0, Math.min(100, Math.round(q))) : 80;
}

function _export_format(f) {
    var u = f ? String(f).toUpperCase() : "PNG";
    if (u !== "PNG" && u !== "JPEG" && u !== "WEBP" && u !== "AVIF") throw new Error("format must be PNG, JPEG, WEBP or AVIF");
    return u;
}

/**
 * @tool export_as
 * @desc Export a copy of the active document as PNG, JPEG, WebP or AVIF without changing the open document. WebP/AVIF require Photoshop 23.2+/recent builds and return a clear error when unsupported.
 *
 * Users often say: export for web, save as webp, quick export png.
 *
 * Use when: web-ready delivery formats are needed (WebP/AVIF/modern pipelines), or one artboard from a multi-screen file.
 * Do NOT use when: saving the working document itself — use save_document. For every artboard at once use export_artboards.
 *
 * Returns: JSON { ok, summary, details: { path, format, method, artboard_id? } }.
 * Preconditions: active document. Side effects: writes one file to path. Optional artboard_id exports only that board (duplicate + crop).
 * @param path string Absolute output file path (extension should match format)
 * @param format string? Export format: PNG, JPEG, WEBP or AVIF (default PNG)
 * @param quality number? Quality 0-100 for JPEG/WebP/AVIF (default 80)
 * @param artboard_id number? Artboard layer id from list_artboards — export that board only instead of the full canvas
 */
function export_as(a) {
    var doc = __mcp_requireDoc();
    var path = typeof a.path === "string" ? a.path.replace(/^\s+|\s+$/g, "") : "";
    if (!path) throw new Error("path parameter is required");
    var format = _export_format(a.format);
    var q = _export_quality(a.quality);
    var abId = (typeof a.artboard_id === "number" && isFinite(a.artboard_id)) ? Math.floor(a.artboard_id) : null;
    if (abId !== null) {
        var ab = _export_find(abId, null);
        if (!ab || ab.ambiguous) {
            return { ok: false, code: "artboard_not_found", message: "No artboard with id " + abId, suggested_next_tool: "list_artboards" };
        }
        doc = _export_dupCrop(ab);
    }
    var outFile = new File(path);
    var res;
    try {
        res = _export_exportDoc(doc, outFile, format, q);
    } finally {
        if (abId !== null) { try { doc.close(SaveOptions.DONOTSAVECHANGES); } catch (eClose) {} }
    }
    if (res.ok === false) return res;
    var details = { path: outFile.fsName, format: format, method: res.method };
    if (abId !== null) details.artboard_id = abId;
    return { ok: true, summary: "Exported " + format + " to " + outFile.fsName, details: details, next_suggested_tool: "preview" };
}
