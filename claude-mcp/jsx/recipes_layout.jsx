// Recipes: sticker outline, passport photo, web/social/carousel exports, layer tidy-up.
// Ported from alisaitteke/photoshop-mcp src/tools/recipes/*.ts.

function _recipes_layout_trim(s) { return String(s).replace(/^\s+|\s+$/g, ""); }

function _recipes_layout_clampInt(v, min, max, fallback) {
    if (typeof v !== "number" || !isFinite(v)) return fallback;
    return Math.max(min, Math.min(max, Math.round(v)));
}

function _recipes_layout_rand() { return Math.floor(Math.random() * 0xffffffff).toString(16); }

// Their resolveExportPath: absolute paths as-is, relative ones (or none) under ~/.photoshop-mcp/exports.
function _recipes_layout_exportPath(userPath, ext) {
    var home = $.getenv("USERPROFILE") || Folder("~").fsName;
    var root = new Folder(home + "/.photoshop-mcp");
    if (!root.exists) root.create();
    var dir = new Folder(root.fsName + "/exports");
    if (!dir.exists) dir.create();
    var p = userPath ? _recipes_layout_trim(userPath) : "";
    if (!p) p = "photoshop-export-" + (new Date()).getTime() + "-" + _recipes_layout_rand() + "." + ext;
    if (/^([a-zA-Z]:)?[\\\/]/.test(p)) return new File(p).fsName;
    if (/(^|[\\\/])\.\.([\\\/]|$)/.test(p)) throw new Error("Resolved path escapes Photoshop MCP exports directory");
    return new File(dir.fsName + "/" + p).fsName;
}

function _recipes_layout_rgb(r, g, b) {
    var c = new ActionDescriptor();
    c.putDouble(c2t("Rd  "), r);
    c.putDouble(c2t("Grn "), g);
    c.putDouble(c2t("Bl  "), b);
    return c;
}

function _recipes_layout_stroke(frameStyle, width, r, g, b, opacity) {
    var fx = new ActionDescriptor();
    fx.putBoolean(c2t("enab"), true);
    fx.putEnumerated(s2t("style"), s2t("frameStyle"), s2t(frameStyle));
    fx.putEnumerated(s2t("paintType"), s2t("frameFill"), s2t("solidColor"));
    fx.putEnumerated(c2t("Md  "), c2t("BlnM"), c2t("Nrml"));
    fx.putUnitDouble(c2t("Opct"), c2t("#Prc"), opacity);
    fx.putUnitDouble(c2t("Sz  "), c2t("#Pxl"), width);
    fx.putObject(c2t("Clr "), c2t("RGBC"), _recipes_layout_rgb(r, g, b));
    fx.putBoolean(s2t("overprint"), false);
    return fx;
}

function _recipes_layout_shadow(opacity, size, distance, angle) {
    var sh = new ActionDescriptor();
    sh.putBoolean(c2t("enab"), true);
    sh.putEnumerated(c2t("Md  "), c2t("BlnM"), c2t("Mltp"));
    sh.putObject(c2t("Clr "), c2t("RGBC"), _recipes_layout_rgb(0, 0, 0));
    sh.putUnitDouble(c2t("Opct"), c2t("#Prc"), opacity);
    sh.putBoolean(c2t("uglg"), false);
    sh.putUnitDouble(c2t("lagl"), c2t("#Ang"), angle);
    sh.putUnitDouble(c2t("Dstn"), c2t("#Pxl"), distance);
    sh.putUnitDouble(c2t("Ckmt"), c2t("#Pxl"), 0);
    sh.putUnitDouble(c2t("blur"), c2t("#Pxl"), size);
    sh.putUnitDouble(c2t("Nose"), c2t("#Prc"), 0);
    sh.putBoolean(c2t("AntA"), false);
    sh.putBoolean(s2t("layerConceals"), true);
    return sh;
}

function _recipes_layout_setEffects(effects) {
    var desc = new ActionDescriptor();
    var setRef = new ActionReference();
    setRef.putProperty(c2t("Prpr"), c2t("Lefx"));
    setRef.putEnumerated(c2t("Lyr "), c2t("Ordn"), c2t("Trgt"));
    desc.putReference(c2t("null"), setRef);
    desc.putObject(c2t("T   "), c2t("Lefx"), effects);
    executeAction(c2t("setd"), desc, DialogModes.NO);
}

// Center-crop doc to the target aspect, then resize to width x height.
function _recipes_layout_cropResize(dup, width, height) {
    var sw = dup.width.as("px");
    var sh = dup.height.as("px");
    var tgtRatio = width / height;
    var cropW, cropH;
    if (sw / sh > tgtRatio) {
        cropH = sh;
        cropW = Math.round(sh * tgtRatio);
    } else {
        cropW = sw;
        cropH = Math.round(sw / tgtRatio);
    }
    var left = Math.round((sw - cropW) / 2);
    var top = Math.round((sh - cropH) / 2);
    dup.crop([left, top, left + cropW, top + cropH]);
    dup.resizeImage(UnitValue(width, "px"), UnitValue(height, "px"), null, ResampleMethod.BICUBICSHARPER);
}

