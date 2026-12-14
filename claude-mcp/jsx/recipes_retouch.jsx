// Retouch recipes (ported from src/tools/recipes/*.ts, RECIPE_ACTION_HELPERS and the mask/curves helpers).
// Each library file is sent alone with common.jsx, so the few generative helpers that
// recipe_remove_distraction and recipe_sky_blend need are copied from generative.jsx.

function _recipes_retouch_num(a, key, min, max, def) {
    var v = a[key];
    if (v === undefined) return def;
    if (typeof v !== "number" || !isFinite(v) || v < min || v > max) throw new Error(key + " must be a number " + min + "-" + max);
    return Math.round(v);
}

function _recipes_retouch_enum(a, key, options, def) {
    var v = a[key];
    if (v === undefined) return def;
    v = String(v).replace(/^\s+|\s+$/g, "").toLowerCase();
    for (var i = 0; i < options.length; i++) if (options[i] === v) return v;
    throw new Error(key + " must be one of " + options.join(", "));
}

// One History step for recipes that cannot use @history (their generative branch must not be suspended).
var _recipes_retouch_g = {};
function _recipes_retouch_suspended(name, fn, arg) {
    _recipes_retouch_g = { fn: fn, arg: arg, result: undefined };
    app.activeDocument.suspendHistory(name, "_recipes_retouch_g.result = _recipes_retouch_g.fn(_recipes_retouch_g.arg)");
    return _recipes_retouch_g.result;
}

function _recipes_retouch_genMajorOk() {
    return parseInt(app.version, 10) >= 25;
}

function _recipes_retouch_historyIndex(doc) {
    try {
        if (doc.activeHistoryState && doc.activeHistoryState.index != null) return doc.activeHistoryState.index;
    } catch (e) {}
    try { return doc.historyStates.length; } catch (e2) {}
    return 0;
}

function _recipes_retouch_genWait(doc, baselineHist, maxWaitMs) {
    var waited = 0, step = 500;
    while (waited < maxWaitMs) {
        try {
            if (doc.historyStates.length > baselineHist + 1) {
                return { completed: true, waited_ms: waited, history_states: doc.historyStates.length };
            }
        } catch (e) {}
        $.sleep(step);
        waited += step;
    }
    return { completed: false, waited_ms: waited, history_states: doc.historyStates.length };
}

// Copy of _generative_syntheticFill (Firefly in-painting).
function _recipes_retouch_syntheticFill(doc, prompt) {
    try { var bg = doc.backgroundLayer; if (bg) bg.isBackgroundLayer = false; } catch (eBg) {}
    var last = "";
    var withOptions = [false, true];
    for (var i = 0; i < withOptions.length; i++) {
        try {
            var desc = new ActionDescriptor();
            var ref = new ActionReference();
            ref.putEnumerated(s2t("document"), s2t("ordinal"), s2t("targetEnum"));
            desc.putReference(s2t("null"), ref);
            try { desc.putInteger(s2t("documentID"), doc.id); } catch (eDoc) {}
            try { desc.putInteger(s2t("layerID"), doc.activeLayer.id); } catch (eLayer) {}
            desc.putString(s2t("prompt"), prompt);
            desc.putString(s2t("serviceID"), "clio");
            desc.putEnumerated(s2t("workflowType"), s2t("genWorkflow"), s2t("in_painting"));
            if (withOptions[i]) {
                var clio = new ActionDescriptor();
                clio.putString(s2t("gi_PROMPT"), prompt);
                clio.putString(s2t("gi_MODE"), "ginp");
                var opts = new ActionDescriptor();
                opts.putObject(s2t("clio"), s2t("clio"), clio);
                desc.putObject(s2t("serviceOptionsList"), s2t("null"), opts);
            }
            executeAction(s2t("syntheticFill"), desc, DialogModes.NO);
            return withOptions[i] ? "syntheticFill_clio" : "syntheticFill";
        } catch (eFill) {
            last = eFill.message || String(eFill);
        }
    }
    throw new Error(last || "syntheticFill failed");
}

function _recipes_retouch_ensureRaster() {
    var doc = app.activeDocument;
    var layer = doc.activeLayer;
    if (layer.typename === "LayerSet") throw new Error("Active item is a layer group — select a raster layer first.");
    var kind = layer.kind;
    if (kind === LayerKind.NORMAL) {
        if (layer.isBackgroundLayer) {
            try { layer.isBackgroundLayer = false; } catch (eBg) {}
        }
        return layer;
    }
    if (kind === LayerKind.TEXT) {
        layer.rasterize(RasterizeType.TEXTCONTENTS);
        return doc.activeLayer;
    }
    if (kind === LayerKind.SMARTOBJECT) {
        var desc = new ActionDescriptor();
        var ref = new ActionReference();
        ref.putEnumerated(s2t("layer"), s2t("ordinal"), s2t("targetEnum"));
        desc.putReference(s2t("null"), ref);
        executeAction(s2t("rasterizePlaced"), desc, DialogModes.NO);
        return doc.activeLayer;
    }
    try { layer.rasterize(RasterizeType.ENTIRELAYER); } catch (e) {}
    return doc.activeLayer;
}

