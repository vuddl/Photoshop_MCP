function _history_currentIndex(doc) {
    var states = doc.historyStates, cur = doc.activeHistoryState;
    for (var i = 0; i < states.length; i++) {
        if (states[i] == cur) return i;
    }
    throw new Error("Could not find current history state");
}

function _history_steps(v) {
    var s = v === undefined ? 1 : v;
    if (typeof s !== "number" || !(s >= 1)) throw new Error("steps must be a number >= 1");
    return Math.floor(s);
}

/**
 * @tool undo
 * @desc Step the active document back through history (Ctrl/Cmd+Z). Each call moves the active history state earlier by `steps` (default 1).
 *
 * Users often say: undo, ctrl z, cmd z, revert the last change.
 * Use when: reverting the last edit or a short run of edits.
 * Do NOT use when: you need to reapply an undone edit — use redo.
 * Do NOT use when: you only need to inspect the stack — use get_history.
 *
 * Returns: the number of steps undone and the now-current history state.
 * Preconditions: active document with history. Side effects: restores an earlier state and drops the current one onto the redo stack. Not idempotent — a second call undoes further. Reversible with redo while those states remain.
 * @param steps number? Number of steps to undo, >= 1 (default 1)
 */
function undo(a) {
    var doc = __mcp_requireDoc();
    var steps = _history_steps(a.steps);
    var cur = _history_currentIndex(doc);
    var target = Math.max(0, cur - steps);
    doc.activeHistoryState = doc.historyStates[target];
    var n = cur - target;
    return { ok: true, summary: "Undo successful (" + n + " step" + (n === 1 ? "" : "s") + ")",
        undone: true, steps: n, currentHistoryState: doc.activeHistoryState.name,
        remainingStates: target, context: getContextInfo() };
}

/**
 * @tool redo
 * @desc Redo the previously undone operation(s), equivalent to Ctrl/Cmd+Shift+Z.
 *
 * Users often say: redo, reapply what was undone.
 * Use when: reapplying the change that was just undone.
 * Do NOT use when: stepping back through history — use undo.
 *
 * Returns: the number of steps redone and the now-current history state.
 * Preconditions: active document with something on the redo stack. Side effects: moves the history state forward.
 * @param steps number? Number of steps to redo, >= 1 (default 1)
 */
function redo(a) {
    var doc = __mcp_requireDoc();
    var steps = _history_steps(a.steps);
    var cur = _history_currentIndex(doc);
    var target = Math.min(doc.historyStates.length - 1, cur + steps);
    doc.activeHistoryState = doc.historyStates[target];
    var n = target - cur;
    return { ok: true, summary: "Redo successful (" + n + " step" + (n === 1 ? "" : "s") + ")",
        redone: true, steps: n, currentHistoryState: doc.activeHistoryState.name,
        availableRedoSteps: doc.historyStates.length - 1 - target, context: getContextInfo() };
}

/**
 * @tool get_history
 * @desc Read the history stack of the active document, including which state is current. Does not change pixels.
 *
 * Use when: deciding how many steps undo or redo should take.
 * Do NOT use when: you want to change the document — use undo or redo.
 *
 * Returns: { totalStates, currentIndex, currentState, canUndo, canRedo, states[] (name, snapshot) }.
 * Preconditions: active document. Side effects: none.
 */
function get_history(a) {
    var doc = __mcp_requireDoc();
    var states = [], cur = -1, active = doc.activeHistoryState;
    for (var i = 0; i < doc.historyStates.length; i++) {
        var s = doc.historyStates[i];
        states.push({ name: s.name, snapshot: s.snapshot || false });
        if (s == active) cur = i;
    }
    return {
        ok: true,
        totalStates: states.length,
        currentIndex: cur,
        currentState: cur >= 0 ? states[cur].name : "Unknown",
        canUndo: cur > 0,
        canRedo: cur >= 0 && cur < states.length - 1,
        states: states,
        context: getContextInfo()
    };
}