/**
 * @tool recipe_sticker_outline
 * @desc One-shot sticker / white-border outline. single: applies a solid stroke plus (optionally) a soft drop shadow to the active layer. die_cut: the classic double outline (a white border with a thin dark outer line) built by adding two stroked copies of the active layer. Both run in one undoable history step.
 * Users often say: sticker, white border, white outline, cut-out border, die-cut sticker, double outline, sticker effect, kontur ekle, beyaz cerceve, cift cizgi.
 * Use when: the user wants a sticker-style white outline around the active layer, optionally with a drop shadow, without assembling multiple layer styles by hand. Use outline_style="die_cut" when they ask for a die-cut / double-line sticker.
 * Do NOT use when: the user wants a single plain effect (use apply_layer_style). Do NOT use when: the layer must first be isolated (use recipe_remove_background first when there is still a background).
 * Returns: { ok, summary, undo_history_states_consumed, details: { outline_style, layer_name, stroke_width, stroke_position, stroke_rgb, shadow, border_layer?, line_layer? } }.
 * Preconditions: active document with a non-group active layer (pixel, text, or smart object). The white stroke defaults to 12px outside. die_cut forces the stroke outside and adds two layers named "<layer> - white border" and "<layer> - dark line".
 * Side effects: single sets the stroke (and adds/removes the drop shadow) on the active layer, preserving other existing effects. die_cut adds two stroked copies (original layer untouched on top). One undo reverts everything.
 * @param red number? Stroke color red (0-255, default 255 = white)
 * @param green number? Stroke color green (0-255, default 255 = white)
 * @param blue number? Stroke color blue (0-255, default 255 = white)
 * @param stroke_width number? Stroke width in pixels (0-250, default 12)
 * @param stroke_opacity number? Stroke opacity (0-100, default 100)
 * @param stroke_position string? Where the stroke sits relative to the layer edge: outside (default sticker look), inside, or center.
 * @param shadow boolean? Add a soft drop shadow under the sticker (default true).
 * @param shadow_opacity number? Drop shadow opacity (0-100, default 40)
 * @param shadow_size number? Drop shadow blur in pixels (0-250, default 12)
 * @param shadow_distance number? Drop shadow offset distance in pixels (0-250, default 6)
 * @param shadow_angle number? Drop shadow light angle in degrees (-360..360, default 120)
 * @param outline_style string? single (default): white border + optional shadow on the active layer. die_cut: white border plus a thin dark outer line, built by adding two stroked copies of the active layer (the original stays on top; stroke_position is forced to outside).
 * @param line_width number? die_cut only: thickness of the dark outer line in pixels (0-100, default 3)
 * @param line_red number? die_cut only: dark line color red (0-255, default 0 = black)
 * @param line_green number? die_cut only: dark line color green (0-255, default 0 = black)
 * @param line_blue number? die_cut only: dark line color blue (0-255, default 0 = black)
 * @history Sticker Outline
 */