// High = original minus blurred low (Apply Image, subtract, scale 2, offset 128); two descriptor forms.
function _recipes_retouch_highFromLow(lowLayer, highLayer) {
    app.activeDocument.activeLayer = highLayer;
    var lastError = null;
    try {
        var applyDesc = new ActionDescriptor();
        var calcDesc = new ActionDescriptor();
        var srcRef = new ActionReference();
        srcRef.putEnumerated(s2t("channel"), s2t("channel"), s2t("RGB"));
        srcRef.putName(s2t("layer"), lowLayer.name);
        calcDesc.putReference(s2t("to"), srcRef);
        calcDesc.putEnumerated(s2t("calculation"), s2t("calculationType"), s2t("subtract"));
        calcDesc.putDouble(s2t("scale"), 2);
        calcDesc.putInteger(s2t("offset"), 128);
        applyDesc.putObject(s2t("with"), s2t("calculation"), calcDesc);
        executeAction(s2t("applyImageEvent"), applyDesc, DialogModes.NO);
        return;
    } catch (eString) {
        lastError = eString;
    }
    try {
        var applyDesc2 = new ActionDescriptor();
        var srcDesc = new ActionDescriptor();
        var srcRef2 = new ActionReference();
        srcRef2.putName(c2t("Lyr "), lowLayer.name);
        srcDesc.putReference(c2t("T   "), srcRef2);
        srcDesc.putEnumerated(c2t("Clcl"), c2t("Clcn"), c2t("Sbtr"));
        srcDesc.putInteger(c2t("Scl "), 2);
        srcDesc.putInteger(c2t("Ofst"), 128);
        applyDesc2.putObject(c2t("With"), c2t("Clcl"), srcDesc);
        executeAction(c2t("AppI"), applyDesc2, DialogModes.NO);
        return;
    } catch (eNested) {
        lastError = eNested;
    }
    throw lastError || new Error("Apply Image failed");
}

function _recipes_retouch_hueSatLayer(hue, saturation, lightness, colorize) {
    var desc = new ActionDescriptor();
    var ref = new ActionReference();
    ref.putClass(s2t("adjustmentLayer"));
    desc.putReference(s2t("null"), ref);
    var using = new ActionDescriptor();
    var typeDesc = new ActionDescriptor();
    typeDesc.putEnumerated(s2t("presetKind"), s2t("presetKindType"), s2t("presetKindCustom"));
    typeDesc.putBoolean(c2t("Clrz"), colorize);
    var adjustments = new ActionList();
    var adjustment = new ActionDescriptor();
    adjustment.putInteger(c2t("H   "), hue);
    adjustment.putInteger(c2t("Strt"), saturation);
    adjustment.putInteger(c2t("Lght"), lightness);
    adjustments.putObject(c2t("Hsrt"), adjustment);
    typeDesc.putList(c2t("Adjs"), adjustments);
    using.putObject(s2t("type"), s2t("hueSaturation"), typeDesc);
    desc.putObject(s2t("using"), s2t("adjustmentLayer"), using);
    executeAction(s2t("make"), desc, DialogModes.NO);
    return app.activeDocument.activeLayer;
}

// Curves adjustment layer, their "auto_tone" preset (black point 12, white point 243).
function _recipes_retouch_autoToneCurves() {
    var desc = new ActionDescriptor();
    var ref = new ActionReference();
    ref.putClass(s2t("adjustmentLayer"));
    desc.putReference(s2t("null"), ref);
    var using = new ActionDescriptor();
    var curvesAdjust = new ActionDescriptor();
    var curvesAdjustments = new ActionList();
    var curvesPair = new ActionDescriptor();
    var curvesPoints = new ActionList();
    var ptBlack = new ActionDescriptor();
    var ptWhite = new ActionDescriptor();
    ptBlack.putDouble(c2t("Hrzn"), 12);
    ptBlack.putDouble(c2t("Vrtc"), 0);
    ptWhite.putDouble(c2t("Hrzn"), 243);
    ptWhite.putDouble(c2t("Vrtc"), 255);
    curvesPoints.putObject(c2t("Pnt "), ptBlack);
    curvesPoints.putObject(c2t("Pnt "), ptWhite);
    curvesPair.putList(c2t("Crv "), curvesPoints);
    var channelRef = new ActionReference();
    channelRef.putEnumerated(c2t("Chnl"), c2t("Chnl"), c2t("Cmps"));
    curvesPair.putReference(c2t("Chnl"), channelRef);
    curvesAdjustments.putObject(c2t("CrvA"), curvesPair);
    curvesAdjust.putList(c2t("Adjs"), curvesAdjustments);
    using.putObject(s2t("type"), s2t("curves"), curvesAdjust);
    desc.putObject(s2t("using"), s2t("adjustmentLayer"), using);
    executeAction(s2t("make"), desc, DialogModes.NO);
    return app.activeDocument.activeLayer;
}

