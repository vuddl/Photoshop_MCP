/**
 * @tool image_stack
 * @desc Load 2+ image files into one document, convert to a smart object and apply a stack mode (mean/median/max/min/...). Classic "remove tourists from N shots" or noise reduction — no generative AI involved.
 *
 * Users often say: remove tourists, median stack, average these photos, noise stack.
 *
 * Use when: the user has multiple aligned shots of the same scene and wants a statistical blend.
 * Do NOT use when: removing a single object from one photo — use generative_remove or content_aware_fill.
 *
 * Returns: JSON { ok, summary, details: { file_count, mode, layer_name } }.
 * Preconditions: 2+ existing image files. Side effects: opens the files; the stacked result becomes the active document. Stack modes need Photoshop Extended features (all CC versions).
 * @param files array Absolute paths (strings) of the images to stack (min 2)
 * @param mode string? Stack mode: median (removes transient objects), mean (reduces noise), maximum, minimum, summation, stddev (default median)
 */
function image_stack(a) {
    // Image Stack plug-in operation codes, as in Adobe's Presets/Scripts/Statistics.jsx.
    var modes = { mean: ["avrg", "Mean"], median: ["medn", "Median"], maximum: ["maxx", "Maximum"],
        minimum: ["minn", "Minimum"], summation: ["summ", "Summation"], stddev: ["stdv", "Standard Deviation"] };
    var files = [], i;
    if (a.files instanceof Array) {
        for (i = 0; i < a.files.length; i++) {
            if (typeof a.files[i] === "string" && a.files[i].replace(/\s+/g, "")) files.push(a.files[i]);
        }
    }
    if (files.length < 2) throw new Error("files must contain at least 2 image paths");
    var mode = a.mode === undefined ? "median" : a.mode;
    if (!modes.hasOwnProperty(mode)) throw new Error("mode must be one of mean, median, maximum, minimum, summation, stddev");
    for (i = 0; i < files.length; i++) {
        if (!new File(files[i]).exists) throw new Error("stack_file_not_found: " + files[i]);
    }

    var base = null;
    for (i = 0; i < files.length; i++) {
        var d = app.open(new File(files[i]));
        if (!base) {
            base = d;
        } else {
            d.selection.selectAll();
            d.activeLayer.copy();
            app.activeDocument = base;
            base.paste();
            d.close(SaveOptions.DONOTSAVECHANGES);
        }
    }
    app.activeDocument = base;
    // selectAllLayers skips a Background layer, which would leave the first image out of the stack.
    try { base.backgroundLayer.isBackgroundLayer = false; } catch (eBg) {}
    base.activeLayer = base.layers[0];

    var selDesc = new ActionDescriptor();
    var selRef = new ActionReference();
    selRef.putEnumerated(c2t("Lyr "), c2t("Ordn"), c2t("Trgt"));
    selDesc.putReference(c2t("null"), selRef);
    executeAction(s2t("selectAllLayers"), selDesc, DialogModes.NO);
    executeAction(s2t("newPlacedLayer"), undefined, DialogModes.NO);

    var stackDesc = new ActionDescriptor();
    stackDesc.putString(c2t("Nm  "), modes[mode][1]);
    stackDesc.putClass(s2t("imageStackPlugin"), c2t(modes[mode][0]));
    executeAction(s2t("applyImageStackPluginRenderer"), stackDesc, DialogModes.NO);

    return { ok: true, summary: "Image stack applied (" + mode + ", " + files.length + " files)",
        details: { mode: mode, file_count: files.length, layer_name: base.activeLayer.name },
        next_suggested_tool: "preview" };
}