function recipe_sticker_outline(a) {
    var ci = _recipes_layout_clampInt;
    var red = ci(a.red, 0, 255, 255), green = ci(a.green, 0, 255, 255), blue = ci(a.blue, 0, 255, 255);
    var strokeWidth = ci(a.stroke_width, 0, 250, 12);
    var strokeOpacity = ci(a.stroke_opacity, 0, 100, 100);
    var position = typeof a.stroke_position === "string" ? _recipes_layout_trim(a.stroke_position).toLowerCase() : "";
    var frameStyles = { outside: "outsetFrame", inside: "insetFrame", center: "centeredFrame" };
    if (!frameStyles.hasOwnProperty(position)) position = "outside";
    var shadow = a.shadow === undefined ? true : Boolean(a.shadow);
    var shadowOpacity = ci(a.shadow_opacity, 0, 100, 40);
    var shadowSize = ci(a.shadow_size, 0, 250, 12);
    var shadowDistance = ci(a.shadow_distance, 0, 250, 6);
    var shadowAngle = ci(a.shadow_angle, -360, 360, 120);
    var outlineStyle = typeof a.outline_style === "string" && _recipes_layout_trim(a.outline_style).toLowerCase() === "die_cut" ? "die_cut" : "single";
    var lineWidth = ci(a.line_width, 0, 100, 3);
    var lineRed = ci(a.line_red, 0, 255, 0), lineGreen = ci(a.line_green, 0, 255, 0), lineBlue = ci(a.line_blue, 0, 255, 0);

    var doc = __mcp_requireDoc();
    var layer = doc.activeLayer;
    if (!layer) {
        return { ok: false, code: "no_active_layer", message: "No active layer", suggested_next_tool: "get_state" };
    }
    if (layer.typename === "LayerSet") {
        return { ok: false, code: "active_is_group", message: "Active item is a layer group - select a pixel, text, or smart-object layer first.", suggested_next_tool: "get_state" };
    }

    if (outlineStyle === "die_cut") {
        var original = layer;
        var whiteCopy = original.duplicate();
        whiteCopy.name = original.name + " - white border";
        var darkCopy = original.duplicate();
        darkCopy.name = original.name + " - dark line";

        // Stack top -> bottom: original, whiteCopy (white border), darkCopy (thick dark line).
        try { darkCopy.move(original, ElementPlacement.PLACEAFTER); } catch (eDcMove1) {}
        try { whiteCopy.move(original, ElementPlacement.PLACEAFTER); } catch (eDcMove2) {}

        var whiteFx = new ActionDescriptor();
        whiteFx.putUnitDouble(c2t("Scl "), c2t("#Prc"), 100);
        whiteFx.putObject(s2t("frameFX"), s2t("frameFX"), _recipes_layout_stroke("outsetFrame", strokeWidth, red, green, blue, strokeOpacity));
        doc.activeLayer = whiteCopy;
        _recipes_layout_setEffects(whiteFx);

        var darkFx = new ActionDescriptor();
        darkFx.putUnitDouble(c2t("Scl "), c2t("#Prc"), 100);
        darkFx.putObject(s2t("frameFX"), s2t("frameFX"), _recipes_layout_stroke("outsetFrame", strokeWidth + lineWidth, lineRed, lineGreen, lineBlue, strokeOpacity));
        if (shadow) {
            darkFx.putObject(c2t("DrSh"), c2t("DrSh"), _recipes_layout_shadow(shadowOpacity, shadowSize, shadowDistance, shadowAngle));
        }
        doc.activeLayer = darkCopy;
        _recipes_layout_setEffects(darkFx);

        doc.activeLayer = original;

        return {
            ok: true,
            summary: "Die-cut sticker applied: " + strokeWidth + "px white border + " + lineWidth + "px dark line" + (shadow ? " + drop shadow" : ""),
            undo_history_states_consumed: 1,
            next_suggested_tool: "preview",
            details: {
                outline_style: "die_cut",
                layer_name: original.name,
                stroke_width: strokeWidth,
                stroke_position: "outside",
                stroke_rgb: [red, green, blue],
                line_width: lineWidth,
                line_rgb: [lineRed, lineGreen, lineBlue],
                shadow: shadow,
                border_layer: whiteCopy.name,
                line_layer: darkCopy.name
            }
        };
    }

    // Fresh Lefx descriptor, carrying over unrelated existing effects (glow, bevel, overlays...).
    // Only the stroke and drop shadow are owned by this recipe; an existing drop shadow is replaced.
    var existing = new ActionDescriptor();
    var getRef = new ActionReference();
    getRef.putProperty(c2t("Prpr"), c2t("Lefx"));
    getRef.putEnumerated(c2t("Lyr "), c2t("Ordn"), c2t("Trgt"));
    var currentEffects = executeActionGet(getRef);
    if (currentEffects.hasKey(c2t("Lefx"))) existing = currentEffects.getObjectValue(c2t("Lefx"));

    var effects = new ActionDescriptor();
    effects.putUnitDouble(c2t("Scl "), c2t("#Prc"), 100);
    var preserve = ["IrSh", "OrGl", "IrGl", "ebbl", "SoFi", "ClrO", "GrFl", "PtFl"];
    for (var i = 0; i < preserve.length; i++) {
        var pid = c2t(preserve[i]);
        if (existing.hasKey(pid)) effects.putObject(pid, pid, existing.getObjectValue(pid));
    }
    effects.putObject(s2t("frameFX"), s2t("frameFX"), _recipes_layout_stroke(frameStyles[position], strokeWidth, red, green, blue, strokeOpacity));
    // shadow=false: DrSh is not carried over, so any pre-existing drop shadow is removed.
    if (shadow) effects.putObject(c2t("DrSh"), c2t("DrSh"), _recipes_layout_shadow(shadowOpacity, shadowSize, shadowDistance, shadowAngle));
    _recipes_layout_setEffects(effects);

    return {
        ok: true,
        summary: "Sticker outline applied: " + strokeWidth + "px " + position + " stroke" + (shadow ? " + drop shadow" : ""),
        undo_history_states_consumed: 1,
        next_suggested_tool: "preview",
        details: {
            outline_style: "single",
            layer_name: layer.name,
            stroke_width: strokeWidth,
            stroke_position: position,
            stroke_rgb: [red, green, blue],
            shadow: shadow
        }
    };
}

/**
 * @tool recipe_passport_photo
 * @desc Turn the active portrait into a passport/ID photo: removes the background via Select Subject, replaces it with white, crops around the subject with ICAO-style headroom, resizes to the exact official pixel size at 300 DPI, and exports a JPEG. Optionally also builds a 10x15 cm print sheet with multiple copies.
 * Use when: passport photo, visa photo, ID photo, vesikalik, biyometrik fotograf.
 * Do NOT use when: the document has no clear single subject, or official compliance must be guaranteed: head-size rules are approximated from subject bounds (no face detection); official acceptance is NOT guaranteed.
 * Returns: { ok, summary, output_paths, details: { spec, width, height, sheet } }. Files go to ~/.photoshop-mcp/exports.
 * Preconditions: Select Subject (PS 2020+; PS 23+ uses the better v2 model); active document with a single-person portrait.
 * Side effects: writes one JPEG (+ one sheet JPEG when make_sheet); source document is unchanged.
 * @param spec string? Target size: us_2x2 (600x600 px), eu_35x45 (413x531 px), tr_50x60 (591x709 px). All at 300 DPI. Default us_2x2.
 * @param make_sheet boolean? Also export a 10x15 cm (1200x1800 px @300 DPI) print sheet tiled with copies. Default false.
 * @param quality number? JPEG quality on the Photoshop 1-12 scale. Default 11.
 * @history Passport Photo
 */
