/**
 * @tool play_action
 * @desc Play a named action from a named action set in the Actions panel. The action runs whatever steps were recorded; this tool does not limit them.
 *
 * Use when: the user names an existing action and action set to replay.
 * Do NOT use when: no recorded action exists — use a recipe_* tool or an atomic tool.
 * Do NOT use when: you need to run arbitrary JSX — use execute_script.
 *
 * Returns: the action and set names that were played.
 * Preconditions: actionName and actionSetName must match the Actions panel; an open document if the action expects one. Side effects: whatever the action recorded (it may delete layers, change pixels, or save). undo reverts only the history steps the action left behind.
 * @param actionName string Name of the action to play
 * @param actionSetName string Name of the action set containing the action
 */
function play_action(a) {
    if (!a.actionName || !a.actionSetName) throw new Error("actionName and actionSetName are required");
    // doAction on a missing action only says 'The command "Play" is not currently available'.
    var found = false, setFound = false;
    for (var i = 1; !found; i++) {
        var sd;
        try {
            var sr = new ActionReference();
            sr.putIndex(s2t("actionSet"), i);
            sd = executeActionGet(sr);
        } catch (eEnd) { break; }
        if (sd.getString(s2t("name")) !== a.actionSetName) continue;
        setFound = true;
        var n = sd.hasKey(s2t("numberOfChildren")) ? sd.getInteger(s2t("numberOfChildren")) : 0;
        for (var j = 1; j <= n; j++) {
            var ar = new ActionReference();
            ar.putIndex(s2t("action"), j);
            ar.putIndex(s2t("actionSet"), i);
            if (executeActionGet(ar).getString(s2t("name")) === a.actionName) { found = true; break; }
        }
    }
    if (!found) {
        throw new Error(setFound ? 'Action "' + a.actionName + '" not found in set "' + a.actionSetName + '"'
            : 'Action set "' + a.actionSetName + '" not found in the Actions panel');
    }
    app.doAction(a.actionName, a.actionSetName);
    return { ok: true, summary: 'Action played: "' + a.actionName + '" from set "' + a.actionSetName + '"',
        action: a.actionName, set: a.actionSetName };
}

/**
 * @tool execute_script
 * @desc Execute custom ExtendScript (JSX, ES3) code inside Photoshop (advanced escape hatch).
 *
 * Use when: no existing tool covers the operation and you can write safe JSX.
 * Do NOT use when: a recipe or atomic tool exists — prefer recipe_* or the atomic tools.
 * Do NOT use when: painting a two-color gradient — use fill_gradient. Document.gradients does not exist and throws "undefined is not an object".
 *
 * Returns: the script's result serialized as JSON (strings come back as-is).
 * If the code contains `return`, it runs as the body of a function: use an explicit `return` to pass data back, e.g. `return { ok: true };`. Without `return`, the value of the last expression is returned.
 * Preconditions: valid ExtendScript; active document if script expects one. Side effects: depends on code.
 * @param code string ExtendScript code to execute
 */
function execute_script(a) {
    if (typeof a.code !== "string" || !a.code) throw new Error("code is required");
    var r = /\breturn\b/.test(a.code) ? eval("(function () {\n" + a.code + "\n})()") : eval(a.code);
    return r === undefined ? null : r;
}
