// The ExtendScript DOM of the Photoshop builds tested (22.0) has no dataSets / importVariables.
function _data_unsupported(doc) {
    if (typeof doc.importVariables === "function" && doc.dataSets !== undefined) return null;
    return { ok: false, code: "version_unsupported",
        message: "Photoshop " + app.version + " does not expose data sets (variables) to scripts. Use Image > Variables > Data Sets by hand, or File > Export > Data Sets as Files.",
        suggested_next_tool: "get_capabilities" };
}

function _data_names(doc) {
    var names = [];
    try {
        for (var i = 0; i < doc.dataSets.length; i++) names.push(doc.dataSets[i].name);
    } catch (e) {}
    return names;
}

/**
 * @tool list_datasets
 * @desc List the data sets defined on the active document (Image > Variables > Data Sets). Not available on Photoshop 2021 (22.x): its scripting DOM has no data sets, so this returns version_unsupported.
 *
 * Use when: before applying data sets or debugging a data-driven template.
 *
 * Returns: JSON { ok, summary, details: { datasets, active, count } }.
 * Preconditions: active document with variables/data sets defined.
 */
function list_datasets(a) {
    var doc = __mcp_requireDoc();
    var unsupported = _data_unsupported(doc);
    if (unsupported) return unsupported;
    var names = _data_names(doc);
    var active = null;
    try { active = doc.activeDataSet ? doc.activeDataSet.name : null; } catch (e) {}
    return { ok: true, summary: names.length + " data set(s) on active document",
        details: { datasets: names, active: active, count: names.length },
        next_suggested_tool: "generate_from_datasets" };
}

/**
 * @tool import_datasets
 * @desc Import a Photoshop variables/data-sets XML file into the active document (the same file Image > Variables > Data Sets > Import accepts). Not available on Photoshop 2021 (22.x): its scripting DOM has no data sets, so this returns version_unsupported.
 *
 * Users often say: load data sets, import variables XML, data-driven graphics.
 *
 * Use when: the template PSD already has variable-bound layers and you want to load rows from an XML file.
 * Do NOT use when: generating a batch from a CSV directly — use recipe_csv_to_cards.
 *
 * Returns: JSON { ok, summary, details: { count, datasets } }.
 * Preconditions: active document with variables defined (Image > Variables > Define).
 * @param xml_path string Absolute path to the variables/data-sets XML file
 */
function import_datasets(a) {
    var doc = __mcp_requireDoc();
    var unsupported = _data_unsupported(doc);
    if (unsupported) return unsupported;
    var p = typeof a.xml_path === "string" ? a.xml_path.replace(/^\s+|\s+$/g, "") : "";
    if (!p) throw new Error("xml_path parameter is required");
    var f = new File(p);
    if (!f.exists) throw new Error("variables_xml_not_found: " + p);
    doc.importVariables(f);
    var names = _data_names(doc);
    return { ok: true, summary: "Imported " + names.length + " data set(s)",
        details: { imported: true, xml_path: f.fsName, count: names.length, datasets: names },
        next_suggested_tool: "generate_from_datasets" };
}

/**
 * @tool generate_from_datasets
 * @desc Batch-export the active document once per data set: applies each data set, saves a copy, moves on. "Mail merge for images". Not available on Photoshop 2021 (22.x): its scripting DOM has no data sets, so this returns version_unsupported.
 *
 * Users often say: generate all variants, batch personalize, render every row.
 *
 * Use when: data sets are already imported (import_datasets) and you want one file per row.
 *
 * Returns: JSON { ok, summary, details: { exported, skipped, output_paths } }.
 * Preconditions: active document with data sets. Side effects: writes files to output_dir.
 * @param output_dir string Directory for generated files (created if missing)
 * @param format string? Output format: JPEG, PNG or PSD (default JPEG)
 * @param dataset_names array? Subset of data set names (strings) to export (default: all)
 */
function generate_from_datasets(a) {
    var doc = __mcp_requireDoc();
    var unsupported = _data_unsupported(doc);
    if (unsupported) return unsupported;
    var dir = typeof a.output_dir === "string" ? a.output_dir.replace(/^\s+|\s+$/g, "") : "";
    if (!dir) throw new Error("output_dir parameter is required");
    var format = a.format ? String(a.format).toUpperCase() : "JPEG";
    if (format !== "JPEG" && format !== "PNG" && format !== "PSD") throw new Error("format must be JPEG, PNG or PSD");
    var names = [], i;
    if (a.dataset_names instanceof Array) {
        for (i = 0; i < a.dataset_names.length; i++) if (typeof a.dataset_names[i] === "string") names.push(a.dataset_names[i]);
    } else {
        names = _data_names(doc);
    }
    if (names.length === 0) throw new Error("No data sets to export — import a variables XML first");
    if (!doc.dataSets || doc.dataSets.length === 0) throw new Error("no_datasets: active document has no data sets — import a variables XML first");
    var folder = new Folder(dir);
    if (!folder.exists && !folder.create()) throw new Error("output_dir_not_writable: " + dir);
    var outputs = [], skipped = [];
    for (i = 0; i < names.length; i++) {
        var set = null;
        try { set = doc.dataSets.getByName(names[i]); } catch (eFind) {}
        if (!set) { skipped.push(names[i]); continue; }
        doc.activeDataSet = set;
        var base = folder.fsName + "/" + names[i].replace(/[^a-zA-Z0-9_\-]+/g, "_");
        var file, opts;
        if (format === "JPEG") {
            opts = new JPEGSaveOptions(); opts.quality = 10; file = new File(base + ".jpg");
        } else if (format === "PNG") {
            opts = new PNGSaveOptions(); file = new File(base + ".png");
        } else {
            opts = new PhotoshopSaveOptions(); file = new File(base + ".psd");
        }
        doc.saveAs(file, opts, true, Extension.LOWERCASE);
        outputs.push(file.fsName);
    }
    return { ok: true, summary: "Exported " + outputs.length + " file(s) from data sets",
        details: { exported: outputs.length, skipped: skipped, output_paths: outputs, output_dir: folder.fsName, format: format },
        next_suggested_tool: "preview" };
}
