// Layer tools ported from src/tools/layer-tools.ts.

function _layers_byte(v, label) {
    if (typeof v !== "number" || !isFinite(v)) throw new Error(label + " must be a number from 0 to 255");
    return Math.max(0, Math.min(255, Math.round(v)));
}

function _layers_rgbChecked(v, label) {
    if (typeof v !== "number" || !isFinite(v) || v < 0 || v > 255) throw new Error(label + " must be a number from 0 to 255");
    return v;
}

// Optional number in [min, max]; undefined when absent.
function _layers_optNum(a, key, min, max, integer) {
    var raw = a[key];
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== "number" || !isFinite(raw)) throw new Error(key + " must be a finite number");
    var v = integer ? Math.round(raw) : raw;
    if (v < min || v > max) throw new Error(key + " must be between " + min + " and " + max);
    return v;
}

function _layers_resolveFont(name) {
    for (var i = 0; i < app.fonts.length; i++) {
        try {
            var f = app.fonts[i];
            if (f.postScriptName === name || f.name === name) return f.postScriptName;
        } catch (e) {}
    }
    return null;
}

function _layers_unitAs(value, unit) {
    try { return value.as(unit); } catch (eAs) {}
    try { return Number(value); } catch (eNum) {}
    return null;
}

function _layers_justName(j) {
    var names = ["LEFT", "CENTER", "RIGHT", "LEFTJUSTIFIED", "CENTERJUSTIFIED", "RIGHTJUSTIFIED", "FULLYJUSTIFIED"];
    for (var i = 0; i < names.length; i++) {
        try { if (j === Justification[names[i]]) return names[i]; } catch (e) {}
    }
    return String(j);
}

function _layers_readTextStyle(t) {
    var out = { contents: "", font: null, size: null, tracking: null, auto_leading: false, leading: null,
        kind: "point", box_width: null, box_height: null, alignment: "LEFT", red: null, green: null, blue: null };
    try { out.contents = String(t.contents); } catch (e1) {}
    try { out.font = t.font; } catch (e2) {}
    try { out.size = _layers_unitAs(t.size, "pt"); } catch (e3) {}
    try { out.tracking = t.tracking; } catch (e4) {}
    try { out.auto_leading = !!t.useAutoLeading; } catch (e5) {}
    try {
        var lv = t.leading, ln = null;
        try { ln = lv.as("pt"); } catch (e6) {}
        if (ln === null || isNaN(ln)) { try { ln = lv.value; } catch (e7) {} }
        if (ln === null || isNaN(ln)) ln = Number(lv);
        if (!isNaN(ln)) out.leading = ln;
    } catch (e8) {}
    try { if (t.kind === TextType.PARAGRAPHTEXT) out.kind = "paragraph"; } catch (e9) {}
    if (out.kind === "paragraph") {
        try { out.box_width = _layers_unitAs(t.width, "px"); } catch (e10) {}
        try { out.box_height = _layers_unitAs(t.height, "px"); } catch (e11) {}
    }
    try { out.alignment = _layers_justName(t.justification); } catch (e12) {}
    try {
        out.red = Math.round(t.color.rgb.red);
        out.green = Math.round(t.color.rgb.green);
        out.blue = Math.round(t.color.rgb.blue);
    } catch (e13) {}
    return out;
}

/**
 * @tool create_layer
 * @desc Create a new empty layer above the active layer.
 *
 * Use when: user needs a blank layer for painting, fills, or stacking content.
 * Do NOT use when: adding text — use create_text_layer.
 *
 * Returns: created layer name and context.
 * Preconditions: active document. Side effects: adds layer to history.
 * @param name string? Name for the new layer (optional)
 * @history New Layer
 */
function create_layer(a) {
    var doc = __mcp_requireDoc();
    var layer = doc.artLayers.add();
    if (a.name) layer.name = a.name;
    return { ok: true, summary: "Layer created" + (a.name ? ": " + a.name : ""), created: true,
        layerName: layer.name, context: getContextInfo() };
}

/**
 * @tool delete_layer
 * @desc Delete the active layer, including its pixels, mask, and effects.
 *
 * Use when: the user wants that layer removed from the stack.
 * Do NOT use when: it should only be hidden — use set_layer_visibility.
 * Do NOT use when: only the mask should go — use delete_layer_mask.
 * Do NOT use when: the whole stack should collapse — use flatten_image.
 *
 * Returns: confirmation that the layer was deleted.
 * Preconditions: active document and a deletable active layer. Side effects: destroys the layer. Reversible with undo while history holds it.
 */
