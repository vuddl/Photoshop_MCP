// Text tools (ported from text-tools.ts, text-style-options.ts and the textStyleHelpers snippets).

var _text_ALIGNMENTS = ["LEFT", "CENTER", "RIGHT", "LEFTJUSTIFIED", "CENTERJUSTIFIED", "RIGHTJUSTIFIED", "FULLYJUSTIFIED"];

function _text_trim(s) { return String(s).replace(/^\s+|\s+$/g, ""); }

function _text_isNum(v) { return typeof v === "number" && isFinite(v); }

// Display name or PostScript name -> PostScript name (TextItem.font needs the PostScript name).
function _text_resolveFont(name) {
    for (var i = 0; i < app.fonts.length; i++) {
        try {
            var f = app.fonts[i];
            if (f.postScriptName === name || f.name === name) return f.postScriptName;
        } catch (e) {}
    }
    return null;
}

function _text_requireTextLayer() {
    var layer = __mcp_requireDoc().activeLayer;
    if (!layer || layer.kind !== LayerKind.TEXT) throw new Error("Active layer is not a text layer");
    return layer;
}

function _text_checkAlignment(al) {
    for (var i = 0; i < _text_ALIGNMENTS.length; i++) if (_text_ALIGNMENTS[i] === al) return al;
    throw new Error("alignment must be one of " + _text_ALIGNMENTS.join(", "));
}

function _text_optNum(a, key, min, max, integer) {
    var raw = a[key];
    if (raw === undefined || raw === null) return undefined;
    if (!_text_isNum(raw)) throw new Error(key + " must be a finite number");
    var v = integer ? Math.round(raw) : raw;
    if (v < min || v > max) throw new Error(key + " must be between " + min + " and " + max);
    return v;
}

// Returns {red, green, blue} rounded, or null when no color was given.
function _text_optRgb(a) {
    if (a.red === undefined && a.green === undefined && a.blue === undefined) return null;
    var keys = ["red", "green", "blue"], out = {};
    for (var i = 0; i < 3; i++) {
        if (!_text_isNum(a[keys[i]])) throw new Error("red, green, and blue must all be 0-255 when setting color");
        out[keys[i]] = Math.round(a[keys[i]]);
        if (out[keys[i]] < 0 || out[keys[i]] > 255) throw new Error("red, green, and blue must be 0-255");
    }
    return out;
}

function _text_unitAs(value, unit) {
    try { return value.as(unit); } catch (e) {}
    try { return Number(value); } catch (e2) {}
    return null;
}

function _text_justName(j) {
    for (var i = 0; i < _text_ALIGNMENTS.length; i++) {
        try { if (j === Justification[_text_ALIGNMENTS[i]]) return _text_ALIGNMENTS[i]; } catch (e) {}
    }
    return String(j);
}

function _text_readStyle(t) {
    var out = { contents: "", font: null, size: null, tracking: null, auto_leading: false, leading: null,
        kind: "point", box_width: null, box_height: null, alignment: "LEFT", red: null, green: null, blue: null };
    try { out.contents = String(t.contents); } catch (e1) {}
    try { out.font = t.font; } catch (e2) {}
    try { out.size = _text_unitAs(t.size, "pt"); } catch (e3) {}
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
        try { out.box_width = _text_unitAs(t.width, "px"); } catch (e10) {}
        try { out.box_height = _text_unitAs(t.height, "px"); } catch (e11) {}
    }
    try { out.alignment = _text_justName(t.justification); } catch (e12) {}
    try {
        out.red = Math.round(t.color.rgb.red);
        out.green = Math.round(t.color.rgb.green);
        out.blue = Math.round(t.color.rgb.blue);
    } catch (e13) {}
    return out;
}

