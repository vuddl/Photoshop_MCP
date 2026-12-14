// Shared runtime for the tool library in this folder. The server sends this file, then the
// tool's own file, then one __mcp_call(...) line. ExtendScript is ES3: no let/const/arrows,
// no JSON, no Array.prototype.indexOf/map/forEach.
// Tools ported from alisaitteke/photoshop-mcp (MIT, Copyright (c) 2026 Ali Sait Teke).

function s2t(s) { return stringIDToTypeID(s); }
function c2t(s) { return charIDToTypeID(s); }

function __mcp_json(v) {
    if (v === null || v === undefined) return "null";
    var t = typeof v;
    if (t === "number") return isFinite(v) ? String(v) : "null";
    if (t === "boolean") return String(v);
    if (t === "string") {
        return '"' + v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")
            .replace(/\r/g, "\\r").replace(/\t/g, "\\t").replace(/[\x00-\x1f]/g, " ") + '"';
    }
    if (v instanceof Array) {
        var a = [];
        for (var i = 0; i < v.length; i++) a.push(__mcp_json(v[i]));
        return "[" + a.join(",") + "]";
    }
    if (t === "object") {
        if (v instanceof UnitValue) return String(v.value);
        var o = [];
        for (var k in v) {
            if (v.hasOwnProperty(k) && typeof v[k] !== "function") o.push(__mcp_json(k) + ":" + __mcp_json(v[k]));
        }
        return "{" + o.join(",") + "}";
    }
    return __mcp_json(String(v));
}

// Summary of the open document, attached to many results.
function getContextInfo() {
    var c = { hasDocument: app.documents.length > 0, openDocumentCount: app.documents.length };
    if (!c.hasDocument) return c;
    try {
        var d = app.activeDocument;
        c.document = { id: d.id, name: d.name, width: d.width.as("px"), height: d.height.as("px"),
            resolution: d.resolution, colorMode: String(d.mode), layerCount: d.layers.length };
        try { c.activeLayer = { name: d.activeLayer.name, kind: String(d.activeLayer.kind) }; } catch (e) {}
    } catch (e2) {}
    return c;
}

function __mcp_requireDoc() {
    if (app.documents.length === 0) throw new Error("No active document");
    return app.activeDocument;
}

var __mcp_g = {};

// A tool that throws or returns ok:false still leaves its history step: delete it, which also
// undoes any partial change.
function __mcp_dropStep(hdoc, history, h0, n0) {
    try {
        if (hdoc && hdoc.activeHistoryState.name === history && (hdoc.historyStates.length > h0 || n0 !== history)) {
            app.activeDocument = hdoc;
            var hr = new ActionReference();
            hr.putProperty(c2t("HstS"), c2t("CrnH"));
            var hd = new ActionDescriptor();
            hd.putReference(c2t("null"), hr);
            executeAction(c2t("Dlt "), hd, DialogModes.NO);
        }
    } catch (e) {}
}

// Runs one tool with pixel/point units and no dialogs, restores the user's settings, and
// returns the result as JSON text ("ERROR: ..." when it throws). With history, the whole
// tool is one step in the History panel (one Ctrl+Z).
function __mcp_call(fn, args, history) {
    var ru = null, tu = null, dd = null;
    try { ru = app.preferences.rulerUnits; tu = app.preferences.typeUnits; } catch (e) {}
    try { dd = app.displayDialogs; app.displayDialogs = DialogModes.NO; } catch (e) {}
    var hdoc = null, h0 = 0, n0 = "";
    try {
        try { app.preferences.rulerUnits = Units.PIXELS; app.preferences.typeUnits = TypeUnits.POINTS; } catch (e) {}
        __mcp_g = { fn: fn, args: args || {}, result: undefined };
        if (history && app.documents.length > 0) {
            hdoc = app.activeDocument;
            try { h0 = hdoc.historyStates.length; n0 = hdoc.activeHistoryState.name; } catch (e) {}
            hdoc.suspendHistory(history, "__mcp_g.result = __mcp_g.fn(__mcp_g.args)");
        } else {
            __mcp_g.result = fn(__mcp_g.args);
        }
        var r = __mcp_g.result;
        if (r && r.ok === false) __mcp_dropStep(hdoc, history, h0, n0);
        return (typeof r === "string") ? r : __mcp_json(r === undefined ? { ok: true } : r);
    } catch (err) {
        __mcp_dropStep(hdoc, history, h0, n0);
        return "ERROR: " + (err.message || String(err)) + (err.line ? " (line " + err.line + ")" : "");
    } finally {
        try { if (ru !== null) app.preferences.rulerUnits = ru; if (tu !== null) app.preferences.typeUnits = tu; } catch (e) {}
        try { if (dd !== null) app.displayDialogs = dd; } catch (e) {}
    }
}
