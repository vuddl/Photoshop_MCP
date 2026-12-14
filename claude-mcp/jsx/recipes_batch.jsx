// Batch recipes: watermark a folder, mockup smart-object replace, CSV-driven cards.
// Ported from alisaitteke/photoshop-mcp src/tools/recipes/*.ts (their Node file work is done here with File/Folder).

function _recipes_batch_trim(s) { return String(s).replace(/^\s+|\s+$/g, ""); }

function _recipes_batch_clampInt(v, min, max, fallback) {
    if (typeof v !== "number" || !isFinite(v)) return fallback;
    return Math.max(min, Math.min(max, Math.round(v)));
}

function _recipes_batch_isAbsolute(p) { return /^([a-zA-Z]:)?[\\\/]/.test(p); }

// Their resolveExportPath for a generated file name: ~/.photoshop-mcp/exports/<name>.
function _recipes_batch_exportPath(name) {
    var home = $.getenv("USERPROFILE") || Folder("~").fsName;
    var root = new Folder(home + "/.photoshop-mcp");
    if (!root.exists) root.create();
    var dir = new Folder(root.fsName + "/exports");
    if (!dir.exists) dir.create();
    return new File(dir.fsName + "/" + name).fsName;
}

// Sorted files in dir (not recursive) whose extension is in exts ({".jpg": true, ...}).
// Returns { files: [{ path, name, base }] } or a failure object { ok:false, ... }.
function _recipes_batch_listAssets(dirPath, exts, label) {
    var folder = new Folder(dirPath);
    if (!folder.exists) {
        return { ok: false, code: "file_not_found", message: "Cannot read assets_dir: " + dirPath + " does not exist" };
    }
    if (!(Folder(dirPath) instanceof Folder)) {
        return { ok: false, code: "file_not_found", message: "assets_dir is not a directory: " + dirPath };
    }
    var all = folder.getFiles();
    var files = [];
    for (var i = 0; i < all.length; i++) {
        if (!(all[i] instanceof File)) continue;
        var name = decodeURI(all[i].name);
        var dot = name.lastIndexOf(".");
        if (dot < 0 || !exts.hasOwnProperty(name.slice(dot).toLowerCase())) continue;
        files.push({ path: all[i].fsName, name: name, base: dot > 0 ? name.slice(0, dot) : name });
    }
    if (files.length === 0) {
        var list = [];
        for (var e in exts) if (exts.hasOwnProperty(e)) list.push(e);
        return { ok: false, code: "file_not_found", message: "No supported " + label + " in " + dirPath + ". Supported: " + list.join(", ") };
    }
    files.sort(function (x, y) { return x.name < y.name ? -1 : (x.name > y.name ? 1 : 0); });
    return { files: files };
}

/**
 * @tool recipe_batch_watermark
 * @desc Apply a text or logo watermark to every image in a folder and export watermarked JPEGs (to ~/.photoshop-mcp/exports). Replaces the clunky record-an-action + File > Automate > Batch workflow.
 * Use when: the user wants to watermark many photos at once (copyright text, studio logo).
 * Do NOT use when: watermarking a single open document (use create_text_layer / place_image directly) or removing watermarks (not supported).
 * Returns: { ok, summary, output_paths, details: { processed, failed: [{ file, error }] } }. Files that fail are skipped, not fatal.
 * Preconditions: assets_dir exists; either text or logo_path given. No active document required.
 * Side effects: writes one JPEG per source image; source files are never modified.
 * @param assets_dir string Absolute path to the folder of images to watermark. Subdirectories are NOT recursed. Allowed extensions: jpg/jpeg/png/tif/tiff/webp.
 * @param text string? Watermark text (e.g. "(c) Jane Doe 2026"). White, semi-transparent. Required unless logo_path is given.
 * @param logo_path string? Absolute path to a logo image (transparent PNG recommended). Required unless text is given. If both are given, text wins.
 * @param position string? Watermark placement: bottom_right (default), bottom_left, top_right, top_left, center.
 * @param opacity number? Watermark layer opacity 0-100. Default 40.
 * @param margin_px number? Distance from the chosen edge(s) in pixels. Default 24 (ignored for center).
 * @param font_size number? Text watermark size in pixels. Default 0 = auto (4% of each image height, min 8px).
 * @param scale_pct number? Logo watermark width as a percentage of image width (1-100). Default 15. Logo mode only.
 * @param quality number? JPEG quality on the Photoshop 1-12 scale. Default 10.
 */