function recipe_passport_photo(a) {
    var specs = {
        us_2x2: { slug: "us_2x2", label: "US passport/visa 2x2 in", width: 600, height: 600 },
        eu_35x45: { slug: "eu_35x45", label: "EU/Schengen 35x45 mm", width: 413, height: 531 },
        tr_50x60: { slug: "tr_50x60", label: "Turkiye biyometrik 50x60 mm", width: 591, height: 709 }
    };
    var SHEET_W = 1200, SHEET_H = 1800; // 10x15 cm @ 300 DPI
    var specRaw = typeof a.spec === "string" ? _recipes_layout_trim(a.spec).toLowerCase() : "";
    if (specRaw && !specs.hasOwnProperty(specRaw)) {
        return { ok: false, code: "invalid_arguments", message: "spec must be one of us_2x2, eu_35x45, tr_50x60", suggested_next_tool: "recipe_passport_photo" };
    }
    var spec = specs[specRaw || "us_2x2"];
    var makeSheet = a.make_sheet === true;
    var quality = _recipes_layout_clampInt(a.quality, 1, 12, 11);

    var src = __mcp_requireDoc();
    var stamp = (new Date()).getTime();
    var photoPath = _recipes_layout_exportPath("passport-" + spec.slug + "-" + stamp + ".jpg", "jpg");
    var sheetPath = makeSheet ? _recipes_layout_exportPath("passport-" + spec.slug + "-sheet-" + stamp + ".jpg", "jpg") : "";

    var doc = src.duplicate("mcp-passport-" + stamp, true);
    function failPassport(errObj) {
        try { doc.close(SaveOptions.DONOTSAVECHANGES); } catch (eCloseF) {}
        return errObj;
    }

    try {
        var subjectSelected = false;
        try {
            doc.selection.selectSubject();
            subjectSelected = true;
        } catch (eDomSubject) {}
        if (!subjectSelected) {
            try {
                var cutoutDesc = new ActionDescriptor();
                cutoutDesc.putBoolean(s2t("sampleAllLayers"), false);
                executeAction(s2t("autoCutout"), cutoutDesc, DialogModes.NO);
            } catch (eSelectSubject) {
                return failPassport({ ok: false, code: "generative_unavailable", message: "Select Subject is not available: " + (eSelectSubject.message || eSelectSubject), suggested_next_tool: "get_capabilities" });
            }
        }

        var sb = null;
        try { sb = doc.selection.bounds; } catch (eBounds) { sb = null; }
        if (!sb) {
            return failPassport({ ok: false, code: "selection_required", message: "Select Subject found no subject - use a document with a clear single-person portrait." });
        }

        var sbL = sb[0].as("px"), sbT = sb[1].as("px"), sbR = sb[2].as("px"), sbB = sb[3].as("px");
        var subjectW = sbR - sbL;
        var subjectH = sbB - sbT;
        if (subjectW < 20 || subjectH < 20) {
            return failPassport({ ok: false, code: "selection_required", message: "Detected subject is too small (" + Math.round(subjectW) + "x" + Math.round(subjectH) + "px) to frame a passport photo." });
        }

        // White background: invert subject selection and fill.
        var white = new SolidColor();
        white.rgb.red = 255;
        white.rgb.green = 255;
        white.rgb.blue = 255;
        doc.selection.invert();
        doc.selection.fill(white);
        doc.selection.deselect();

        // ICAO-style framing: subject about 72% of frame height, ~10% headroom above.
        var docW = doc.width.as("px");
        var docH = doc.height.as("px");
        var aspect = spec.width / spec.height;
        var cropH = subjectH / 0.72;
        var cropW = cropH * aspect;
        if (cropW > docW) { cropW = docW; cropH = cropW / aspect; }
        if (cropH > docH) { cropH = docH; cropW = cropH * aspect; }
        var cropLeft = (sbL + sbR) / 2 - cropW / 2;
        var cropTop = sbT - 0.10 * cropH;
        if (cropLeft < 0) cropLeft = 0;
        if (cropTop < 0) cropTop = 0;
        if (cropLeft + cropW > docW) cropLeft = docW - cropW;
        if (cropTop + cropH > docH) cropTop = docH - cropH;

        doc.crop([Math.round(cropLeft), Math.round(cropTop), Math.round(cropLeft + cropW), Math.round(cropTop + cropH)]);
        doc.resizeImage(UnitValue(spec.width, "px"), UnitValue(spec.height, "px"), 300, ResampleMethod.BICUBIC);

        var photoFile = new File(photoPath);
        var jpegOptions = new JPEGSaveOptions();
        jpegOptions.quality = quality;
        jpegOptions.embedColorProfile = true;
        doc.saveAs(photoFile, jpegOptions, true);

        var paths = [photoFile.fsName];
        var sheetCopies = 0;

        if (makeSheet) {
            try { doc.activeLayer.isBackgroundLayer = false; } catch (eBg) {}
            var cols = Math.floor(SHEET_W / spec.width);
            var rows = Math.floor(SHEET_H / spec.height);
            var sheet = app.documents.add(UnitValue(SHEET_W, "px"), UnitValue(SHEET_H, "px"), 300,
                "mcp-passport-sheet", NewDocumentMode.RGB, DocumentFill.WHITE);
            for (var r = 0; r < rows; r++) {
                for (var c = 0; c < cols; c++) {
                    // Layers can only be duplicated from, and moved in, the frontmost document.
                    app.activeDocument = doc;
                    var copyLayer = doc.artLayers[0].duplicate(sheet, ElementPlacement.PLACEATBEGINNING);
                    app.activeDocument = sheet;
                    var cb = copyLayer.bounds;
                    copyLayer.translate(new UnitValue(c * spec.width - cb[0].as("px"), "px"),
                        new UnitValue(r * spec.height - cb[1].as("px"), "px"));
                    sheetCopies++;
                }
            }
            var sheetFile = new File(sheetPath);
            sheet.saveAs(sheetFile, jpegOptions, true);
            sheet.close(SaveOptions.DONOTSAVECHANGES);
            sheet = null;
            paths.push(sheetFile.fsName);
        }

        doc.close(SaveOptions.DONOTSAVECHANGES);

        return {
            ok: true,
            summary: "Passport photo exported at " + spec.width + "x" + spec.height + "px @300DPI (" + spec.label + ")" + (sheetCopies ? " + print sheet with " + sheetCopies + " copies" : ""),
            undo_history_states_consumed: 0,
            output_paths: paths,
            details: { spec: spec.slug, width: spec.width, height: spec.height, sheet: makeSheet, sheet_copies: sheetCopies }
        };
    } catch (ePassport) {
        try { doc.close(SaveOptions.DONOTSAVECHANGES); } catch (eClose) {}
        try { if (sheet) sheet.close(SaveOptions.DONOTSAVECHANGES); } catch (eCloseSheet) {}
        return { ok: false, code: "recipe_runtime_error", message: "Passport photo failed: " + (ePassport.message || ePassport) };
    }
}

