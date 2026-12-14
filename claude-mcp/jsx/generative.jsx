// Firefly generative tools (ported from src/tools/generative-tools.ts + ExtendScriptSnippets.generative*).
// No @history on purpose: the tools wait for new History states to know the cloud job finished,
// and suspendHistory would hide them.

// Their capability check: generative fill/remove/expand/sky need PS 25+, upscale PS 27+.
function _generative_blocked(feature) {
    var major = parseInt(app.version, 10);
    var ok = feature === "generative_upscale" ? major >= 27 : major >= 25;
    if (ok) return null;
    return { ok: false, code: "version_unsupported", message: "Photoshop " + app.version + " does not expose " + feature,
        suggested_next_tool: "get_capabilities" };
}

function _generative_fail(code, message) {
    return { ok: false, code: code, message: message,
        suggested_next_tool: code === "generative_no_selection" ? "select_rectangle" : "get_capabilities" };
}

function _generative_creditCode(msg) {
    return /credit|quota|sign in|subscription/i.test(msg) ? "generative_credits_exhausted" : "generative_unavailable";
}

function _generative_tryAction(actionIds, buildDesc) {
    var lastError = "";
    for (var i = 0; i < actionIds.length; i++) {
        try {
            executeAction(s2t(actionIds[i]), buildDesc(actionIds[i]), DialogModes.NO);
            return { ok: true, action_id: actionIds[i] };
        } catch (e) {
            lastError = actionIds[i] + ": " + (e.message || String(e));
        }
    }
    return { ok: false, error: lastError || "No generative action succeeded" };
}