function delete_layer(a) {
    var doc = __mcp_requireDoc();
    if (!doc.activeLayer) throw new Error("No active layer");
    var name = doc.activeLayer.name;
    doc.activeLayer.remove();
    return { ok: true, summary: "Layer deleted successfully", deleted: true, layerName: name };
}

/**
 * @tool create_text_layer
 * @desc Create a text layer with content, position, font, and optional typography (tracking, leading, paragraph box, alignment, color).
 *
 * Users often say: add title, letter spacing, line height, text box, 字间距, 行高, 排版.
 *
 * Use when: adding labels, titles, or typography to the design.
 * Do NOT use when: editing existing text — use update_text_content / set_text_style.
 * Do NOT use run_jsx for tracking/leading/box — pass those fields here.
 *
 * Returns: JSON { ok, summary, details: { layerName, text, style, context } }.
 * Use list_fonts to discover font names; set_text_font / set_text_style to change later.
 * Preconditions: active document. Side effects: adds text layer.
 * @param text string Text content
 * @param x number? X position in pixels (default 100)
 * @param y number? Y position in pixels (default 100)
 * @param fontSize number? Font size in points (default 24, 1-10000)
 * @param fontName string? Optional font display or PostScript name (resolved via app.fonts; see list_fonts)
 * @param tracking number? Character spacing in 1/1000 em (-1000 to 10000). Photoshop tracking.
 * @param leading number? Line height in points (min 0.1). Sets auto_leading false.
 * @param auto_leading boolean? Use Photoshop auto leading (ignores leading when true)
 * @param kind string? point = single-line; paragraph = wrapped text box (default point unless box_width/height set)
 * @param box_width number? Paragraph text box width in pixels, min 1 (implies kind=paragraph)
 * @param box_height number? Paragraph text box height in pixels, min 1 (implies kind=paragraph)
 * @param alignment string? Paragraph/point justification: LEFT, CENTER, RIGHT, LEFTJUSTIFIED, CENTERJUSTIFIED, RIGHTJUSTIFIED, FULLYJUSTIFIED
 * @param red number? Text color red 0-255 (give red, green and blue together)
 * @param green number? Text color green 0-255
 * @param blue number? Text color blue 0-255
 * @history Create Text Layer
 */
function create_text_layer(a) {
    var doc = __mcp_requireDoc();
    var text = a.text;
    if (typeof text !== "string" || text.length === 0) throw new Error("invalid_arguments: text is required");
    var x = (typeof a.x === "number" && isFinite(a.x)) ? a.x : 100;
    var y = (typeof a.y === "number" && isFinite(a.y)) ? a.y : 100;
    var fontSize = _layers_optNum(a, "fontSize", 1, 10000, false);
    if (fontSize === undefined) fontSize = 24;
    var fontName = (typeof a.fontName === "string") ? a.fontName.replace(/^\s+|\s+$/g, "") : "";
    if (a.fontName !== undefined && !fontName) throw new Error("invalid_arguments: fontName must be a non-empty string (see list_fonts)");

    var tracking = _layers_optNum(a, "tracking", -1000, 10000, true);
    var leading = _layers_optNum(a, "leading", 0.1, 10000, false);
    var boxW = _layers_optNum(a, "box_width", 1, 100000, true);
    var boxH = _layers_optNum(a, "box_height", 1, 100000, true);
    if (a.auto_leading !== undefined && typeof a.auto_leading !== "boolean") throw new Error("invalid_arguments: auto_leading must be a boolean");
    var kind = a.kind;
    if (kind !== undefined && kind !== "point" && kind !== "paragraph") throw new Error('invalid_arguments: kind must be "point" or "paragraph"');
    if (kind === undefined && (boxW !== undefined || boxH !== undefined)) kind = "paragraph";
    var alignment = a.alignment;
    if (alignment !== undefined && !/^(LEFT|CENTER|RIGHT|LEFTJUSTIFIED|CENTERJUSTIFIED|RIGHTJUSTIFIED|FULLYJUSTIFIED)$/.test(alignment)) {
        throw new Error("invalid_arguments: alignment must be one of LEFT, CENTER, RIGHT, LEFTJUSTIFIED, CENTERJUSTIFIED, RIGHTJUSTIFIED, FULLYJUSTIFIED");
    }
    var hasColor = a.red !== undefined || a.green !== undefined || a.blue !== undefined;
    var rgb = null;
    if (hasColor) {
        rgb = [a.red, a.green, a.blue];
        for (var i = 0; i < 3; i++) {
            if (typeof rgb[i] !== "number" || !isFinite(rgb[i])) throw new Error("invalid_arguments: red, green, and blue must all be 0-255 when setting color");
            rgb[i] = Math.round(rgb[i]);
            if (rgb[i] < 0 || rgb[i] > 255) throw new Error("invalid_arguments: red, green, and blue must be 0-255");
        }
    }
    var psFont = null;
    if (fontName) {
        psFont = _layers_resolveFont(fontName);
        if (!psFont) throw new Error("font_not_found: " + fontName);
    }

    var layer = doc.artLayers.add();
    layer.kind = LayerKind.TEXT;
    var t = layer.textItem;
    t.contents = text;
    t.position = [x, y];
    t.size = fontSize;
    if (psFont) t.font = psFont;
    if (tracking !== undefined) t.tracking = tracking;
    if (kind === "paragraph") {
        t.kind = TextType.PARAGRAPHTEXT;
        if (boxW) t.width = new UnitValue(boxW, "px");
        if (boxH) t.height = new UnitValue(boxH, "px");
    } else if (kind === "point") {
        t.kind = TextType.POINTTEXT;
    }
    if (a.auto_leading === true) {
        try { t.useAutoLeading = true; } catch (e1) {}
    } else if (leading !== undefined) {
        try { t.useAutoLeading = false; } catch (e2) {}
        try { t.leading = leading; } catch (e3) { t.leading = new UnitValue(leading, "pt"); }
    }
    if (alignment) t.justification = Justification[alignment];
    if (rgb) {
        var c = new SolidColor();
        c.rgb.red = rgb[0]; c.rgb.green = rgb[1]; c.rgb.blue = rgb[2];
        t.color = c;
    }

    var details = { created: true, layerName: layer.name, text: text, position: { x: x, y: y }, fontSize: fontSize,
        style: _layers_readTextStyle(t), context: getContextInfo() };
    if (psFont) details.font = t.font;
    return { ok: true, summary: 'Text layer created: "' + text + '" at (' + x + ", " + y + ")" + (fontName ? " with font " + fontName : ""),
        details: details, next_suggested_tool: "preview" };
}