/**
 * @tool recipe_prepare_for_web
 * @desc Export a web-optimized version of the active document: duplicate, convert to sRGB, downscale longest edge, sharpen for screen, save to disk. The source PSD stays untouched.
 * Use when: the user wants a shareable JPEG/PNG sized for the web from the current artwork.
 * Do NOT use when: the user wants multiple platform-specific exports (use recipe_export_social_variants). Do NOT call save_document afterwards; this recipe already wrote the file.
 * Returns: { ok, summary, output_paths, undo_history_states_consumed }.
 * Preconditions: active document. Format is jpeg (default) or png.
 * Side effects: writes one file to disk; the source document is unchanged.
 * @param max_dimension_px number? Longest-edge pixel cap (default 2048). Min 64, max 8192.
 * @param format string? Output format: jpeg (default) or png.
 * @param quality number? JPEG quality on the Photoshop 1-12 scale. Default 9. Ignored for png.
 * @param path string? Optional output path. Absolute paths used as-is. Relative paths resolve under ~/.photoshop-mcp/exports. Omit to auto-generate.
 * @history Prepare for Web
 */
function recipe_prepare_for_web(a) {
    var maxDim = _recipes_layout_clampInt(a.max_dimension_px, 64, 8192, 2048);
    var format = typeof a.format === "string" && _recipes_layout_trim(a.format).toLowerCase() === "png" ? "png" : "jpeg";
    var quality = _recipes_layout_clampInt(a.quality, 1, 12, 9);
    var userPath = typeof a.path === "string" ? a.path : "";

    var ext = format === "jpeg" ? "jpg" : "png";
    var outPath = _recipes_layout_exportPath(userPath, ext);
    if (outPath.toLowerCase().slice(-(ext.length + 1)) !== "." + ext) outPath = outPath + "." + ext;
    if (!_recipes_layout_trim(userPath)) {
        outPath = outPath.replace("." + ext, "-" + Math.floor(Math.random() * 65536).toString(16) + "." + ext);
    }

    var src = __mcp_requireDoc();
    var dup = src.duplicate("mcp-prepare-" + (new Date()).getTime(), true);
    try {
        try { dup.convertProfile("sRGB IEC61966-2.1", Intent.RELATIVECOLORIMETRIC, true, true); } catch (eProfile) {}

        var w = dup.width.as("px");
        var h = dup.height.as("px");
        var longest = Math.max(w, h);
        if (longest > maxDim) {
            var ratio = maxDim / longest;
            dup.resizeImage(UnitValue(Math.round(w * ratio), "px"), UnitValue(Math.round(h * ratio), "px"), null, ResampleMethod.BICUBICSHARPER);
        }

        try { dup.activeLayer.applyUnSharpMask(30, 0.6, 0); } catch (eSharpen) {}

        var outFile = new File(outPath);
        if (format === "jpeg") {
            var jpegOptions = new JPEGSaveOptions();
            jpegOptions.quality = quality;
            jpegOptions.embedColorProfile = true;
            dup.saveAs(outFile, jpegOptions, true);
        } else {
            var pngOptions = new PNGSaveOptions();
            pngOptions.compression = 9;
            pngOptions.interlaced = false;
            dup.saveAs(outFile, pngOptions, true);
        }
        var finalW = dup.width.as("px");
        var finalH = dup.height.as("px");
        dup.close(SaveOptions.DONOTSAVECHANGES);

        return {
            ok: true,
            summary: "Exported web-optimized " + format.toUpperCase() + " at " + finalW + "x" + finalH + "px",
            undo_history_states_consumed: 0,
            output_paths: [outFile.fsName],
            next_suggested_tool: "preview",
            details: { format: format, quality: format === "jpeg" ? quality : 0, max_dimension_px: maxDim }
        };
    } catch (eOuter) {
        try { dup.close(SaveOptions.DONOTSAVECHANGES); } catch (eClose) {}
        return { ok: false, code: "recipe_runtime_error", message: "Prepare-for-web failed: " + (eOuter.message || eOuter) };
    }
}