function recipe_batch_watermark(a) {
    var assetsDir = typeof a.assets_dir === "string" ? _recipes_batch_trim(a.assets_dir) : "";
    var text = typeof a.text === "string" ? _recipes_batch_trim(a.text) : "";
    var logoPath = typeof a.logo_path === "string" ? _recipes_batch_trim(a.logo_path) : "";
    var ci = _recipes_batch_clampInt;
    var quality = ci(a.quality, 1, 12, 10);
    var opacity = ci(a.opacity, 0, 100, 40);
    var marginPx = ci(a.margin_px, 0, 10000, 24);
    var fontSize = ci(a.font_size, 0, 2000, 0);
    var scalePct = ci(a.scale_pct, 1, 100, 15);
    var position = typeof a.position === "string" ? _recipes_batch_trim(a.position) : "";
    if (!/^(bottom_right|bottom_left|top_right|top_left|center)$/.test(position)) position = "bottom_right";

    if (!assetsDir || !_recipes_batch_isAbsolute(assetsDir)) {
        return { ok: false, code: "invalid_arguments", message: "assets_dir must be an absolute path." };
    }
    if (!text && !logoPath) {
        return { ok: false, code: "invalid_arguments", message: "Provide either text or logo_path for the watermark.", suggested_next_tool: "recipe_batch_watermark" };
    }
    if (logoPath && !text && !_recipes_batch_isAbsolute(logoPath)) {
        return { ok: false, code: "invalid_arguments", message: "logo_path must be an absolute path." };
    }

    var listed = _recipes_batch_listAssets(assetsDir, { ".jpg": 1, ".jpeg": 1, ".png": 1, ".tif": 1, ".tiff": 1, ".webp": 1 }, "images");
    if (!listed.files) return listed;

    if (logoPath && !text) {
        if (!new File(logoPath).exists) return { ok: false, code: "file_not_found", message: "Cannot read logo_path: " + logoPath };
        if (File(logoPath) instanceof Folder) return { ok: false, code: "file_not_found", message: "logo_path is not a file: " + logoPath };
    }

    var useText = text.length > 0;
    var stamp = (new Date()).getTime();

    function positionLayer(layer, doc, margin) {
        var b = layer.bounds;
        var lw = b[2].as("px") - b[0].as("px");
        var lh = b[3].as("px") - b[1].as("px");
        var W = doc.width.as("px");
        var H = doc.height.as("px");
        var targetLeft, targetTop;
        if (position === "top_left") {
            targetLeft = margin; targetTop = margin;
        } else if (position === "top_right") {
            targetLeft = W - margin - lw; targetTop = margin;
        } else if (position === "bottom_left") {
            targetLeft = margin; targetTop = H - margin - lh;
        } else if (position === "center") {
            targetLeft = (W - lw) / 2; targetTop = (H - lh) / 2;
        } else {
            targetLeft = W - margin - lw; targetTop = H - margin - lh;
        }
        layer.translate(new UnitValue(targetLeft - b[0].as("px"), "px"), new UnitValue(targetTop - b[1].as("px"), "px"));
    }

    var produced = [];
    var failed = [];
    for (var j = 0; j < listed.files.length; j++) {
        var spec = listed.files[j];
        var doc = null;
        try {
            doc = app.open(new File(spec.path));
            var W = doc.width.as("px");
            var H = doc.height.as("px");
            var wmLayer;
            if (useText) {
                wmLayer = doc.artLayers.add();
                wmLayer.kind = LayerKind.TEXT;
                var ti = wmLayer.textItem;
                ti.contents = text;
                var fs = fontSize;
                if (fs <= 0) fs = Math.max(8, Math.round(H * 0.04));
                ti.size = new UnitValue(fs, "px");
                var wmColor = new SolidColor();
                wmColor.rgb.red = 255;
                wmColor.rgb.green = 255;
                wmColor.rgb.blue = 255;
                ti.color = wmColor;
                ti.position = [new UnitValue(marginPx, "px"), new UnitValue(fs + marginPx, "px")];
            } else {
                var placeDesc = new ActionDescriptor();
                placeDesc.putPath(c2t("null"), new File(logoPath));
                executeAction(c2t("Plc "), placeDesc, DialogModes.NO);
                wmLayer = doc.activeLayer;
                var pb = wmLayer.bounds;
                var pw = pb[2].as("px") - pb[0].as("px");
                if (pw > 0) {
                    var factor = ((W * scalePct) / 100 / pw) * 100;
                    wmLayer.resize(factor, factor, AnchorPosition.MIDDLECENTER);
                }
            }
            positionLayer(wmLayer, doc, marginPx);
            wmLayer.opacity = opacity;

            var outFile = new File(_recipes_batch_exportPath("wm-" + spec.base + "-" + stamp + ".jpg"));
            var jpegOptions = new JPEGSaveOptions();
            jpegOptions.quality = quality;
            jpegOptions.embedColorProfile = true;
            doc.saveAs(outFile, jpegOptions, true);
            produced.push(outFile.fsName);
        } catch (eJob) {
            failed.push({ file: spec.path, error: String(eJob.message || eJob) });
        } finally {
            if (doc) {
                try { doc.close(SaveOptions.DONOTSAVECHANGES); } catch (eClose) {}
            }
        }
    }

    if (produced.length === 0) {
        return { ok: false, code: "recipe_runtime_error", message: "No images could be watermarked. First error: " + (failed.length ? failed[0].error : "unknown") };
    }
    return {
        ok: true,
        summary: "Watermarked " + produced.length + " image(s)" + (failed.length ? ", " + failed.length + " failed" : ""),
        undo_history_states_consumed: 0,
        output_paths: produced,
        details: { processed: produced.length, failed: failed }
    };
}

