// Whole-document resize and crop. Ported from alisaitteke/photoshop-mcp src/tools/image-tools.ts.

/**
 * @tool resize_image
 * @desc Resample the active document to a new pixel width and height (bicubic). Every layer scales and the canvas size changes.
 * Use when: the user gives exact output pixel dimensions for the whole document.
 * Do NOT use when: only one layer should scale - use scale_layer or fit_layer_to_document.
 * Do NOT use when: AI upscale is requested and get_capabilities reports generative_upscale - use generative_upscale.
 * Do NOT use when: cropping to a region - use crop_document.
 * Returns: the resulting width and height in pixels.
 * Preconditions: active document. Side effects: resamples all layers, one history step. Reversible with undo.
 * @param width number New width in pixels (>= 1)
 * @param height number New height in pixels (>= 1)
 */
function resize_image(a) {
    var doc = __mcp_requireDoc();
    if (typeof a.width !== "number" || a.width < 1) throw new Error("width must be a number >= 1");
    if (typeof a.height !== "number" || a.height < 1) throw new Error("height must be a number >= 1");
    doc.resizeImage(UnitValue(a.width, "px"), UnitValue(a.height, "px"), null, ResampleMethod.BICUBIC);
    var w = doc.width.as("px"), h = doc.height.as("px");
    return { ok: true, summary: "Image resized to " + w + "x" + h + "px", width: w, height: h };
}

/**
 * @tool crop_document
 * @desc Crop the active document to a pixel rectangle (left, top, right, bottom). Pixels outside that rectangle are deleted and the canvas shrinks.
 * Use when: the user gives explicit crop bounds in pixels.
 * Do NOT use when: only one layer should scale inside the existing canvas - use fit_layer_to_document or scale_layer.
 * Do NOT use when: the whole image should be resampled to a new width and height - use resize_image.
 * Returns: the new document width and height.
 * Preconditions: active document; right > left and bottom > top. Side effects: destructive crop of every layer, one history step. Reversible with undo.
 * @param left number Left edge position in pixels (>= 0)
 * @param top number Top edge position in pixels (>= 0)
 * @param right number Right edge position in pixels (> left)
 * @param bottom number Bottom edge position in pixels (> top)
 */
function crop_document(a) {
    var doc = __mcp_requireDoc();
    var names = ["left", "top", "right", "bottom"];
    for (var i = 0; i < names.length; i++) {
        if (typeof a[names[i]] !== "number" || !isFinite(a[names[i]])) throw new Error(names[i] + " must be a number");
    }
    if (a.left < 0 || a.top < 0) throw new Error("left and top must be >= 0");
    if (a.right <= a.left || a.bottom <= a.top) throw new Error("right must be > left and bottom must be > top");
    doc.crop([a.left, a.top, a.right, a.bottom]);
    var w = doc.width.as("px"), h = doc.height.as("px");
    return { ok: true, summary: "Document cropped to " + w + "x" + h + "px", cropped: true, newWidth: w, newHeight: h };
}