/**
 * @tool recipe_export_social_variants
 * @desc Render one JPEG per requested social-media platform from the active document. Each variant is center-cropped/resized to the platform spec and saved to disk (~/.photoshop-mcp/exports).
 * Use when: the user wants multi-platform deliverables in one shot.
 * Do NOT use when: only one export is needed (use recipe_prepare_for_web instead) or when platforms differ by content rather than crop (recipe does not change content, only frame).
 * Returns: { ok, summary, output_paths, details: { variants } }.
 * Preconditions: active document. Aspect ratios that differ from the source result in a center-crop (no padding).
 * Side effects: writes one file per platform; source unchanged.
 * @param platforms array? Slugs of platforms to export (array, or a comma-separated string). Known: instagram_post, instagram_story, instagram_reel, x_post, x_header, facebook_post, facebook_cover, linkedin_post, linkedin_banner, youtube_thumbnail, tiktok_vertical, pinterest_pin. Default: instagram_post, instagram_story, x_post.
 * @param quality number? JPEG quality on the Photoshop 1-12 scale. Default 9.
 * @history Export Social Variants
 */
function recipe_export_social_variants(a) {
    var specs = {
        instagram_post: [1080, 1080], instagram_story: [1080, 1920], instagram_reel: [1080, 1920],
        x_post: [1600, 900], x_header: [1500, 500], facebook_post: [1200, 630], facebook_cover: [1640, 624],
        linkedin_post: [1200, 627], linkedin_banner: [1584, 396], youtube_thumbnail: [1280, 720],
        tiktok_vertical: [1080, 1920], pinterest_pin: [1000, 1500]
    };
    var slugs = [];
    if (a.platforms instanceof Array) {
        for (var s = 0; s < a.platforms.length; s++) if (typeof a.platforms[s] === "string") slugs.push(a.platforms[s]);
    } else if (typeof a.platforms === "string") {
        var parts = a.platforms.split(/[,\s]+/);
        for (var p = 0; p < parts.length; p++) if (parts[p].length > 0) slugs.push(parts[p]);
    }
    if (slugs.length === 0) slugs = ["instagram_post", "instagram_story", "x_post"];

    var variants = [], seen = {};
    for (var n = 0; n < slugs.length; n++) {
        var key = _recipes_layout_trim(slugs[n]).toLowerCase();
        if (seen[key] || !specs.hasOwnProperty(key)) continue;
        seen[key] = true;
        variants.push({ slug: key, width: specs[key][0], height: specs[key][1],
            path: _recipes_layout_exportPath("social-" + key + "-" + (new Date()).getTime() + ".jpg", "jpg") });
    }
    if (variants.length === 0) {
        return { ok: false, code: "invalid_arguments", message: "No valid platform slugs provided.", suggested_next_tool: "recipe_export_social_variants" };
    }
    var quality = _recipes_layout_clampInt(a.quality, 1, 12, 9);

    var src = __mcp_requireDoc();
    var produced = [];
    for (var i = 0; i < variants.length; i++) {
        var spec = variants[i];
        var dup = src.duplicate("mcp-social-" + spec.slug + "-" + (new Date()).getTime(), true);
        try {
            try { dup.convertProfile("sRGB IEC61966-2.1", Intent.RELATIVECOLORIMETRIC, true, true); } catch (eProfile) {}
            _recipes_layout_cropResize(dup, spec.width, spec.height);

            var outFile = new File(spec.path);
            var jpegOptions = new JPEGSaveOptions();
            jpegOptions.quality = quality;
            jpegOptions.embedColorProfile = true;
            dup.saveAs(outFile, jpegOptions, true);

            produced.push({ slug: spec.slug, path: outFile.fsName, width: spec.width, height: spec.height });
            dup.close(SaveOptions.DONOTSAVECHANGES);
        } catch (eVariant) {
            try { dup.close(SaveOptions.DONOTSAVECHANGES); } catch (eClose) {}
            return { ok: false, code: "recipe_runtime_error", message: "Variant " + spec.slug + " failed: " + (eVariant.message || eVariant) };
        }
    }

    var paths = [];
    for (var k = 0; k < produced.length; k++) paths.push(produced[k].path);
    return {
        ok: true,
        summary: "Exported " + produced.length + " social variant(s)",
        undo_history_states_consumed: 0,
        output_paths: paths,
        details: { variants: produced }
    };
}