/**
 * @tool recipe_batch_mockup_replace
 * @desc Iterate a directory of asset images, replace the contents of the named Smart Object in the active mockup PSD for each asset, and export a flattened JPEG per variant (to ~/.photoshop-mcp/exports). The mockup's perspective/warp on the Smart Object is preserved.
 * Use when: the user has a mockup PSD and wants to render it once per design asset (logos, screens, product photos).
 * Do NOT use when: the asset is not a single layer (use place_image manually) or when the active document has no Smart Object with the requested name.
 * Returns: { ok, summary, output_paths, details: { variants: [{ source_asset, output_path }] } }.
 * Preconditions: active document containing a Smart Object layer named exactly as requested; assets_dir must exist and be readable.
 * Side effects: writes one JPEG per asset; the active mockup PSD ends up with the LAST asset placed.
 * @param smart_object_layer_name string Exact name of the Smart Object layer in the active document. Case-sensitive.
 * @param assets_dir string Absolute path to the directory containing asset files. Subdirectories are NOT recursed. Allowed extensions: jpg/jpeg/png/tif/tiff/psd/psb/webp.
 * @param quality number? JPEG quality on the Photoshop 1-12 scale. Default 10.
 * @history Batch Mockup Replace
 */
function recipe_batch_mockup_replace(a) {
    var layerName = typeof a.smart_object_layer_name === "string" ? _recipes_batch_trim(a.smart_object_layer_name) : "";
    var assetsDir = typeof a.assets_dir === "string" ? _recipes_batch_trim(a.assets_dir) : "";
    var quality = _recipes_batch_clampInt(a.quality, 1, 12, 10);

    if (!layerName) return { ok: false, code: "invalid_arguments", message: "smart_object_layer_name is required." };
    if (!assetsDir || !_recipes_batch_isAbsolute(assetsDir)) {
        return { ok: false, code: "invalid_arguments", message: "assets_dir must be an absolute path." };
    }
    var listed = _recipes_batch_listAssets(assetsDir,
        { ".jpg": 1, ".jpeg": 1, ".png": 1, ".tif": 1, ".tiff": 1, ".psd": 1, ".psb": 1, ".webp": 1 }, "assets");
    if (!listed.files) return listed;

    var doc = __mcp_requireDoc();
    function findLayer(container, name) {
        for (var i = 0; i < container.layers.length; i++) {
            if (container.layers[i].name === name) return container.layers[i];
        }
        for (var j = 0; j < container.layerSets.length; j++) {
            var nested = findLayer(container.layerSets[j], name);
            if (nested) return nested;
        }
        return null;
    }
    var target = findLayer(doc, layerName);
    if (!target) {
        return { ok: false, code: "layer_not_found", message: "Smart Object layer not found: " + layerName, suggested_next_tool: "get_layers" };
    }
    if (target.kind !== LayerKind.SMARTOBJECT) {
        return { ok: false, code: "unsupported_color_mode", message: 'Target layer "' + layerName + '" is not a Smart Object (kind=' + target.kind + ").", suggested_next_tool: "get_layers" };
    }
    doc.activeLayer = target;

    var produced = [];
    for (var v = 0; v < listed.files.length; v++) {
        var spec = listed.files[v];
        try {
            var assetFile = new File(spec.path);
            if (!assetFile.exists) {
                return { ok: false, code: "file_not_found", message: "Asset missing on disk: " + spec.path };
            }
            var replaceDesc = new ActionDescriptor();
            replaceDesc.putPath(c2t("null"), assetFile);
            replaceDesc.putInteger(c2t("PgNm"), 1);
            executeAction(s2t("placedLayerReplaceContents"), replaceDesc, DialogModes.NO);

            var outFile = new File(_recipes_batch_exportPath("mockup-" + spec.base + "-" + (new Date()).getTime() + ".jpg"));
            var jpegOptions = new JPEGSaveOptions();
            jpegOptions.quality = quality;
            jpegOptions.embedColorProfile = true;
            var flatDup = doc.duplicate("mcp-mockup-out-" + spec.base, true);
            try {
                flatDup.saveAs(outFile, jpegOptions, true);
                produced.push({ source_asset: spec.path, output_path: outFile.fsName });
            } finally {
                try { flatDup.close(SaveOptions.DONOTSAVECHANGES); } catch (eCloseF) {}
            }
            app.activeDocument = doc;
        } catch (eVariant) {
            return { ok: false, code: "recipe_runtime_error", message: "Variant " + spec.path + " failed: " + (eVariant.message || eVariant) };
        }
    }

    var paths = [];
    for (var k = 0; k < produced.length; k++) paths.push(produced[k].output_path);
    return {
        ok: true,
        summary: "Rendered " + produced.length + " mockup variant(s) into the export directory",
        undo_history_states_consumed: produced.length,
        output_paths: paths,
        details: { variants: produced, target_layer: layerName }
    };
}

