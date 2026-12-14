// Place / open image files. Ported from alisaitteke/photoshop-mcp src/tools/image-placement-tools.ts.

function _image_placement_file(path) {
    if (typeof path !== "string" || !path) throw new Error("filePath is required");
    var f = new File(path);
    if (!f.exists) throw new Error("Image file not found: " + path);
    return f;
}

/**
 * @tool place_image
 * @desc Place an external image file as a new layer in the active document.
 * x/y are absolute canvas coordinates for the placed layer's top-left bound in pixels (0,0 = document top-left). They are NOT an offset from Photoshop's default centered Place.
 * Use when: compositing assets into an open document at a known position.
 * Do NOT use when: opening a file as a new document - use open_image.
 * Returns: placed layer name, bounds, and position.semantics = absolute_top_left.
 * Preconditions: active document; file must exist. Side effects: adds a new layer.
 * @param filePath string Full path to the image file (JPEG, PNG, PSD, etc.)
 * @param x number? Absolute canvas X of the placed layer top-left, in pixels (default 0)
 * @param y number? Absolute canvas Y of the placed layer top-left, in pixels (default 0)
 * @history Place Image
 */
function place_image(a) {
    __mcp_requireDoc();
    var f = _image_placement_file(a.filePath);
    var x = (typeof a.x === "number" && isFinite(a.x)) ? a.x : 0;
    var y = (typeof a.y === "number" && isFinite(a.y)) ? a.y : 0;

    var desc = new ActionDescriptor();
    desc.putPath(c2t("null"), f);
    desc.putEnumerated(c2t("FTcs"), c2t("QCSt"), c2t("Qcsa"));
    var ofst = new ActionDescriptor();
    ofst.putUnitDouble(c2t("Hrzn"), c2t("#Pxl"), 0);
    ofst.putUnitDouble(c2t("Vrtc"), c2t("#Pxl"), 0);
    desc.putObject(c2t("Ofst"), c2t("Ofst"), ofst);
    executeAction(c2t("Plc "), desc, DialogModes.NO);

    var layer = app.activeDocument.activeLayer;
    var b = layer.bounds;
    layer.translate(x - b[0].as("px"), y - b[1].as("px"));

    var r = { ok: true, summary: "Image placed: " + a.filePath + " at (" + x + ", " + y + ")", placed: true,
        filePath: a.filePath, position: { x: x, y: y, semantics: "absolute_top_left" } };
    try {
        r.layerName = layer.name;
        b = layer.bounds;
        r.layerBounds = { left: b[0].as("px"), top: b[1].as("px"),
            width: b[2].as("px") - b[0].as("px"), height: b[3].as("px") - b[1].as("px") };
    } catch (e) {}
    r.context = getContextInfo();
    return r;
}

/**
 * @tool open_image
 * @desc Open an image file as a new Photoshop document.
 * Use when: user provides a file path to edit or no document is open yet.
 * Do NOT use when: adding to an existing composite - use place_image.
 * Returns: document id, name, width, height.
 * Preconditions: file must exist on disk. Side effects: opens document as active.
 * @param filePath string Full path to the image file
 */
function open_image(a) {
    var doc = app.open(_image_placement_file(a.filePath));
    return { ok: true, summary: "Image opened as new document: " + a.filePath, id: doc.id, name: doc.name,
        width: doc.width.as("px"), height: doc.height.as("px") };
}