/**
 * @tool recipe_split_carousel
 * @desc Split the active wide document into N equal vertical slices and export them as sequentially numbered files (~/.photoshop-mcp/exports) for a seamless Instagram/TikTok carousel (panorama swipe effect).
 * Use when: the user wants a seamless/swipeable carousel, split panorama, or multi-slide export of one wide design. Typical request: "split this into a 5-slide carousel".
 * Do NOT use when: the user wants the same content reframed per platform (use recipe_export_social_variants) or a single crop (use crop_document).
 * Returns: { ok, summary, output_paths (in slide order), details: { slides, slice_width } }.
 * Preconditions: active document whose width is at least slides pixels.
 * Side effects: writes one file per slide; source document is unchanged.
 * @param slides number Number of carousel slides to split into (2-10).
 * @param slide_width number? Optional final slide width in px (e.g. 1080). Requires slide_height. Each slice is center-cropped/resized to this size. Omit to keep native slice dimensions.
 * @param slide_height number? Optional final slide height in px (e.g. 1350 for Instagram portrait). Requires slide_width.
 * @param format string? Output format: jpg (default) or png.
 * @param quality number? JPEG quality on the Photoshop 1-12 scale (jpg only). Default 10.
 * @history Split Carousel
 */
function recipe_split_carousel(a) {
    var slides = typeof a.slides === "number" && isFinite(a.slides) ? Math.round(a.slides) : 0;
    if (slides < 2 || slides > 10) {
        return { ok: false, code: "invalid_arguments", message: "slides is required and must be between 2 and 10.", suggested_next_tool: "recipe_split_carousel" };
    }
    var format = a.format === "png" ? "png" : "jpg";
    var quality = _recipes_layout_clampInt(a.quality, 1, 12, 10);
    var hasWidth = typeof a.slide_width === "number" && a.slide_width > 0;
    var hasHeight = typeof a.slide_height === "number" && a.slide_height > 0;
    if (hasWidth !== hasHeight) {
        return { ok: false, code: "invalid_arguments", message: "slide_width and slide_height must be provided together.", suggested_next_tool: "recipe_split_carousel" };
    }
    var resize = hasWidth && hasHeight;
    var slideWidth = resize ? Math.round(a.slide_width) : 0;
    var slideHeight = resize ? Math.round(a.slide_height) : 0;

    var src = __mcp_requireDoc();
    var W = src.width.as("px");
    var H = src.height.as("px");
    if (W < slides) {
        return { ok: false, code: "invalid_arguments", message: "Document width " + W + "px is smaller than the requested slide count (" + slides + ")." };
    }

    var stamp = (new Date()).getTime();
    var produced = [];
    for (var i = 0; i < slides; i++) {
        var seq = (i + 1 < 10 ? "0" : "") + (i + 1);
        var path = _recipes_layout_exportPath("carousel-" + stamp + "-" + seq + "." + format, format);
        var left = Math.round((i * W) / slides);
        var right = Math.round(((i + 1) * W) / slides);
        var dup = src.duplicate("mcp-carousel-" + (i + 1) + "-" + (new Date()).getTime(), true);
        try {
            try { dup.convertProfile("sRGB IEC61966-2.1", Intent.RELATIVECOLORIMETRIC, true, true); } catch (eProfile) {}
            dup.crop([left, 0, right, H]);
            if (resize) _recipes_layout_cropResize(dup, slideWidth, slideHeight);

            var outFile = new File(path);
            var saveOptions;
            if (format === "png") {
                saveOptions = new PNGSaveOptions();
            } else {
                saveOptions = new JPEGSaveOptions();
                saveOptions.quality = quality;
                saveOptions.embedColorProfile = true;
            }
            dup.saveAs(outFile, saveOptions, true);

            produced.push(outFile.fsName);
            dup.close(SaveOptions.DONOTSAVECHANGES);
        } catch (eSlide) {
            try { dup.close(SaveOptions.DONOTSAVECHANGES); } catch (eClose) {}
            return { ok: false, code: "recipe_runtime_error", message: "Slide " + (i + 1) + " failed: " + (eSlide.message || eSlide) };
        }
    }

    return {
        ok: true,
        summary: "Split document into " + produced.length + " carousel slide(s)",
        undo_history_states_consumed: 0,
        output_paths: produced,
        details: { slides: slides, slice_width: Math.round(W / slides) }
    };
}

/**
 * @tool recipe_organize_layers
 * @desc Tidy the active document's layer stack: rename layers using a consistent scheme and optionally auto-group them by kind. Never deletes, merges or rasterizes: visual output stays identical.
 * Use when: the user complains about layer mess ("layer 1 copy 2", "untitled 7") or asks for organization.
 * Do NOT use when: the user wants smart, semantic naming based on layer content beyond text: recipe only summarizes text layers, not image content.
 * Returns: { ok, summary, details: { renamed_count, group_count } }.
 * Preconditions: active document.
 * Side effects: renames top-level layers and (optionally) moves them into kind-grouped folders; one undo reverts everything.
 * @param naming_scheme string? How to rename layers: type_index (default, e.g. text_01), content_summary (text layers get a slug of their content; other kinds get type_index), preserve (do not rename).
 * @param auto_group boolean? Group layers by kind (text / image / shape / adjustment). Default true. A kind whose layers are interleaved with other layers is left ungrouped, so the look never changes. The Background layer is never renamed or moved.
 * @history Organize Layers
 */