function _text_applyStyle(t, o) {
    if (o.font) {
        var ps = _text_resolveFont(o.font);
        if (!ps) throw new Error("font_not_found: " + o.font + " (see list_fonts, or install_font)");
        t.font = ps;
    }
    if (o.size !== undefined && o.size !== null) t.size = o.size;
    if (o.tracking !== undefined && o.tracking !== null) t.tracking = o.tracking;
    var kind = o.kind;
    if (!kind && (o.box_width || o.box_height)) kind = "paragraph";
    if (kind === "paragraph") {
        t.kind = TextType.PARAGRAPHTEXT;
        if (o.box_width) t.width = new UnitValue(o.box_width, "px");
        if (o.box_height) t.height = new UnitValue(o.box_height, "px");
    } else if (kind === "point") {
        t.kind = TextType.POINTTEXT;
    }
    if (o.auto_leading === true) {
        try { t.useAutoLeading = true; } catch (e1) {}
    } else if (o.leading !== undefined && o.leading !== null) {
        try { t.useAutoLeading = false; } catch (e2) {}
        try { t.leading = o.leading; } catch (e3) { t.leading = new UnitValue(o.leading, "pt"); }
    }
    if (o.alignment) t.justification = Justification[o.alignment];
    if (o.red !== undefined && o.red !== null) {
        var c = new SolidColor();
        c.rgb.red = o.red; c.rgb.green = o.green; c.rgb.blue = o.blue;
        t.color = c;
    }
}

function _text_readRanges() {
    var ranges = [];
    try {
        var ref = new ActionReference();
        ref.putProperty(s2t("property"), s2t("textKey"));
        ref.putEnumerated(s2t("layer"), s2t("ordinal"), s2t("targetEnum"));
        var desc = executeActionGet(ref);
        if (!desc.hasKey(s2t("textKey"))) return ranges;
        var tk = desc.getObjectValue(s2t("textKey"));
        if (!tk.hasKey(s2t("textStyleRange"))) return ranges;
        var list = tk.getList(s2t("textStyleRange"));
        for (var i = 0; i < list.count; i++) {
            var item = list.getObjectValue(i);
            var e = { from: item.getInteger(s2t("from")), to: item.getInteger(s2t("to")), font: null, size: null, red: null, green: null, blue: null };
            if (item.hasKey(s2t("textStyle"))) {
                var st = item.getObjectValue(s2t("textStyle"));
                try { if (st.hasKey(s2t("fontPostScriptName"))) e.font = st.getString(s2t("fontPostScriptName")); } catch (e1) {}
                try { if (st.hasKey(s2t("size"))) e.size = st.getUnitDoubleValue(s2t("size")); } catch (e2) {}
                try {
                    if (st.hasKey(s2t("color"))) {
                        var col = st.getObjectValue(s2t("color"));
                        e.red = Math.round(col.getDouble(s2t("red")));
                        e.green = Math.round(col.getDouble(s2t("green")));
                        e.blue = Math.round(col.getDouble(s2t("blue")));
                    }
                } catch (e3) {}
            }
            ranges.push(e);
        }
    } catch (eRead) {}
    return ranges;
}

/**
 * @tool list_fonts
 * @desc List installed fonts available to Photoshop.
 *
 * Use when: choosing a font for create_text_layer or set_text_font.
 * TextItem.font requires the PostScript name — use postScriptName from results, or pass display name to set/create tools (they resolve automatically).
 *
 * Returns: fonts array ({ name, postScriptName, family, style }), total count, truncated flag.
 * First call may be slow (app.fonts.length can exceed 1000). Side effects: none.
 * @param query string? Substring filter, case-insensitive (matches name, postScriptName, or family)
 * @param limit integer? Maximum fonts to return, 1-1000 (default 200)
 */