function _recipes_retouch_hasLayerMask() {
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

function _recipes_retouch_makeMask(maskMode) {
    var desc = new ActionDescriptor();
    var atRef = new ActionReference();
    desc.putClass(s2t("new"), s2t("channel"));
    atRef.putEnumerated(s2t("channel"), s2t("channel"), s2t("mask"));
    desc.putReference(s2t("at"), atRef);
    desc.putEnumerated(s2t("using"), s2t("userMaskEnabled"), s2t(maskMode));
    executeAction(s2t("make"), desc, DialogModes.NO);
}

function _recipes_retouch_selectMaskChannel() {
    var selRef = new ActionReference();
    selRef.putEnumerated(c2t("Chnl"), c2t("Ordn"), c2t("Trgt"));
    var selDesc = new ActionDescriptor();
    selDesc.putReference(c2t("null"), selRef);
    selDesc.putBoolean(c2t("MkVs"), true);
    executeAction(c2t("slct"), selDesc, DialogModes.NO);
}

function _recipes_retouch_point(x, y) {
    var desc = new ActionDescriptor();
    desc.putUnitDouble(c2t("Hrzn"), c2t("#Pxl"), x);
    desc.putUnitDouble(c2t("Vrtc"), c2t("#Pxl"), y);
    return desc;
}

function _recipes_retouch_stop(location, midPoint) {
    var desc = new ActionDescriptor();
    desc.putInteger(c2t("Lctn"), location);
    desc.putInteger(c2t("Mdpn"), midPoint);
    return desc;
}

function _recipes_retouch_gray(v) {
    var desc = new ActionDescriptor();
    desc.putDouble(c2t("Gry "), v);
    return desc;
}

// Linear white-to-black gradient on the active mask channel (StackSupport.jsx pattern).
function _recipes_retouch_gradientMask(fromX, fromY, toX, toY, reverse) {
    var args = new ActionDescriptor();
    args.putObject(c2t("From"), c2t("Pnt "), _recipes_retouch_point(fromX, fromY));
    args.putObject(c2t("T   "), c2t("Pnt "), _recipes_retouch_point(toX, toY));
    args.putEnumerated(c2t("Md  "), c2t("BlnM"), c2t("Nrml"));
    args.putEnumerated(c2t("Type"), c2t("GrdT"), c2t("Lnr "));
    args.putBoolean(c2t("Dthr"), true);
    args.putBoolean(c2t("UsMs"), true);
    args.putBoolean(c2t("Rvrs"), !!reverse);

    var gradDesc = new ActionDescriptor();
    gradDesc.putString(c2t("Nm  "), "Black, White");
    gradDesc.putEnumerated(c2t("GrdF"), c2t("GrdF"), c2t("CstS"));
    gradDesc.putDouble(c2t("Intr"), 4096.0);

    var colorList = new ActionList();
    var stopWhite = _recipes_retouch_stop(0, 50);
    stopWhite.putObject(c2t("Clr "), c2t("Grsc"), _recipes_retouch_gray(100.0));
    stopWhite.putEnumerated(c2t("Type"), c2t("Clry"), c2t("UsrS"));
    colorList.putObject(c2t("Clrt"), stopWhite);
    var stopBlack = _recipes_retouch_stop(4096, 50);
    stopBlack.putObject(c2t("Clr "), c2t("Grsc"), _recipes_retouch_gray(0.0));
    stopBlack.putEnumerated(c2t("Type"), c2t("Clry"), c2t("UsrS"));
    colorList.putObject(c2t("Clrt"), stopBlack);
    gradDesc.putList(c2t("Clrs"), colorList);

    var xferList = new ActionList();
    var xferA = _recipes_retouch_stop(0, 50);
    xferA.putUnitDouble(c2t("Opct"), c2t("#Prc"), 100.0);
    xferList.putObject(c2t("TrnS"), xferA);
    var xferB = _recipes_retouch_stop(4096, 50);
    xferB.putUnitDouble(c2t("Opct"), c2t("#Prc"), 100.0);
    xferList.putObject(c2t("TrnS"), xferB);
    gradDesc.putList(c2t("Trns"), xferList);

    args.putObject(c2t("Grad"), c2t("Grdn"), gradDesc);
    executeAction(c2t("Grdn"), args, DialogModes.NO);
}

// Gradient endpoints in percent of the document for a fade direction (their gradientMaskAxisPercents).
function _recipes_retouch_axis(direction, startPct, endPct) {
    if (direction === "bottom_to_top") return { fromH: 50, fromV: endPct, toH: 50, toV: startPct };
    if (direction === "top_to_bottom") return { fromH: 50, fromV: startPct, toH: 50, toV: endPct };
    if (direction === "left_to_right") return { fromH: startPct, fromV: 50, toH: endPct, toV: 50 };
    return { fromH: endPct, fromV: 50, toH: startPct, toV: 50 };
}

// Mask the active layer (revealAll if it has none) and paint the gradient on it. Shared by gradient_fade and sky_blend.
function _recipes_retouch_fadeMask(doc, layer, e) {
    var maskCreated = false;
    if (!_recipes_retouch_hasLayerMask()) {
        _recipes_retouch_makeMask("revealAll");
        maskCreated = true;
    }
    doc.activeLayer = layer;
    _recipes_retouch_selectMaskChannel();
    var docW = doc.width.as("px"), docH = doc.height.as("px");
    _recipes_retouch_gradientMask(docW * (e.fromH / 100.0), docH * (e.fromV / 100.0),
        docW * (e.toH / 100.0), docH * (e.toV / 100.0), false);
    try { doc.activeChannels = doc.componentChannels; } catch (eRestore) { doc.activeLayer = layer; }
    return maskCreated;
}

/**
 * @tool recipe_remove_background
 * @desc THE tool for "remove background" / "arka planı sil" / cut out / isolate subject. Call this once and stop. Unlocks a locked Background layer, then runs Photoshop native Remove Background (Select Subject / Color Range only if native is unavailable). One undo reverts everything.
 * Use when: the user wants the background gone. Hair, busy interiors, product shots — still this tool.
 * Do NOT rasterize, duplicate, hide layers, select_subject, create_layer_mask, or execute_script instead of this recipe.
 * Returns: { ok, summary, undo_history_states_consumed, details.method = remove_background | remove_layer_background | select_subject | color_range_fallback }.
 * Preconditions: an active document. Native Remove Background needs a current Photoshop; Select Subject fallback works on PS 2020+ (better on 23+).
 * Side effects: may unlock/rename the Background layer; attaches a pixel mask; no pixels destroyed; one undo reverts everything.
 * @param feather_px number? Edge feather in pixels (0-20). 0 = hard edge (default, product shots), 1-3 = soft edge for portraits.
 * @param keep_shadow boolean? Reserved for a future iteration; recorded in the response but no shadow layer is created yet (default false).
 * @history Remove Background
 */
function recipe_remove_background(a) {
    var feather = _recipes_retouch_num(a, "feather_px", 0, 20, 0);
    var keepShadow = a.keep_shadow === true;
    var doc = __mcp_requireDoc();
    var layer = doc.activeLayer;
    var convertedBackground = false;
    if (layer.isBackgroundLayer) {
        try {
            var previousName = String(layer.name);
            layer.isBackgroundLayer = false;
            convertedBackground = true;
            layer = doc.activeLayer;
            if (previousName === "Background" || layer.name === "Background" || layer.name === "Layer 0") layer.name = "Subject";
        } catch (eBg) {
            return { ok: false, code: "no_active_layer", message: "Could not unlock the Background layer.", suggested_next_tool: "get_state" };
        }
    }

    function sampleRgb(x, y) {
        var sampler = doc.colorSamplers.add([UnitValue(x, "px"), UnitValue(y, "px")]);
        try {
            var c = sampler.color.rgb;
            return { r: c.red, g: c.green, b: c.blue };
        } finally {
            sampler.remove();
        }
    }

    // Corner samples: is this a uniform (studio) backdrop?
    function detectStudio() {
        var w = doc.width.as("px"), h = doc.height.as("px"), inset = 5;
        if (w < inset * 2 || h < inset * 2) return { uniform: false, highKey: false, samples: [] };
        var pts = [[inset, inset], [w - inset, inset], [inset, h - inset], [w - inset, h - inset]];
        var samples = [];
        try {
            for (var i = 0; i < pts.length; i++) samples.push(sampleRgb(pts[i][0], pts[i][1]));
        } catch (eSample) {
            return { uniform: false, highKey: false, samples: samples };
        }
        var maxDelta = 0, avgL = 0, chroma = 0;
        for (var s = 0; s < samples.length; s++) {
            avgL += 0.2126 * samples[s].r + 0.7152 * samples[s].g + 0.0722 * samples[s].b;
            var mean = (samples[s].r + samples[s].g + samples[s].b) / 3;
            chroma = Math.max(chroma, Math.abs(samples[s].r - mean), Math.abs(samples[s].g - mean), Math.abs(samples[s].b - mean));
            for (var t = s + 1; t < samples.length; t++) {
                maxDelta = Math.max(maxDelta, Math.abs(samples[s].r - samples[t].r), Math.abs(samples[s].g - samples[t].g), Math.abs(samples[s].b - samples[t].b));
            }
        }
        avgL = avgL / samples.length;
        return { uniform: maxDelta <= 18 && chroma <= 12, highKey: avgL >= 230, samples: samples };
    }

    function hasSelection() {
        try { return doc.selection.bounds != null; } catch (e) { return false; }
    }

    function selectionLooksLoose() {
        try {
            var b = doc.selection.bounds;
            var left = b[0].as("px"), top = b[1].as("px"), right = b[2].as("px"), bottom = b[3].as("px");
            var w = doc.width.as("px"), h = doc.height.as("px");
            var coverage = ((right - left) * (bottom - top)) / (w * h);
            var touchesEdge = left <= 8 || top <= 8 || right >= w - 8 || bottom >= h - 8;
            return coverage >= 0.55 || touchesEdge;
        } catch (eLoose) {
            return true;
        }
    }

    function labColorDesc(sc) {
        var cDesc = new ActionDescriptor();
        cDesc.putDouble(c2t("Lmnc"), sc.lab.l);
        cDesc.putDouble(c2t("A   "), sc.lab.a);
        cDesc.putDouble(c2t("B   "), sc.lab.b);
        return cDesc;
    }

    function colorRangeFromRgb(r, g, b, fuzziness) {
        var sc = new SolidColor();
        sc.rgb.red = r;
        sc.rgb.green = g;
        sc.rgb.blue = b;
        var desc = new ActionDescriptor();
        desc.putInteger(c2t("Fzns"), fuzziness);
        desc.putObject(c2t("Mnm "), c2t("LbCl"), labColorDesc(sc));
        desc.putObject(c2t("Mxm "), c2t("LbCl"), labColorDesc(sc));
        desc.putInteger(s2t("colorModel"), 0);
        executeAction(c2t("ClrR"), desc, DialogModes.NO);
    }

    function tryColorRange(samples) {
        if (!samples || samples.length === 0) return false;
        var r = 0, g = 0, b = 0;
        for (var i = 0; i < samples.length; i++) { r += samples[i].r; g += samples[i].g; b += samples[i].b; }
        try { doc.selection.deselect(); } catch (eD) {}
        colorRangeFromRgb(r / samples.length, g / samples.length, b / samples.length, 48);
        doc.selection.invert();
        return hasSelection();
    }

    function trySelectSubject() {
        try {
            doc.selection.selectSubject();
            return true;
        } catch (eDomSubject) {}
        try {
            var cutoutDesc = new ActionDescriptor();
            cutoutDesc.putBoolean(s2t("sampleAllLayers"), false);
            executeAction(s2t("autoCutout"), cutoutDesc, DialogModes.NO);
            return true;
        } catch (eSelectSubject) {
            return false;
        }
    }

    function hasMask() {
        try {
            var maskRef = new ActionReference();
            maskRef.putEnumerated(s2t("layer"), s2t("ordinal"), s2t("targetEnum"));
            return executeActionGet(maskRef).hasKey(s2t("userMaskEnabled"));
        } catch (eMask) {
            return false;
        }
    }

    function tryNativeRemoveBackground() {
        try {
            executeAction(s2t("removeBackground"), new ActionDescriptor(), DialogModes.NO);
            return hasMask();
        } catch (eNative) {
            return false;
        }
    }

    function tryRemoveLayerBackground() {
        try {
            var rlDesc = new ActionDescriptor();
            var rlRef = new ActionReference();
            rlRef.putEnumerated(s2t("layer"), s2t("ordinal"), s2t("targetEnum"));
            rlDesc.putReference(s2t("null"), rlRef);
            executeAction(s2t("removeLayerBackground"), rlDesc, DialogModes.NO);
            return hasMask();
        } catch (eLayerBg) {
            return false;
        }
    }

    function done(summary, method) {
        return { ok: true, summary: summary, undo_history_states_consumed: 1, next_suggested_tool: "preview",
            details: { feather_px: feather, keep_shadow: keepShadow, layer_name: layer.name, method: method,
                converted_background: convertedBackground } };
    }

    // On 22.0 a failed native Remove Background shows a modal alert even with DialogModes.NO, which blocks
    // every later script call: use the Select Subject path there.
    var nativeOk = parseInt(app.version, 10) >= 23;
    if (nativeOk && tryNativeRemoveBackground()) return done("Background removed via native Remove Background + layer mask", "remove_background");
    if (nativeOk && tryRemoveLayerBackground()) return done("Background removed via Remove Layer Background + layer mask", "remove_layer_background");

    var studio = detectStudio();
    var method = "select_subject";
    var subjectOk = trySelectSubject();
    var hasSel = subjectOk && hasSelection();

    var preferColorRange = studio.uniform && (studio.highKey || !hasSel || selectionLooksLoose());
    if (preferColorRange) {
        var crOk = false;
        try { crOk = tryColorRange(studio.samples); } catch (eCR) { crOk = false; }
        if (crOk) {
            method = "color_range_fallback";
            hasSel = true;
        } else if (!hasSel) {
            subjectOk = trySelectSubject();
            hasSel = subjectOk && hasSelection();
            method = "select_subject";
        } else {
            try { trySelectSubject(); } catch (eRe) {}
            hasSel = hasSelection();
            method = "select_subject";
        }
    }

    if (!hasSel) {
        return { ok: false, code: "selection_required", message: "Could not isolate the subject (Select Subject empty; Color Range fallback did not produce a selection).", suggested_next_tool: "preview" };
    }
    if (feather > 0) {
        try { doc.selection.feather(feather); } catch (eF) {}
    }
    _recipes_retouch_makeMask("revealSelection");

    var methodLabel = method === "color_range_fallback" ? "Color Range (uniform studio fallback)" : "Select Subject";
    return done("Background removed via " + methodLabel + " + layer mask" + (feather > 0 ? " (feather " + feather + "px)" : ""), method);
}

function _recipes_retouch_contentAwareRemove(feather) {
    var doc = app.activeDocument;
    if (feather > 0) {
        try { doc.selection.feather(feather); } catch (eF) {}
    }
    var fillDesc = new ActionDescriptor();
    fillDesc.putEnumerated(s2t("using"), s2t("fillContents"), s2t("contentAware"));
    executeAction(s2t("fill"), fillDesc, DialogModes.NO);
    doc.selection.deselect();
    return { ok: true, summary: "Distraction removed via content-aware fill", undo_history_states_consumed: 1,
        next_suggested_tool: "preview", details: { feather_px: feather, fill_method: "content_aware" } };
}

/**
 * @tool recipe_remove_distraction
 * @desc One-shot distraction removal: generative AI remove when available (PS 25+, Firefly), else content-aware fill. The content-aware path is a single undoable history step.
 * Users often say: remove that person, erase distraction, content aware remove, clone out object.
 * Use when: the user has selected the object or region to remove.
 * Do NOT use when: no selection exists — use select_rectangle or select_subject first.
 * Returns: { ok, summary, undo_history_states_consumed, details }.
 * Preconditions: active document with an active pixel selection.
 * Side effects: fills/removes selected pixels; clears selection.
 * @param feather_px number? Edge feather in pixels before remove (0-20, default 0)
 * @param use_generative boolean? Prefer generative remove when Photoshop supports it (default true when capable). true = fail instead of falling back to content-aware fill.
 */
function recipe_remove_distraction(a) {
    var feather = _recipes_retouch_num(a, "feather_px", 0, 20, 0);
    var doc = __mcp_requireDoc();
    var hasSel = false;
    try { hasSel = doc.selection.bounds != null; } catch (e) { hasSel = false; }

    if (a.use_generative !== false && _recipes_retouch_genMajorOk()) {
        var genError = null;
        if (hasSel) {
            try {
                if (feather > 0) {
                    try { doc.selection.feather(new UnitValue(feather, "px")); } catch (eF) {}
                }
                var baselineHist = _recipes_retouch_historyIndex(doc);
                var actionId = _recipes_retouch_syntheticFill(doc, "remove the selected object");
                var wait = _recipes_retouch_genWait(doc, baselineHist, 90000);
                try { doc.selection.deselect(); } catch (eDesel) {}
                return { ok: true, summary: "Generative remove invoked via " + actionId, next_suggested_tool: "preview",
                    undo_history_states_consumed: 1,
                    details: { action_id: actionId, feather_px: feather, wait: wait, fill_method: "generative_remove" } };
            } catch (eGen) {
                genError = String(eGen.message || eGen);
            }
        }
        if (a.use_generative === true) {
            if (!hasSel) return { ok: false, code: "generative_no_selection", message: "Selection required for generative remove", suggested_next_tool: "select_rectangle" };
            return { ok: false, code: /credit|quota|sign in|subscription/i.test(genError) ? "generative_credits_exhausted" : "generative_unavailable",
                message: genError, suggested_next_tool: "get_capabilities" };
        }
        // Falls through to content-aware fill (as theirs, the selection may get feathered twice).
    } else if (a.use_generative === true) {
        return { ok: false, code: "version_unsupported", message: "Photoshop " + app.version + " does not expose generative_remove", suggested_next_tool: "get_capabilities" };
    }

    if (!hasSel) {
        return { ok: false, code: "selection_required", message: "Active pixel selection required before content-aware fill", suggested_next_tool: "select_rectangle" };
    }
    return _recipes_retouch_suspended("Remove Distraction", _recipes_retouch_contentAwareRemove, feather);
}

function _recipes_retouch_skyBlendBody(p) {
    var doc = app.activeDocument;
    var placeDesc = new ActionDescriptor();
    placeDesc.putPath(c2t("null"), p.file);
    placeDesc.putEnumerated(c2t("FTcs"), c2t("QCSt"), c2t("Qcsa"));
    var offsetDesc = new ActionDescriptor();
    offsetDesc.putUnitDouble(c2t("Hrzn"), c2t("#Pxl"), p.x);
    offsetDesc.putUnitDouble(c2t("Vrtc"), c2t("#Pxl"), p.y);
    placeDesc.putObject(c2t("Ofst"), c2t("Ofst"), offsetDesc);
    executeAction(c2t("Plc "), placeDesc, DialogModes.NO);

    var skyLayer = doc.activeLayer;
    skyLayer.name = "Sky Blend";
    var startPct = Math.max(0, p.horizon - p.feather);
    var endPct = Math.min(100, p.horizon + p.feather);
    var maskCreated = _recipes_retouch_fadeMask(doc, skyLayer, _recipes_retouch_axis("top_to_bottom", startPct, endPct));

    return { ok: true, summary: "Sky image placed and blended at horizon (" + p.horizon + "%)", undo_history_states_consumed: 1,
        next_suggested_tool: "preview",
        details: { sky_image_path: p.path, layer_name: skyLayer.name, horizon_pct: p.horizon, feather_pct: p.feather,
            direction: "top_to_bottom", mask_created: maskCreated } };
}

/**
 * @tool recipe_sky_blend
 * @desc One-shot sky composite: places an external sky image, adds a layer mask, and applies a horizon gradient fade. Wrapped in a single undoable history step. On PS 25+ it first tries native Sky Replacement.
 * Users often say: replace sky, fix blown sky, better clouds, swap sky background.
 * Use when: the user provides a sky image path and native sky replacement is unavailable or manual blend is preferred.
 * Do NOT use when: no sky_image_path is available — ask the user for an absolute file path first.
 * Do NOT use when: fading the active subject layer only — use recipe_gradient_fade.
 * Returns: { ok, summary, undo_history_states_consumed, details: { sky_image_path, layer_name, horizon_pct, feather_pct, direction } }.
 * Preconditions: active document; sky image file must exist on disk.
 * Side effects: adds a placed sky layer with gradient mask; one undo reverts everything.
 * @param sky_image_path string Absolute path to the sky image file (JPEG, PNG, etc.)
 * @param horizon_pct number? Document-height percentage where sky meets landscape (0-100, default 50)
 * @param feather_pct number? Half-width of the transition zone around the horizon (0-50, default 15)
 * @param x number? Placement X offset in pixels (default 0)
 * @param y number? Placement Y offset in pixels (default 0)
 * @param use_native_sky boolean? Try native Sky Replacement first when supported (default true when capable). true = fail instead of falling back to the manual blend.
 */
function recipe_sky_blend(a) {
    var skyPath = typeof a.sky_image_path === "string" ? a.sky_image_path.replace(/^\s+|\s+$/g, "") : "";
    if (!skyPath) throw new Error("sky_image_path is required");
    var doc = __mcp_requireDoc();

    if (a.use_native_sky !== false && _recipes_retouch_genMajorOk()) {
        var skyFile0 = new File(skyPath);
        var baselineHist = _recipes_retouch_historyIndex(doc);
        var ids = ["skyReplacement", "replaceSky", "replaceSkyBackground"];
        var lastError = "";
        for (var i = 0; i < ids.length; i++) {
            try {
                var desc = new ActionDescriptor();
                if (skyFile0.exists) {
                    try { desc.putPath(s2t("skyImage"), skyFile0); } catch (eP) {}
                    try { desc.putPath(s2t("null"), skyFile0); } catch (eN) {}
                }
                executeAction(s2t(ids[i]), desc, DialogModes.NO);
                var wait = _recipes_retouch_genWait(doc, baselineHist, 120000);
                return { ok: true, summary: "Sky replacement invoked via " + ids[i], next_suggested_tool: "preview",
                    undo_history_states_consumed: 1,
                    details: { action_id: ids[i], sky_image_path: skyPath, wait: wait, method: "native_sky_replacement" } };
            } catch (e) {
                lastError = ids[i] + ": " + (e.message || String(e));
            }
        }
        if (a.use_native_sky === true) return { ok: false, code: "generative_unavailable", message: lastError, suggested_next_tool: "get_capabilities" };
    } else if (a.use_native_sky === true) {
        return { ok: false, code: "version_unsupported", message: "Photoshop " + app.version + " does not expose generative_fill", suggested_next_tool: "get_capabilities" };
    }

    var p = {
        path: skyPath,
        file: new File(skyPath),
        horizon: _recipes_retouch_num(a, "horizon_pct", 0, 100, 50),
        feather: _recipes_retouch_num(a, "feather_pct", 0, 50, 15),
        x: _recipes_retouch_num(a, "x", -1e9, 1e9, 0),
        y: _recipes_retouch_num(a, "y", -1e9, 1e9, 0)
    };
    if (!p.file.exists) return { ok: false, code: "file_not_found", message: "Image file not found: " + skyPath };
    return _recipes_retouch_suspended("Sky Blend", _recipes_retouch_skyBlendBody, p);
}

/**
 * @tool recipe_enhance_portrait
 * @desc Set up a non-destructive portrait enhancement: duplicates the active layer, builds a frequency separation pair (low/high) for skin smoothing, and adds an auto-tone curves adjustment on top. Grouped as "Enhance Portrait" and reversible with one undo.
 * Users often say: smooth skin, retouch portrait, fix blemishes, clean up face.
 * Use when: the user asks to "enhance", "retouch", "clean up" or "smooth" a portrait photo and is happy with a baseline that they can further tweak interactively.
 * Do NOT use when: the user wants destructive, final edits — recommend manual frequency separation work via recipe_frequency_separation instead so they can paint by hand.
 * Returns: { ok, summary, details: { intensity, radius_px, group_name } }.
 * Preconditions: active document with a NORMAL or background-converted raster layer.
 * Side effects: appends one layer group of 2-3 layers above the active layer; original layer untouched.
 * @param intensity string? Retouch strength: low (subtle), medium (default), high (heavier smoothing).
 * @param skin_smoothing boolean? Whether to build the frequency separation pair. When false, only the auto-tone curves are added (default true).
 * @history Enhance Portrait
 */
function recipe_enhance_portrait(a) {
    var intensity = _recipes_retouch_enum(a, "intensity", ["low", "medium", "high"], "medium");
    var radius = intensity === "low" ? 2 : intensity === "high" ? 7 : 4;
    var skinSmoothing = a.skin_smoothing !== false;
    var doc = __mcp_requireDoc();
    var src;
    try {
        src = _recipes_retouch_ensureRaster();
    } catch (eRaster) {
        return { ok: false, code: "unsupported_color_mode", message: eRaster.message || String(eRaster), suggested_next_tool: "rasterize_layer" };
    }

    var group = doc.layerSets.add();
    group.name = "Enhance Portrait";
    var createdNames = [];

    if (skinSmoothing) {
        var low = src.duplicate(group, ElementPlacement.INSIDE);
        low.name = "FS Low";
        low.applyGaussianBlur(radius);
        createdNames.push(low.name);

        var high = src.duplicate(group, ElementPlacement.INSIDE);
        high.name = "FS High";
        try {
            _recipes_retouch_highFromLow(low, high);
        } catch (eApplyImage) {
            try { group.remove(); } catch (eRmG) {}
            return { ok: false, code: "recipe_runtime_error", message: "Apply Image step failed: " + (eApplyImage.message || eApplyImage) };
        }
        high.blendMode = BlendMode.LINEARLIGHT;
        createdNames.push(high.name);
    }

    try {
        var curvesLayer = _recipes_retouch_autoToneCurves();
        curvesLayer.move(group, ElementPlacement.INSIDE);
        curvesLayer.name = "Auto-tone (curves)";
        createdNames.push(curvesLayer.name);
    } catch (eCurves) {
        return { ok: false, code: "recipe_runtime_error", message: "Curves adjustment failed: " + (eCurves.message || eCurves) };
    }

    return { ok: true,
        summary: 'Portrait enhancement set up at intensity "' + intensity + '" — ' + createdNames.length + ' layers grouped under "Enhance Portrait"',
        undo_history_states_consumed: 1, next_suggested_tool: "preview",
        details: { intensity: intensity, radius_px: radius, group_name: group.name, created_layers: createdNames } };
}

/**
 * @tool recipe_frequency_separation
 * @desc Build a frequency separation stack (Low + High) on top of the active layer for hands-on retouching. Does not apply any smoothing itself — the user paints into the layers afterwards.
 * Users often say: frequency separation, split texture and color, manual retouch setup.
 * Use when: the user explicitly wants frequency separation setup, typically for portrait or product retouching.
 * Do NOT use when: the user wants a one-shot result without painting — use recipe_enhance_portrait instead.
 * Returns: { ok, summary, details: { radius_px, group_name } }.
 * Preconditions: active document with a NORMAL raster active layer.
 * Side effects: appends a "Frequency Separation" layer group with 2 prepared layers; one undo reverts everything.
 * @param radius_px number? Gaussian blur radius for the low-frequency layer. 4-8 for portraits, 10-20 for products. Default 6. Range 1-50.
 * @history Frequency Separation
 */
function recipe_frequency_separation(a) {
    var radius = _recipes_retouch_num(a, "radius_px", 1, 50, 6);
    var doc = __mcp_requireDoc();
    var src;
    try {
        src = _recipes_retouch_ensureRaster();
    } catch (eRaster) {
        return { ok: false, code: "unsupported_color_mode", message: eRaster.message || String(eRaster), suggested_next_tool: "rasterize_layer" };
    }

    var group = doc.layerSets.add();
    group.name = "Frequency Separation";

    var low = src.duplicate(group, ElementPlacement.INSIDE);
    low.name = "FS Low";
    low.applyGaussianBlur(radius);

    var high = src.duplicate(group, ElementPlacement.INSIDE);
    high.name = "FS High";
    try {
        _recipes_retouch_highFromLow(low, high);
    } catch (eApply) {
        try { group.remove(); } catch (eRmG) {}
        return { ok: false, code: "recipe_runtime_error", message: "Apply Image failed: " + (eApply.message || eApply) };
    }
    high.blendMode = BlendMode.LINEARLIGHT;

    return { ok: true,
        summary: "Frequency separation stack ready at radius " + radius + "px — paint on FS · Low to smooth, FS · High to retouch texture",
        undo_history_states_consumed: 1, next_suggested_tool: "preview",
        details: { radius_px: radius, group_name: group.name, low_layer: low.name, high_layer: high.name } };
}

/**
 * @tool recipe_dodge_burn
 * @desc One-shot dodge & burn setup: creates a 50% gray layer in Overlay or Soft Light mode for non-destructive light sculpting. Wrapped in a single undoable history step.
 * Users often say: dodge and burn, sculpt light, lighten face, darken shadows.
 * Use when: the user wants a ready-to-paint dodge & burn layer above the subject.
 * Do NOT use when: the user wants automated retouch — this only sets up the paint layer; paint white (dodge) and black (burn) manually at low opacity.
 * Do NOT use when: automated portrait smoothing is enough — use recipe_enhance_portrait instead.
 * Returns: { ok, summary, undo_history_states_consumed, details: { layer_name, blend_mode } }.
 * Preconditions: active document with a raster-compatible active layer.
 * Side effects: adds one "Dodge & Burn" layer above the active layer; one undo reverts.
 * @param blend_mode string? Retouch blend mode: overlay (default, stronger) or soft_light (gentler)
 * @history Dodge & Burn
 */
function recipe_dodge_burn(a) {
    var blendArg = _recipes_retouch_enum(a, "blend_mode", ["overlay", "soft_light"], "overlay");
    var doc = __mcp_requireDoc();
    try {
        _recipes_retouch_ensureRaster();
    } catch (eRaster) {
        return { ok: false, code: "no_active_layer", message: eRaster.message || String(eRaster), suggested_next_tool: "rasterize_layer" };
    }

    var db = doc.artLayers.add();
    db.name = "Dodge & Burn";
    var color = new SolidColor();
    color.rgb.red = 128;
    color.rgb.green = 128;
    color.rgb.blue = 128;
    doc.activeLayer = db;
    doc.selection.selectAll();
    doc.selection.fill(color);
    doc.selection.deselect();
    db.blendMode = blendArg === "soft_light" ? BlendMode.SOFTLIGHT : BlendMode.OVERLAY;

    return { ok: true,
        summary: "Dodge & Burn layer ready in " + blendArg.replace(/_/g, " ") + " mode — paint white to lighten, black to darken",
        undo_history_states_consumed: 1, next_suggested_tool: "preview",
        details: { layer_name: db.name, blend_mode: blendArg } };
}

/**
 * @tool recipe_apply_color_grade
 * @desc Apply a named color grading preset as a non-destructive layer group (Hue/Saturation adjustment + brightness/contrast tweak).
 * Users often say: cinematic look, teal and orange, moody grade, color grade.
 * Use when: the user wants a quick stylistic look applied to the active document.
 * Do NOT use when: the user wants subject-specific color edits (e.g. only the skin) — current recipe applies globally.
 * Returns: { ok, summary, details: { preset, group_name } }.
 * Preconditions: active document in RGB mode. CMYK/Grayscale return unsupported_color_mode.
 * Side effects: adds one layer group with adjustment layers; one undo reverts.
 * @param preset string? Preset name. One of: cinematic, vintage, teal_orange, bw, warm_film, cool_dusk. Default cinematic.
 * @history Color Grade
 */
function recipe_apply_color_grade(a) {
    var presets = {
        cinematic: { hue: 0, saturation: -15, lightness: 0 },
        vintage: { hue: -8, saturation: -25, lightness: -3 },
        teal_orange: { hue: 10, saturation: 8, lightness: 0 },
        bw: { hue: 0, saturation: -100, lightness: 0, desaturate: true },
        warm_film: { hue: 6, saturation: 5, lightness: 2 },
        cool_dusk: { hue: -6, saturation: -10, lightness: 0 }
    };
    var preset = _recipes_retouch_enum(a, "preset", ["cinematic", "vintage", "teal_orange", "bw", "warm_film", "cool_dusk"], "cinematic");
    var config = presets[preset];
    var doc = __mcp_requireDoc();
    try {
        if (String(doc.mode) !== "DocumentMode.RGB") {
            return { ok: false, code: "unsupported_color_mode", message: "Active document is not RGB; convert to RGB before applying a color grade.", suggested_next_tool: "get_state" };
        }
    } catch (eMode) {}

    var group = doc.layerSets.add();
    group.name = "Color Grade · " + preset;
    try {
        var hueSatLayer = _recipes_retouch_hueSatLayer(config.hue, config.saturation, config.lightness, config.desaturate === true);
        hueSatLayer.move(group, ElementPlacement.INSIDE);
        hueSatLayer.name = "HueSat · " + preset;
    } catch (eHueSat) {
        return { ok: false, code: "recipe_runtime_error", message: "HueSat adjustment failed: " + (eHueSat.message || eHueSat) };
    }

    return { ok: true, summary: 'Applied color grade "' + preset + '" as non-destructive group', undo_history_states_consumed: 1,
        next_suggested_tool: "preview",
        details: { preset: preset, group_name: group.name, hue: config.hue, saturation: config.saturation, lightness: config.lightness } };
}

/**
 * @tool recipe_gradient_fade
 * @desc One-shot gradient fade on the active layer mask: creates a reveal-all mask if needed, then paints a linear black-to-white gradient for soft edge blending. Wrapped in a single undoable history step.
 * Users often say: fade into background, gradient mask, blend subject, soft edge fade, arka planı yumuşat.
 * This applies a linear gradient on the layer mask channel — not a Gradient Fill layer.
 * Use when: the user wants the active layer to fade into the background or layers below through its mask.
 * Do NOT use when: the subject is not isolated — use recipe_remove_background first.
 * Do NOT use when: replacing the sky with an external image — use recipe_sky_blend.
 * Returns: { ok, summary, undo_history_states_consumed, details: { direction, start_pct, end_pct, mask_created, layer_name } }.
 * Preconditions: active document with an active layer.
 * Side effects: creates or modifies the active layer mask; one undo reverts everything.
 * @param direction string? One of top_to_bottom, bottom_to_top, left_to_right, right_to_left (default bottom_to_top)
 * @param start_pct number? Gradient start along fade axis (0-100, default 0)
 * @param end_pct number? Gradient end along fade axis (0-100, default 100)
 * @param angle_deg number? Optional gradient angle override in degrees (only echoed in details; the endpoints follow direction)
 * @history Gradient Fade
 */
function recipe_gradient_fade(a) {
    var direction = _recipes_retouch_enum(a, "direction", ["top_to_bottom", "bottom_to_top", "left_to_right", "right_to_left"], "bottom_to_top");
    var startPct = _recipes_retouch_num(a, "start_pct", 0, 100, 0);
    var endPct = _recipes_retouch_num(a, "end_pct", 0, 100, 100);
    var angle = typeof a.angle_deg === "number" && isFinite(a.angle_deg) ? Math.round(a.angle_deg)
        : (direction === "left_to_right" || direction === "right_to_left" ? 0 : 90);
    var doc = __mcp_requireDoc();
    var layer = doc.activeLayer;
    if (!layer) return { ok: false, code: "no_active_layer", message: "No active layer", suggested_next_tool: "get_state" };

    var maskCreated = _recipes_retouch_fadeMask(doc, layer, _recipes_retouch_axis(direction, startPct, endPct));

    return { ok: true, summary: "Subject faded into background via gradient mask", undo_history_states_consumed: 1,
        next_suggested_tool: "preview",
        details: { direction: direction, start_pct: startPct, end_pct: endPct, mask_created: maskCreated, layer_name: layer.name, angle: angle } };
}