/**
 * @tool fill_layer
 * @desc Fill the active layer with a solid RGB color. If a selection exists, only that region is filled and the selection stays; otherwise the whole layer is filled and the selection is cleared.
 *
 * Use when: a flat color fill on the active layer or on the current selection.
 * Do NOT use when: a new empty layer is needed first — use create_layer, then this.
 * Do NOT use when: the fill should be a two-color gradient — use fill_gradient.
 * Do NOT use when: the selection should be filled with surrounding content — use content_aware_fill.
 * Do NOT use when: the active layer is text — rasterize with rasterize_layer first, or recolor type with set_text_color.
 * A smart object is rasterized in place and then filled. No extra layer is created.
 *
 * Returns: the RGB color applied.
 * Preconditions: active document and an unlocked non-text layer. Side effects: overwrites those pixels. The same color on the same pixels is idempotent. Reversible with undo.
 * @param red number Red component (0-255)
 * @param green number Green component (0-255)
 * @param blue number Blue component (0-255)
 * @history Fill Layer
 */
function fill_layer(a) {
    var doc = __mcp_requireDoc();
    var r = _layers_rgbChecked(a.red, "red"), g = _layers_rgbChecked(a.green, "green"), b = _layers_rgbChecked(a.blue, "blue");
    var layer = doc.activeLayer;
    if (layer.allLocked) throw new Error("Cannot fill a fully locked layer: " + layer.name);
    if (layer.kind === LayerKind.TEXT) throw new Error("Cannot fill a text layer. Rasterize it first.");
    var rasterized = false;
    if (layer.kind === LayerKind.SMARTOBJECT) {
        layer.rasterize(RasterizeType.ENTIRELAYER);
        rasterized = true;
        layer = doc.activeLayer;
    }
    var color = new SolidColor();
    color.rgb.red = r; color.rgb.green = g; color.rgb.blue = b;
    var hadSelection = false;
    try { hadSelection = doc.selection.bounds != null; } catch (e) { hadSelection = false; }
    if (!hadSelection) doc.selection.selectAll();
    doc.selection.fill(color);
    if (!hadSelection) doc.selection.deselect();
    return { ok: true, summary: "Layer filled with RGB(" + r + ", " + g + ", " + b + ")", filled: true,
        rasterized: rasterized, layerName: layer.name, color: { red: r, green: g, blue: b } };
}