function list_fonts(a) {
    var limit = a.limit === undefined ? 200 : a.limit;
    if (!_text_isNum(limit) || limit < 1 || limit > 1000) throw new Error("limit must be between 1 and 1000");
    var q = a.query ? String(a.query).toLowerCase() : null;
    var fonts = [], total = app.fonts.length, truncated = false;
    for (var i = 0; i < total; i++) {
        try {
            var f = app.fonts[i];
            var e = { name: f.name, postScriptName: f.postScriptName, family: f.family, style: f.style };
            if (q && e.name.toLowerCase().indexOf(q) < 0 && e.postScriptName.toLowerCase().indexOf(q) < 0 &&
                e.family.toLowerCase().indexOf(q) < 0) continue;
            fonts.push(e);
            if (fonts.length >= limit) { truncated = i < total - 1; break; }
        } catch (err) {}
    }
    return { ok: true, summary: "Fonts listed" + (q ? ' (query: "' + a.query + '")' : ""), fonts: fonts, total: total, truncated: truncated };
}

/**
 * @tool install_font
 * @desc Install a font file for the current user and reload Photoshop's font list without quitting.
 *
 * Use when: list_fonts does not include a font the user wants, and they already have the font file.
 * Does not download fonts. file_path is an absolute path to a .ttf, .otf, .ttc, or .otc.
 * Windows copies it to %LOCALAPPDATA%\Microsoft\Windows\Fonts and registers it under HKCU (current user only, not all users). macOS copies it to ~/Library/Fonts.
 * Then calls app.refreshFonts() so the new PostScript names are listed immediately (if this Photoshop has it). Do not quit Photoshop.
 *
 * Fredoka Bold is the Bold named instance inside the variable font Fredoka[wdth,wght].ttf (SIL Open Font License, Google Fonts). Its PostScript name is Fredoka-Bold. There is no separate Fredoka Bold file in that release.
 *
 * Returns: installed_path, post_script_names (fonts that appeared after the refresh), already_installed, fonts_refreshed, needs_photoshop_restart. Side effects: writes the current-user font folder and reloads the open app's font list.
 * @param file_path string Absolute path to a .ttf, .otf, .ttc, or .otc file
 */
function install_font(a) {
    if (typeof a.file_path !== "string" || !_text_trim(a.file_path)) throw new Error("file_path is required.");
    var src = new File(_text_trim(a.file_path));
    if (!/\.(ttf|otf|ttc|otc)$/i.test(src.name)) throw new Error("font file must be a .ttf, .otf, .ttc, or .otc");
    if (!src.exists) throw new Error("font file not found: " + src.fsName);
    if (src.length > 30 * 1024 * 1024) throw new Error("font file is too large");

    var isWin = $.os.indexOf("Windows") >= 0;
    var dir = new Folder(isWin ? Folder.userData.parent.fsName + "\\Local\\Microsoft\\Windows\\Fonts" : "~/Library/Fonts");
    if (isWin) {
        var la = $.getenv("LOCALAPPDATA");
        if (la) dir = new Folder(la + "\\Microsoft\\Windows\\Fonts");
    }
    if (!dir.exists && !dir.create()) throw new Error("Cannot create font folder: " + dir.fsName);
    var dest = new File(dir.fsName + (isWin ? "\\" : "/") + src.name);
    var already = dest.exists && dest.length === src.length;
    if (!already && !src.copy(dest.fsName)) throw new Error("Copy failed: " + src.error);

    if (isWin) {
        // Windows loads per-user fonts only when listed under HKCU\...\Fonts. shortcut: value name uses the
        // file name, not the font's family name (reading the name table needs a font parser); Windows accepts it.
        var title = decodeURI(src.name).replace(/\.[^.]+$/, "");
        var outline = /\.otf$/i.test(src.name) ? "OpenType" : "TrueType";
        app.system('reg add "HKCU\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts" /v "' +
            title + " (" + outline + ')" /t REG_SZ /d "' + dest.fsName + '" /f');
    }

    var before = {};
    for (var i = 0; i < app.fonts.length; i++) { try { before[app.fonts[i].postScriptName] = true; } catch (e1) {} }
    var refreshed = false;
    try { app.refreshFonts(); refreshed = true; } catch (eRefresh) {}
    var added = [];
    for (var j = 0; j < app.fonts.length; j++) {
        try { var ps = app.fonts[j].postScriptName; if (!before[ps]) added.push(ps); } catch (e2) {}
    }
    var visible = refreshed && (added.length > 0 || already);
    var names = added.length ? added.join(", ") : "the name returned by list_fonts";
    var summary;
    if (!refreshed) summary = "Installed the font, but this Photoshop has no app.refreshFonts(). Quit Photoshop and open it again, then use postScriptName from list_fonts.";
    else if (visible) summary = (already ? "Font is already installed. Photoshop reloaded its font list." : "Installed the font and reloaded Photoshop's font list.") + " Use postScriptName: " + names + ".";
    else summary = "Installed the font, but no new font appeared after app.refreshFonts(). Quit Photoshop and open it again, then use postScriptName from list_fonts.";
    return { ok: true, summary: summary, installed_path: dest.fsName, post_script_names: added, already_installed: already,
        fonts_refreshed: refreshed, needs_photoshop_restart: !visible, next_suggested_tool: "list_fonts" };
}

