/**
 * @tool ping
 * @desc Verify that the Photoshop scripting engine can run a script.
 *
 * Use when: once at session start, and after a timeout until this call succeeds.
 * Do NOT use when: on every tool call — after a successful ping, use get_state.
 *
 * Returns: "Successfully connected to Photoshop" plus the version, only after a short script runs inside Photoshop.
 * Preconditions: none. Side effects: none.
 */
function ping(a) {
    return { ok: true, summary: "Successfully connected to Photoshop", version: app.version };
}

/**
 * @tool get_version
 * @desc Photoshop version and the number of open documents.
 *
 * Use when: user asks about compatibility or before version-gated features.
 * Do NOT use when: you need feature flags — prefer get_capabilities.
 */
function get_version(a) {
    return { ok: true, version: app.version, context: getContextInfo() };
}