function recipe_organize_layers(a) {
    var naming = typeof a.naming_scheme === "string" ? _recipes_layout_trim(a.naming_scheme).toLowerCase() : "";
    if (naming !== "content_summary" && naming !== "preserve") naming = "type_index";
    var autoGroup = a.auto_group !== false;

    var doc = __mcp_requireDoc();
    if (doc.layers.length < 1) {
        return { ok: false, code: "recipe_no_result", message: "No layers to organize." };
    }

    var allLayers = [];
    for (var i = 0; i < doc.layers.length; i++) {
        var l = doc.layers[i];
        try { if (l.typename === "LayerSet" || l.isBackgroundLayer) continue; } catch (eType) {}
        allLayers.push(l);
    }

    function kindGroupName(layer) {
        try {
            var k = layer.kind;
            if (k === LayerKind.TEXT) return "Text";
            if (k === LayerKind.SMARTOBJECT) return "Smart Objects";
            if (k === LayerKind.SOLIDFILL || k === LayerKind.GRADIENTFILL || k === LayerKind.PATTERNFILL) return "Fills";
            if (k === LayerKind.BRIGHTNESSCONTRAST || k === LayerKind.LEVELS || k === LayerKind.CURVES || k === LayerKind.HUESATURATION || k === LayerKind.COLORBALANCE || k === LayerKind.SELECTIVECOLOR || k === LayerKind.PHOTOFILTER || k === LayerKind.GRADIENTMAP ||
                k === LayerKind.VIBRANCE || k === LayerKind.EXPOSURE || k === LayerKind.COLORLOOKUP || k === LayerKind.CHANNELMIXER ||
                k === LayerKind.BLACKANDWHITE || k === LayerKind.INVERSION || k === LayerKind.POSTERIZE || k === LayerKind.THRESHOLD) return "Adjustments";
        } catch (eKind) {}
        return "Images";
    }

    function slugify(text) {
        var s = String(text || "").toLowerCase();
        s = s.replace(/[^a-z0-9]+/g, "_");
        s = s.replace(/^_+|_+$/g, "");
        if (!s) s = "untitled";
        return s.slice(0, 32);
    }

    var renamedCount = 0;
    var typeCounters = {};
    function nextIndexName(kindLabel) {
        if (!typeCounters[kindLabel]) typeCounters[kindLabel] = 0;
        typeCounters[kindLabel] += 1;
        var idx = typeCounters[kindLabel];
        return kindLabel + "_" + (idx < 10 ? "0" + idx : String(idx));
    }

    for (var j = 0; j < allLayers.length; j++) {
        var layer = allLayers[j];
        var kindLabel = "";
        try {
            if (layer.kind === LayerKind.TEXT) kindLabel = "text";
            else if (layer.kind === LayerKind.SMARTOBJECT) kindLabel = "smartobject";
            else if (layer.kind === LayerKind.NORMAL) kindLabel = "image";
            else kindLabel = "layer";
        } catch (eK) { kindLabel = "layer"; }

        var newName = layer.name;
        if (naming === "type_index") {
            newName = nextIndexName(kindLabel);
        } else if (naming === "content_summary") {
            if (kindLabel === "text") {
                try {
                    newName = "text_" + slugify(layer.textItem.contents);
                } catch (eText) {
                    if (!typeCounters[kindLabel]) typeCounters[kindLabel] = 0;
                    typeCounters[kindLabel] += 1;
                    newName = "text_" + typeCounters[kindLabel];
                }
            } else {
                newName = nextIndexName(kindLabel);
            }
        }

        if (newName !== layer.name) {
            layer.name = newName;
            renamedCount += 1;
        }
    }

    // Grouping must not change the stack order (adjustments only affect what is below them), so a kind
    // is grouped only when its layers already sit next to each other among the top-level items.
    var groupCount = 0, groupSkipped = [];
    if (autoGroup) {
        var runs = {}, order = [];
        for (var t = 0; t < doc.layers.length; t++) {
            var item = doc.layers[t], key = null;
            try { if (item.typename !== "LayerSet" && !item.isBackgroundLayer) key = kindGroupName(item); } catch (eKey) {}
            var prev = order.length ? order[order.length - 1] : null;
            if (key !== null && prev === key) { runs[key].layers.push(item); continue; }
            order.push(key);
            if (key === null) continue;
            if (runs[key]) runs[key].split = true;
            else runs[key] = { layers: [item], split: false };
        }
        for (var gName in runs) {
            if (!runs.hasOwnProperty(gName)) continue;
            if (runs[gName].split) { groupSkipped.push(gName); continue; }
            var members = runs[gName].layers;
            var grp = doc.layerSets.add();
            grp.name = gName;
            grp.move(members[0], ElementPlacement.PLACEBEFORE);
            for (var g = members.length - 1; g >= 0; g--) members[g].move(grp, ElementPlacement.INSIDE);
            groupCount += 1;
        }
    }

    return {
        ok: true,
        summary: "Organized layers - renamed " + renamedCount + ", created " + groupCount + " group(s)" +
            (groupSkipped.length ? "; left " + groupSkipped.join(", ") + " ungrouped (interleaved with other layers, grouping would change the look)" : ""),
        undo_history_states_consumed: 1,
        next_suggested_tool: "get_layers",
        details: { naming_scheme: naming, auto_group: autoGroup, renamed_count: renamedCount, group_count: groupCount,
            not_grouped_kinds: groupSkipped }
    };
}