/**
 * @tool set_text_font
 * @desc Set font family and size for active text layer.
 *
 * Accepts display name (e.g. "Arial") or PostScript name (e.g. "ArialMT") — resolved via app.fonts.
 * Use list_fonts to discover available fonts. If the font is not listed, install its file with install_font. That reloads the open app's font list; do not quit Photoshop.
 * @param fontName string Font display or PostScript name (see list_fonts)
 * @param fontSize number? Font size in points (>= 1)
 * @history Set Text Font
 */
function set_text_font(a) {
    if (typeof a.fontName !== "string" || !_text_trim(a.fontName)) throw new Error("fontName is required");
    if (a.fontSize !== undefined && (!_text_isNum(a.fontSize) || a.fontSize < 1)) throw new Error("fontSize must be >= 1");
    var layer = _text_requireTextLayer();
    var ps = _text_resolveFont(_text_trim(a.fontName));
    if (!ps) throw new Error("font_not_found: " + a.fontName + " (see list_fonts, or install_font)");
    layer.textItem.font = ps;
    if (a.fontSize) layer.textItem.size = a.fontSize;
    return { ok: true, summary: "Text font set to " + a.fontName + (a.fontSize ? ", size " + a.fontSize + "pt" : ""),
        font: layer.textItem.font, size: _text_unitAs(layer.textItem.size, "pt") };
}

/**
 * @tool set_text_color
 * @desc Set one RGB color on the whole active text layer.
 *
 * Use when: the entire text layer should share one color.
 * Do NOT use when: creating the layer — pass red, green, and blue on create_text_layer.
 * Do NOT use when: only a character range should change color — use set_text_ranges.
 * Do NOT use when: font, size, tracking, or alignment should change too — use set_text_style.
 *
 * Returns: the RGB color applied.
 * Preconditions: active document and an active text layer. Side effects: updates the text color. The same RGB is idempotent. Reversible with undo.
 * @param red number Red component (0-255)
 * @param green number Green component (0-255)
 * @param blue number Blue component (0-255)
 */
function set_text_color(a) {
    var rgb = _text_optRgb(a);
    if (!rgb) throw new Error("red, green, and blue are required");
    var layer = _text_requireTextLayer();
    var c = new SolidColor();
    c.rgb.red = rgb.red; c.rgb.green = rgb.green; c.rgb.blue = rgb.blue;
    layer.textItem.color = c;
    var s = "RGB(" + rgb.red + ", " + rgb.green + ", " + rgb.blue + ")";
    return { ok: true, summary: "Text color set to " + s, color: s };
}