// RFC-4180-ish CSV parser (quoted fields, "" escapes, CRLF/LF), as in their parseCsv.
function _recipes_batch_parseCsv(text) {
    var rows = [], row = [], field = "", inQuotes = false;
    for (var i = 0; i < text.length; i++) {
        var ch = text.charAt(i);
        if (inQuotes) {
            if (ch === '"') {
                if (text.charAt(i + 1) === '"') { field += '"'; i++; } else { inQuotes = false; }
            } else {
                field += ch;
            }
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === ",") {
            row.push(field);
            field = "";
        } else if (ch === "\n" || ch === "\r") {
            if (ch === "\r" && text.charAt(i + 1) === "\n") i++;
            row.push(field);
            field = "";
            if (row.length > 1 || row[0] !== "") rows.push(row);
            row = [];
        } else {
            field += ch;
        }
    }
    row.push(field);
    if (row.length > 1 || row[0] !== "") rows.push(row);
    return rows;
}

function _recipes_batch_xmlEscape(v) {
    return String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function _recipes_batch_variablesXml(columns, dataRows) {
    var esc = _recipes_batch_xmlEscape;
    var imageCell = /\.(png|jpe?g|webp|tiff?|psd|gif)$/i;
    var lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<!DOCTYPE variables PUBLIC "-//Adobe//DTD Variables 1.0//EN" "variables.dtd">',
        '<variables xmlns:v="http://ns.adobe.com/Variables/1.0/">'
    ];
    for (var c = 0; c < columns.length; c++) {
        lines.push('  <variable var="' + esc(columns[c]) + '" kind="text" visibility="visible" trait="textcontent" category=""></variable>');
    }
    lines.push("  <dataSetSet>");
    for (var r = 0; r < dataRows.length; r++) {
        lines.push('    <dataSet v:name="row_' + (r + 1) + '">');
        for (var k = 0; k < columns.length; k++) {
            var value = dataRows[r][k] === undefined ? "" : dataRows[r][k];
            var trimmed = _recipes_batch_trim(value);
            if (imageCell.test(trimmed)) {
                lines.push('      <variable var="' + esc(columns[k]) + '" kind="pixel" trait="fileref" category="image"><value>' + esc(trimmed) + "</value></variable>");
            } else {
                lines.push('      <variable var="' + esc(columns[k]) + '"><value>' + esc(value) + "</value></variable>");
            }
        }
        lines.push("    </dataSet>");
    }
    lines.push("  </dataSetSet>", "</variables>");
    return lines.join("\n");
}

/**
 * @tool recipe_csv_to_cards
 * @desc Data-driven graphics batch: convert a CSV file into Photoshop data sets, apply each row to the active template document and export one image per row. "Mail merge for images": name cards, badges, certificates, personalized banners. Not available on Photoshop 2021 (22.x) (no data sets in its scripting DOM): returns version_unsupported.
 * Users often say: csv to images, batch name cards, personalized banners, generate badges from spreadsheet, sertifika bastir.
 * CSV rules: first row = variable names matching the variables defined in the template PSD (Image > Variables > Define). A cell holding an absolute path to an image file (.png/.jpg/.webp/.tif/.psd) is treated as a pixel-replacement variable.
 * Use when: the user has a template PSD with variable-bound layers and a CSV of rows.
 * Do NOT use when: the document has no variables defined: define them in Photoshop first (Image > Variables > Define).
 * Returns: { ok, summary, details: { rows, exported, output_paths, xml_path } }.
 * Preconditions: active document with variable-bound layers; readable CSV file (UTF-8).
 * Side effects: writes a temp variables XML and one output file per row into output_dir.
 * @param csv_path string Absolute path to the CSV file (first row = variable names)
 * @param output_dir string Directory for generated files (created if missing)
 * @param format string? Output format: JPEG (default) or PNG
 */