function _layers_gradPoint(x, y) {
    var d = new ActionDescriptor();
    d.putUnitDouble(c2t("Hrzn"), c2t("#Pxl"), x);
    d.putUnitDouble(c2t("Vrtc"), c2t("#Pxl"), y);
    return d;
}

function _layers_gradStop(location, r, g, b) {
    var clr = new ActionDescriptor();
    clr.putDouble(c2t("Rd  "), r);
    clr.putDouble(c2t("Grn "), g);
    clr.putDouble(c2t("Bl  "), b);
    var d = new ActionDescriptor();
    d.putInteger(c2t("Lctn"), location);
    d.putInteger(c2t("Mdpn"), 50);
    d.putObject(c2t("Clr "), c2t("RGBC"), clr);
    d.putEnumerated(c2t("Type"), c2t("Clry"), c2t("UsrS"));
    return d;
}

function _layers_transferStop(location) {
    var d = new ActionDescriptor();
    d.putInteger(c2t("Lctn"), location);
    d.putInteger(c2t("Mdpn"), 50);
    d.putUnitDouble(c2t("Opct"), c2t("#Prc"), 100.0);
    return d;
}

/**
 * @tool fill_gradient
 * @desc Paint a two-color linear gradient on the active layer pixels.
 *
 * Use when: the user asks for a color gradient, blend, or "mavi yeşil" style ramp on a layer.
 * Do NOT use when: a flat color is enough — use fill_layer.
 * Do NOT use when: the gradient should fade the layer into the background — use recipe_gradient_fade.
 * Do NOT use when: you would write ExtendScript. Document.gradients does not exist.
 *
 * Returns: the two colors and direction applied.
 * Preconditions: active document and an unlocked non-text layer. Side effects: overwrites those pixels, one history step. The same colors on the same pixels are idempotent. Reversible with undo.
 * @param fromRed number Start red (0-255)
 * @param fromGreen number Start green (0-255)
 * @param fromBlue number Start blue (0-255)
 * @param toRed number End red (0-255)
 * @param toGreen number End green (0-255)
 * @param toBlue number End blue (0-255)
 * @param direction string? Gradient axis: left_to_right, right_to_left, top_to_bottom, bottom_to_top (default left_to_right)
 * @history Fill Gradient
 */
function fill_gradient(a) {
    var doc = __mcp_requireDoc();
    var fr = _layers_byte(a.fromRed, "fromRed"), fg = _layers_byte(a.fromGreen, "fromGreen"), fb = _layers_byte(a.fromBlue, "fromBlue");
    var tr = _layers_byte(a.toRed, "toRed"), tg = _layers_byte(a.toGreen, "toGreen"), tb = _layers_byte(a.toBlue, "toBlue");
    var direction = a.direction;
    if (direction !== "right_to_left" && direction !== "top_to_bottom" && direction !== "bottom_to_top") direction = "left_to_right";
    var axis = {
        left_to_right: [0, 50, 100, 50],
        right_to_left: [100, 50, 0, 50],
        top_to_bottom: [50, 0, 50, 100],
        bottom_to_top: [50, 100, 50, 0]
    }[direction];

    var layer = doc.activeLayer;
    if (!layer) throw new Error("No active layer");
    if (layer.allLocked) throw new Error("Cannot fill a fully locked layer: " + layer.name);
    if (layer.kind === LayerKind.TEXT) throw new Error("Cannot fill a text layer. Rasterize it first.");
    if (layer.isBackgroundLayer) layer.isBackgroundLayer = false;

    var docW = doc.width.as("px"), docH = doc.height.as("px");
    var hadSelection = false;
    try { hadSelection = doc.selection.bounds != null; } catch (eSel) { hadSelection = false; }
    if (!hadSelection) doc.selection.selectAll();

    var args = new ActionDescriptor();
    args.putObject(c2t("From"), c2t("Pnt "), _layers_gradPoint(docW * axis[0] / 100, docH * axis[1] / 100));
    args.putObject(c2t("T   "), c2t("Pnt "), _layers_gradPoint(docW * axis[2] / 100, docH * axis[3] / 100));
    args.putEnumerated(c2t("Md  "), c2t("BlnM"), c2t("Nrml"));
    args.putEnumerated(c2t("Type"), c2t("GrdT"), c2t("Lnr "));
    args.putBoolean(c2t("Dthr"), true);
    args.putBoolean(c2t("UsMs"), false);
    args.putBoolean(c2t("Rvrs"), false);

    var grad = new ActionDescriptor();
    grad.putString(c2t("Nm  "), "Custom");
    grad.putEnumerated(c2t("GrdF"), c2t("GrdF"), c2t("CstS"));
    grad.putDouble(c2t("Intr"), 4096.0);
    var colors = new ActionList();
    colors.putObject(c2t("Clrt"), _layers_gradStop(0, fr, fg, fb));
    colors.putObject(c2t("Clrt"), _layers_gradStop(4096, tr, tg, tb));
    grad.putList(c2t("Clrs"), colors);
    var xfer = new ActionList();
    xfer.putObject(c2t("TrnS"), _layers_transferStop(0));
    xfer.putObject(c2t("TrnS"), _layers_transferStop(4096));
    grad.putList(c2t("Trns"), xfer);
    args.putObject(c2t("Grad"), c2t("Grdn"), grad);
    executeAction(c2t("Grdn"), args, DialogModes.NO);

    if (!hadSelection) { try { doc.selection.deselect(); } catch (eD) {} }
    return { ok: true,
        summary: "Layer filled with gradient RGB(" + fr + ", " + fg + ", " + fb + ") to RGB(" + tr + ", " + tg + ", " + tb + ") " + direction,
        filled: true, layerName: layer.name, direction: direction,
        from: { red: fr, green: fg, blue: fb }, to: { red: tr, green: tg, blue: tb } };
}