/**
 * @tool set_text_alignment
 * @desc Set justification on the whole active text layer (LEFT through FULLYJUSTIFIED).
 *
 * Use when: the entire text layer should share one alignment.
 * Do NOT use when: creating the layer — pass `alignment` on create_text_layer.
 * Do NOT use when: only a character range should change, or font, color, and tracking should change too — use set_text_ranges or set_text_style.
 *
 * Returns: confirmation of the alignment.
 * Preconditions: active document and an active text layer. Side effects: updates TextItem.justification. The same alignment is idempotent. Reversible with undo.
 * @param alignment string One of LEFT, CENTER, RIGHT, LEFTJUSTIFIED, CENTERJUSTIFIED, RIGHTJUSTIFIED, FULLYJUSTIFIED
 */
function set_text_alignment(a) {
    var al = _text_checkAlignment(a.alignment);
    _text_requireTextLayer().textItem.justification = Justification[al];
    return { ok: true, summary: "Text alignment set to " + al, alignment: al };
}

/**
 * @tool update_text_content
 * @desc Replace the string contents of the active text layer. Font, color, and alignment stay as they are.
 *
 * Use when: the wording of an existing text layer should change.
 * Do NOT use when: no text layer exists yet — use create_text_layer.
 * Do NOT use when: only style should change — use set_text_style, set_text_font, set_text_color, or set_text_alignment.
 *
 * Returns: confirmation with the new text.
 * Preconditions: active document and an active text layer. Side effects: replaces the characters. The same string is idempotent. Reversible with undo.
 * @param text string New text content
 */
function update_text_content(a) {
    if (typeof a.text !== "string") throw new Error("text is required");
    var layer = _text_requireTextLayer();
    layer.textItem.contents = a.text;
    return { ok: true, summary: 'Text content updated to: "' + a.text + '"', text: layer.textItem.contents };
}

/**
 * @tool set_text_style
 * @desc Set layer-wide typography on the active text layer: tracking, leading, point vs paragraph box, alignment, font, size, color.
 *
 * Users often say: letter spacing, tracking, line height, leading, text box width, paragraph text, 字间距, 行高, 文本框.
 *
 * Use when: tightening/loosening type, setting line height, converting to a wrapped paragraph box, or batching several text attributes in one undo-friendly call.
 * Do NOT use when: creating a new layer — pass the same fields on create_text_layer.
 * Do NOT use when: mixed fonts/colors inside one layer — use set_text_ranges.
 * Do NOT use run_jsx for tracking/leading/box.
 *
 * Returns: JSON { ok, summary, style }.
 * Preconditions: active text layer. Side effects: mutates TextItem attributes. Give at least one field.
 * @param tracking number? Character spacing in 1/1000 em (-1000 to 10000)
 * @param leading number? Line height in points (>= 0.1). Sets auto_leading false.
 * @param auto_leading boolean? Use Photoshop auto leading
 * @param kind string? point or paragraph (wrapped) text
 * @param box_width number? Paragraph box width in pixels (>= 1, implies kind=paragraph)
 * @param box_height number? Paragraph box height in pixels (>= 1, implies kind=paragraph)
 * @param alignment string? One of LEFT, CENTER, RIGHT, LEFTJUSTIFIED, CENTERJUSTIFIED, RIGHTJUSTIFIED, FULLYJUSTIFIED
 * @param fontName string? Font display or PostScript name
 * @param fontSize number? Size in points (>= 1)
 * @param red number? Red 0-255 (give red, green and blue together)
 * @param green number? Green 0-255
 * @param blue number? Blue 0-255
 * @history Set Text Style
 */