function recipe_csv_to_cards(a) {
    var csvPath = typeof a.csv_path === "string" ? _recipes_batch_trim(a.csv_path) : "";
    var outputDir = typeof a.output_dir === "string" ? _recipes_batch_trim(a.output_dir) : "";
    var format = a.format === "PNG" ? "PNG" : "JPEG";
    if (!csvPath || !outputDir) {
        return { ok: false, code: "invalid_args", message: "csv_path and output_dir are required" };
    }
    if (app.documents.length > 0 && typeof app.activeDocument.importVariables !== "function") {
        return { ok: false, code: "version_unsupported", suggested_next_tool: "get_capabilities",
            message: "Photoshop " + app.version + " does not expose data sets (variables) to scripts, so CSV cards cannot be generated." };
    }

    var csvFile = new File(csvPath);
    csvFile.encoding = "UTF-8";
    if (!csvFile.exists || !csvFile.open("r")) {
        return { ok: false, code: "file_not_found", message: "Cannot read CSV: " + csvPath };
    }
    var csvText = csvFile.read();
    csvFile.close();
    if (csvText.charCodeAt(0) === 0xfeff) csvText = csvText.slice(1);

    var rows = _recipes_batch_parseCsv(csvText);
    if (rows.length < 2) {
        return { ok: false, code: "empty_csv", message: "CSV needs a header row plus at least one data row" };
    }
    var columns = [];
    for (var h = 0; h < rows[0].length; h++) {
        var col = _recipes_batch_trim(rows[0][h]);
        if (col) columns.push(col);
    }
    var dataRows = rows.slice(1);

    var xmlFile = new File(Folder.temp.fsName + "/photoshop-mcp-datasets-" + (new Date()).getTime() + ".xml");
    xmlFile.encoding = "UTF-8";
    if (!xmlFile.open("w")) {
        return { ok: false, code: "file_not_found", message: "Cannot write variables XML: " + xmlFile.fsName };
    }
    xmlFile.write(_recipes_batch_variablesXml(columns, dataRows));
    xmlFile.close();
    var xmlPath = xmlFile.fsName;

    if (app.documents.length === 0) {
        return { ok: false, code: "no_active_document", message: "Open the template PSD first", suggested_next_tool: "open_image" };
    }
    var doc = app.activeDocument;
    var folder = new Folder(outputDir);
    if (!folder.exists && !folder.create()) {
        return { ok: false, code: "output_dir_not_writable", message: "Cannot create output_dir: " + outputDir };
    }

    try {
        doc.importVariables(xmlFile);
    } catch (eImport) {
        return { ok: false, code: "import_failed", message: "importVariables failed (does the template have variable-bound layers?): " + (eImport.message || eImport), suggested_next_tool: "list_datasets" };
    }
    if (!doc.dataSets || doc.dataSets.length === 0) {
        return { ok: false, code: "no_datasets", message: "XML imported but no data sets appeared - verify variable names match the template (Image > Variables > Define)", suggested_next_tool: "list_datasets" };
    }

    var ext = format === "PNG" ? "png" : "jpg";
    var outputs = [];
    for (var i = 0; i < doc.dataSets.length; i++) {
        var set = doc.dataSets[i];
        doc.activeDataSet = set;
        var base = outputDir + "/" + set.name.replace(/[^a-zA-Z0-9_\-]+/g, "_");
        if (format === "PNG") {
            doc.saveAs(new File(base + "." + ext), new PNGSaveOptions(), true, Extension.LOWERCASE);
        } else {
            var jpg = new JPEGSaveOptions();
            jpg.quality = 10;
            doc.saveAs(new File(base + "." + ext), jpg, true, Extension.LOWERCASE);
        }
        outputs.push(base + "." + ext);
    }

    return {
        ok: true,
        summary: "Generated " + outputs.length + " card(s) from CSV rows",
        undo_history_states_consumed: 0,
        next_suggested_tool: "preview",
        details: { rows: dataRows.length, exported: outputs.length, output_paths: outputs, output_dir: outputDir, format: format, xml_path: xmlPath }
    };
}