function _layers_isArtboardId(id) {
    try {
        var ref = new ActionReference();
        ref.putProperty(s2t("property"), s2t("artboardEnabled"));
        ref.putIdentifier(s2t("layer"), id);
        var desc = executeActionGet(ref);
        return desc.hasKey(s2t("artboardEnabled")) && desc.getBoolean(s2t("artboardEnabled"));
    } catch (e) {
        return false;
    }
}

function _layers_collect(container, out) {
    for (var i = 0; i < container.layers.length; i++) {
        var layer = container.layers[i];
        try {
            var entry = { name: layer.name, kind: String(layer.kind), visible: layer.visible, opacity: layer.opacity,
                blendMode: String(layer.blendMode), is_artboard: false };
            try { if (layer.typename === "LayerSet") entry.is_artboard = _layers_isArtboardId(layer.id); } catch (eAb) {}
            out.push(entry);
        } catch (e) {
            var n = "layer_" + out.length;
            try { n = layer.name; } catch (e2) {}
            out.push({ name: n, error: e.message || String(e) });
        }
        if (layer.typename === "LayerSet") _layers_collect(layer, out);
    }
}

/**
 * @tool get_layers
 * @desc List all layers in the active document with kind, visibility, and opacity.
 *
 * Use when: choosing a layer to edit, debugging structure, or after recipe_organize_layers.
 * Do NOT use when: only session summary is needed — use get_state (lighter).
 *
 * Returns: layerCount, layers array (LayerSets include is_artboard), context.
 * Preconditions: active document. Side effects: none.
 */
function get_layers(a) {
    var doc = __mcp_requireDoc();
    var layers = [];
    _layers_collect(doc, layers);
    return { ok: true, layerCount: layers.length, layers: layers, context: getContextInfo() };
}

function _layers_find(container, name) {
    for (var i = 0; i < container.layers.length; i++) {
        if (container.layers[i].name === name) return container.layers[i];
    }
    for (var j = 0; j < container.layerSets.length; j++) {
        var nested = _layers_find(container.layerSets[j], name);
        if (nested) return nested;
    }
    return null;
}

/**
 * @tool select_layer_by_name
 * @desc Select the active layer by exact name, including layers inside groups.
 *
 * Use when: a transform or property tool must target a named layer (scale_layer, etc.).
 * Do NOT use when: the layer is already active — check get_state first.
 *
 * Returns: selected, layerName, kind, bounds (best-effort), context.
 * First depth-first name match wins when duplicate names exist in different groups.
 * Preconditions: active document. Side effects: changes active layer.
 * @param name string Exact layer name (case-sensitive)
 */
function select_layer_by_name(a) {
    var doc = __mcp_requireDoc();
    if (typeof a.name !== "string" || a.name === "") throw new Error("name is required");
    var target = _layers_find(doc, a.name);
    if (!target) throw new Error("Layer not found: " + a.name);
    doc.activeLayer = target;
    var result = { ok: true, selected: true, layerName: target.name, kind: String(target.kind), context: getContextInfo() };
    try {
        var b = target.bounds;
        var l = b[0].as("px"), t = b[1].as("px"), r = b[2].as("px"), btm = b[3].as("px");
        result.bounds = { left: l, top: t, right: r, bottom: btm, width: r - l, height: btm - t };
    } catch (e) {}
    return result;
}