function set_text_style(a) {
    var o = {};
    o.tracking = _text_optNum(a, "tracking", -1000, 10000, true);
    o.leading = _text_optNum(a, "leading", 0.1, 10000, false);
    if (a.auto_leading !== undefined) {
        if (typeof a.auto_leading !== "boolean") throw new Error("auto_leading must be a boolean");
        o.auto_leading = a.auto_leading;
    }
    if (a.kind !== undefined) {
        if (a.kind !== "point" && a.kind !== "paragraph") throw new Error('kind must be "point" or "paragraph"');
        o.kind = a.kind;
    }
    o.box_width = _text_optNum(a, "box_width", 1, 100000, true);
    o.box_height = _text_optNum(a, "box_height", 1, 100000, true);
    if ((o.box_width !== undefined || o.box_height !== undefined) && !o.kind) o.kind = "paragraph";
    if (a.alignment !== undefined) o.alignment = _text_checkAlignment(a.alignment);
    if (a.fontName !== undefined) {
        if (typeof a.fontName !== "string" || !_text_trim(a.fontName)) throw new Error("fontName must be a non-empty string (see list_fonts)");
        o.font = _text_trim(a.fontName);
    }
    o.size = _text_optNum(a, "fontSize", 1, 10000, false);
    var rgb = _text_optRgb(a);
    if (rgb) { o.red = rgb.red; o.green = rgb.green; o.blue = rgb.blue; }
    if (o.tracking === undefined && o.leading === undefined && o.auto_leading === undefined && !o.kind &&
        o.alignment === undefined && o.font === undefined && o.size === undefined && !rgb) {
        throw new Error("Provide at least one of tracking, leading, auto_leading, kind, box_width, box_height, alignment, fontName, fontSize, or RGB color");
    }
    var layer = _text_requireTextLayer();
    _text_applyStyle(layer.textItem, o);
    var style = _text_readStyle(layer.textItem);
    return { ok: true, summary: "Text style updated " + style.kind + (style.tracking !== null ? " tracking=" + style.tracking : ""), style: style };
}

/**
 * @tool set_text_ranges
 * @desc Apply mixed fonts, sizes, and colors inside a single text layer (Action Manager textStyleRange).
 *
 * Users often say: mixed type, two fonts in one line, multicolor text, 混排, 同一文字层.
 *
 * Use when: one layer must contain more than one font or color. from is inclusive, to is exclusive (JavaScript slice / ExtendScript string indexes).
 * Do NOT use when: the whole layer shares one style — use set_text_style.
 * Do NOT split into extra layers for mixed type unless this tool errors.
 *
 * Returns: JSON { ok, summary, style, ranges }.
 * Preconditions: active text layer. Unspecified gaps keep the layer default style. Side effects: rewrites character styles; restores tracking/leading/box afterward.
 * @param ranges array 1-64 non-overlapping spans: [{from (>=0, inclusive), to (exclusive), fontName?, fontSize? (>=1), red?, green?, blue? (0-255)}]; each needs fontName, fontSize and/or RGB
 * @history Set Text Ranges
 */