function _generative_wait(doc, baselineHist, maxWaitMs) {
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

function _generative_hasSelection(doc) {
    try { return doc.selection.bounds != null; } catch (e) { return false; }
}

function _generative_historyIndex(doc) {
    try {
        if (doc.activeHistoryState && doc.activeHistoryState.index != null) return doc.activeHistoryState.index;
    } catch (e) {}
    try { return doc.historyStates.length; } catch (e2) {}
    return 0;
}

// Firefly inpainting (the recorded event is syntheticFill); tries without, then with clio options.
function _generative_syntheticFill(doc, prompt, workflow) {
    try { var bg = doc.backgroundLayer; if (bg) bg.isBackgroundLayer = false; } catch (eBg) {}
    var text = prompt || "", flow = workflow || "in_painting", last = "";
    var withOptions = [false, true];
    for (var i = 0; i < withOptions.length; i++) {
        try {
            var desc = new ActionDescriptor();
            var ref = new ActionReference();
            ref.putEnumerated(s2t("document"), s2t("ordinal"), s2t("targetEnum"));
            desc.putReference(s2t("null"), ref);
            try { desc.putInteger(s2t("documentID"), doc.id); } catch (eDoc) {}
            try { desc.putInteger(s2t("layerID"), doc.activeLayer.id); } catch (eLayer) {}
            desc.putString(s2t("prompt"), text);
            desc.putString(s2t("serviceID"), "clio");
            desc.putEnumerated(s2t("workflowType"), s2t("genWorkflow"), s2t(flow));
            if (withOptions[i]) {
                var clio = new ActionDescriptor();
                clio.putString(s2t("gi_PROMPT"), text);
                clio.putString(s2t("gi_MODE"), flow === "text_to_image" ? "t2i" : "ginp");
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

function _generative_trimmed(v) {
    return typeof v === "string" ? v.replace(/^\s+|\s+$/g, "") : "";
}

/**
 * @tool generative_fill
 * @desc Fill the current selection using Adobe Generative Fill (Firefly) with a text prompt. Needs Photoshop 2023+ with Firefly (their check: PS 25+).
 * Use when: adding or replacing content inside a selection with generative AI.
 * Do NOT use when: no selection exists — create one first or use select_subject.
 * Do NOT use when: Photoshop version lacks generative_fill — check get_capabilities.
 * Returns: { ok, summary, details: { action_id, prompt, wait } }.
 * Preconditions: PS 24+ with generative credits; active pixel selection.
 * Side effects: modifies pixels in selection; may consume Adobe generative credits.
 * @param prompt string Describe what to generate in the selection
 */
function generative_fill(a) {
    var blocked = _generative_blocked("generative_fill");
    if (blocked) return blocked;
    var prompt = _generative_trimmed(a.prompt);
    if (!prompt) return _generative_fail("generative_unavailable", "prompt is required");
    var doc = __mcp_requireDoc();
    if (!_generative_hasSelection(doc)) {
        return _generative_fail("generative_no_selection", "Active pixel selection required for generative fill");
    }
    var baselineHist = _generative_historyIndex(doc);
    var actionId;
    try {
        actionId = _generative_syntheticFill(doc, prompt, "in_painting");
    } catch (eFill) {
        var msg = String(eFill.message || eFill);
        return _generative_fail(_generative_creditCode(msg), msg);
    }
    var wait = _generative_wait(doc, baselineHist, 90000);
    try { doc.selection.deselect(); } catch (eDesel) {}
    return { ok: true, summary: "Generative fill invoked via " + actionId,
        details: { action_id: actionId, prompt: prompt, wait: wait }, next_suggested_tool: "preview" };
}

/**
 * @tool generative_remove
 * @desc Remove content using the AI Remove tool (generative fill) on the current selection. Needs Photoshop 2023+ with Firefly (their check: PS 25+).
 * Use when: erasing distractions, people, or objects with generative AI.
 * Do NOT use when: generative unavailable — fallback to recipe_remove_distraction.
 * Returns: { ok, summary, details }.
 * Preconditions: selection or auto_select_subject; generative_fill capability.
 * Side effects: inpaints selected region; consumes generative credits when cloud-backed.
 * @param feather_px number? Edge feather before remove (0-20, default 0)
 * @param auto_select_subject boolean? Run Select Subject when no selection exists (default false)
 */
function generative_remove(a) {
    var blocked = _generative_blocked("generative_fill");
    if (blocked) return blocked;
    var feather = a.feather_px === undefined ? 0 : a.feather_px;
    if (typeof feather !== "number" || feather < 0 || feather > 20) throw new Error("feather_px must be a number 0-20");
    feather = Math.round(feather);
    var doc = __mcp_requireDoc();
    var hasSel = _generative_hasSelection(doc);
    if (!hasSel && a.auto_select_subject === true) {
        try { doc.selection.selectSubject(); hasSel = _generative_hasSelection(doc); } catch (eSub) {}
    }
    if (!hasSel) return _generative_fail("generative_no_selection", "Selection required for generative remove");
    if (feather > 0) {
        try { doc.selection.feather(new UnitValue(feather, "px")); } catch (eF) {}
    }
    var baselineHist = _generative_historyIndex(doc);
    var actionId;
    try {
        actionId = _generative_syntheticFill(doc, "remove the selected object");
    } catch (eGen) {
        var msg = String(eGen.message || eGen);
        return _generative_fail(_generative_creditCode(msg), msg);
    }
    var wait = _generative_wait(doc, baselineHist, 90000);
    try { doc.selection.deselect(); } catch (eDesel) {}
    return { ok: true, summary: "Generative remove invoked via " + actionId,
        details: { action_id: actionId, feather_px: feather, wait: wait }, next_suggested_tool: "preview" };
}

/**
 * @tool generative_expand
 * @desc Extend the canvas beyond its edges using Generative Expand (Firefly). Needs Photoshop 2023+ with Firefly (their check: PS 25+).
 * Use when: outpainting, extending background, or expanding composition.
 * Returns: { ok, summary, details: { direction, prompt, wait } }.
 * Preconditions: active document; generative_fill capability.
 * Side effects: enlarges canvas with generated content.
 * @param prompt string? Describe how to extend the image (default "extend the background naturally")
 * @param direction string? One of left, right, top, bottom, all (default all)
 */
function generative_expand(a) {
    var blocked = _generative_blocked("generative_fill");
    if (blocked) return blocked;
    var prompt = _generative_trimmed(a.prompt) || "extend the background naturally";
    var dir = a.direction === undefined ? "all" : _generative_trimmed(a.direction).toLowerCase();
    if (!/^(left|right|top|bottom|all)$/.test(dir)) throw new Error("direction must be one of left, right, top, bottom, all");
    var doc = __mcp_requireDoc();
    var baselineHist = _generative_historyIndex(doc);
    var result = _generative_tryAction(["generativeExpand", "expandCanvas", "generativeCanvasExpand"], function (id) {
        var desc = new ActionDescriptor();
        try { desc.putString(s2t("prompt"), prompt); } catch (eP) {}
        try { desc.putString(s2t("direction"), dir); } catch (eD) {}
        return desc;
    });
    if (!result.ok) return _generative_fail("generative_unavailable", String(result.error || ""));
    var wait = _generative_wait(doc, baselineHist, 120000);
    return { ok: true, summary: "Generative expand invoked via " + result.action_id,
        details: { action_id: result.action_id, direction: dir, prompt: prompt, wait: wait }, next_suggested_tool: "preview" };
}

/**
 * @tool generative_upscale
 * @desc Upscale the active document using Generative Upscale. Needs Photoshop 2023+ with Firefly (their check: PS 27+).
 * Use when: increasing resolution with AI detail recovery.
 * Do NOT use when: generative_upscale flag is false — use resize_image.
 * Returns: { ok, summary, details }.
 * Preconditions: generative_upscale capability; signed-in Adobe account.
 * @param target_scale number? Target scale factor, 2 or 4 (default 2)
 */
function generative_upscale(a) {
    var blocked = _generative_blocked("generative_upscale");
    if (blocked) return blocked;
    var scale = a.target_scale === undefined ? 2 : a.target_scale;
    if (scale !== 2 && scale !== 4) throw new Error("target_scale must be 2 or 4");
    var doc = __mcp_requireDoc();
    var baselineHist = _generative_historyIndex(doc);
    var result = _generative_tryAction(["generativeUpscale", "superResolution", "enhanceDetail"], function (id) {
        var desc = new ActionDescriptor();
        try { desc.putInteger(s2t("scale"), scale); } catch (eS) {}
        return desc;
    });
    if (!result.ok) return _generative_fail("generative_unavailable", String(result.error || ""));
    var wait = _generative_wait(doc, baselineHist, 120000);
    return { ok: true, summary: "Generative upscale invoked via " + result.action_id,
        details: { action_id: result.action_id, target_scale: scale, wait: wait }, next_suggested_tool: "preview" };
}

/**
 * @tool sky_replacement
 * @desc Replace the sky using Photoshop native Sky Replacement when available. Needs Photoshop 2023+ with Firefly (their check: PS 25+).
 * Use when: a sky image path is provided and native AI sky replacement is supported.
 * Fallback: recipe_sky_blend for manual composite.
 * Returns: { ok, summary, details }.
 * Preconditions: active document; optional sky_image_path for custom sky.
 * @param sky_image_path string? Optional absolute path to a sky image file
 */
function sky_replacement(a) {
    var blocked = _generative_blocked("generative_fill");
    if (blocked) return blocked;
    var skyPath = _generative_trimmed(a.sky_image_path);
    var doc = __mcp_requireDoc();
    var skyFile = new File(skyPath);
    var baselineHist = _generative_historyIndex(doc);
    var result = _generative_tryAction(["skyReplacement", "replaceSky", "replaceSkyBackground"], function (id) {
        var desc = new ActionDescriptor();
        if (skyPath && skyFile.exists) {
            try { desc.putPath(s2t("skyImage"), skyFile); } catch (eP) {}
            try { desc.putPath(s2t("null"), skyFile); } catch (eN) {}
        }
        return desc;
    });
    if (!result.ok) return _generative_fail("generative_unavailable", String(result.error || ""));
    var wait = _generative_wait(doc, baselineHist, 120000);
    return { ok: true, summary: "Sky replacement invoked via " + result.action_id,
        details: { action_id: result.action_id, sky_image_path: skyPath, wait: wait }, next_suggested_tool: "preview" };
}

/**
 * @tool generate_image
 * @desc Photoshop Generate Image (Firefly ImageGen): create an image from a text prompt. Needs Photoshop 2023+ with Firefly (their check: PS 25+).
 * Use when: the user asks for ImageGen, text-to-image, or a new picture from a description.
 * Returns: { ok, summary, details }.
 * Preconditions: generative_fill capability; Adobe generative credits. Creates a new document when none is open.
 * @param prompt string Image description
 * @param width number? Width if creating new doc (64-4096, default 1024)
 * @param height number? Height if creating new doc (64-4096, default 1024)
 */
function generate_image(a) {
    var blocked = _generative_blocked("generative_fill");
    if (blocked) return blocked;
    var prompt = _generative_trimmed(a.prompt);
    if (!prompt) return _generative_fail("generative_unavailable", "prompt is required");
    var width = a.width === undefined ? 1024 : a.width;
    var height = a.height === undefined ? 1024 : a.height;
    if (typeof width !== "number" || width < 64 || width > 4096) throw new Error("width must be a number 64-4096");
    if (typeof height !== "number" || height < 64 || height > 4096) throw new Error("height must be a number 64-4096");
    width = Math.round(width);
    height = Math.round(height);
    var doc = app.documents.length === 0
        ? app.documents.add(UnitValue(width, "px"), UnitValue(height, "px"), 72, "Generated", NewDocumentMode.RGB, DocumentFill.WHITE)
        : app.activeDocument;
    var baselineHist = _generative_historyIndex(doc);
    var actionId;
    try {
        actionId = _generative_syntheticFill(doc, prompt, "text_to_image");
    } catch (eT2i) {
        try {
            doc.selection.selectAll();
            actionId = _generative_syntheticFill(doc, prompt, "in_painting");
        } catch (eGen) {
            var msg = String(eGen.message || eGen);
            return _generative_fail(_generative_creditCode(msg), msg);
        }
    }
    var wait = _generative_wait(doc, baselineHist, 120000);
    return { ok: true, summary: "Generate image invoked via " + actionId,
        details: { action_id: actionId, prompt: prompt, width: width, height: height, wait: wait }, next_suggested_tool: "preview" };
}