function set_text_ranges(a) {
    var raw = a.ranges, i;
    if (!(raw instanceof Array) || raw.length === 0) throw new Error("ranges must be a non-empty array");
    if (raw.length > 64) throw new Error("ranges supports at most 64 spans");
    var ranges = [];
    for (i = 0; i < raw.length; i++) {
        var rec = raw[i];
        if (!rec || typeof rec !== "object" || rec instanceof Array) throw new Error("ranges[" + i + "] must be an object");
        if (!_text_isNum(rec.from) || !_text_isNum(rec.to)) throw new Error("ranges[" + i + "] needs numeric from/to (from inclusive, to exclusive)");
        var r = { from: rec.from < 0 ? Math.ceil(rec.from) : Math.floor(rec.from), to: rec.to < 0 ? Math.ceil(rec.to) : Math.floor(rec.to) };
        if (r.from < 0 || r.to <= r.from) throw new Error("ranges[" + i + "] from must be >= 0 and to must be > from");
        if (rec.fontName !== undefined && rec.fontName !== null) {
            if (typeof rec.fontName !== "string" || !_text_trim(rec.fontName)) throw new Error("ranges[" + i + "].fontName must be a non-empty string (see list_fonts)");
            r.font = _text_trim(rec.fontName);
        }
        if (rec.fontSize !== undefined && rec.fontSize !== null) {
            if (!_text_isNum(rec.fontSize) || rec.fontSize < 1) throw new Error("ranges[" + i + "].fontSize must be >= 1");
            r.size = rec.fontSize;
        }
        var rgb = _text_optRgb(rec);
        if (rgb) { r.red = rgb.red; r.green = rgb.green; r.blue = rgb.blue; }
        if (!r.font && r.size === undefined && !rgb) throw new Error("ranges[" + i + "] needs fontName, fontSize, and/or RGB color");
        ranges.push(r);
    }
    ranges.sort(function (x, y) { return x.from - y.from; });
    for (i = 1; i < ranges.length; i++) if (ranges[i].from < ranges[i - 1].to) throw new Error("ranges must not overlap");

    var layer = _text_requireTextLayer();
    var t = layer.textItem;
    var snap = _text_readStyle(t);
    var contents = String(t.contents), len = contents.length;
    var def = { font: snap.font, size: snap.size !== null && !isNaN(snap.size) ? snap.size : 12,
        red: snap.red === null ? 0 : snap.red, green: snap.green === null ? 0 : snap.green, blue: snap.blue === null ? 0 : snap.blue };
    var cover = [], cursor = 0;
    for (i = 0; i < ranges.length; i++) {
        var s = ranges[i], from = s.from, to = s.to;
        if (from > len) continue;
        if (to > len) to = len;
        if (to <= from) continue;
        if (from > cursor) cover.push({ from: cursor, to: from, font: def.font, size: def.size, red: def.red, green: def.green, blue: def.blue });
        var font = def.font;
        if (s.font) {
            font = _text_resolveFont(s.font);
            if (!font) throw new Error("font_not_found: " + s.font + " (see list_fonts, or install_font)");
        }
        cover.push({ from: from, to: to, font: font, size: s.size !== undefined ? s.size : def.size,
            red: s.red !== undefined ? s.red : def.red, green: s.green !== undefined ? s.green : def.green,
            blue: s.blue !== undefined ? s.blue : def.blue });
        cursor = to;
    }
    if (cursor < len) cover.push({ from: cursor, to: len, font: def.font, size: def.size, red: def.red, green: def.green, blue: def.blue });

    var textDesc = new ActionDescriptor();
    textDesc.putString(c2t("Txt "), contents);
    var list = new ActionList();
    for (i = 0; i < cover.length; i++) {
        var sp = cover[i];
        var rd = new ActionDescriptor();
        rd.putInteger(c2t("From"), sp.from);
        rd.putInteger(c2t("T   "), sp.to);
        var st = new ActionDescriptor();
        if (sp.font) st.putString(s2t("fontPostScriptName"), sp.font);
        st.putUnitDouble(c2t("Sz  "), c2t("#Pnt"), sp.size);
        var col = new ActionDescriptor();
        col.putDouble(c2t("Rd  "), sp.red);
        col.putDouble(c2t("Grn "), sp.green);
        col.putDouble(c2t("Bl  "), sp.blue);
        st.putObject(c2t("Clr "), c2t("RGBC"), col);
        rd.putObject(c2t("TxtS"), c2t("TxtS"), st);
        list.putObject(c2t("Txtt"), rd);
    }
    textDesc.putList(c2t("Txtt"), list);
    var desc = new ActionDescriptor();
    var ref = new ActionReference();
    ref.putEnumerated(c2t("TxLr"), c2t("Ordn"), c2t("Trgt"));
    desc.putReference(c2t("null"), ref);
    desc.putObject(c2t("T   "), c2t("TxLr"), textDesc);
    executeAction(c2t("setd"), desc, DialogModes.NO);

    // setd resets layer-wide attributes; put tracking/leading/box/alignment back.
    t = app.activeDocument.activeLayer.textItem;
    _text_applyStyle(t, { tracking: snap.tracking, leading: snap.leading, auto_leading: snap.auto_leading, kind: snap.kind,
        box_width: snap.box_width, box_height: snap.box_height, alignment: snap.alignment });
    return { ok: true, summary: "Applied " + ranges.length + " text range(s)", style: _text_readStyle(t), ranges: _text_readRanges() };
}
