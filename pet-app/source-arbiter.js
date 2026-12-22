(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.HajimiSourceArbiter = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const WORKING_MOODS = ['thinking', 'typing', 'tool', 'approval', 'overload'];
  const DEFAULT_WORKING_TTL_MS = 180000; // 3 minutes
  const APPROVAL_TTL_MS = 300000; // 5 minutes
  const DEFAULT_DONE_TTL_MS = 5500;

  function getEffectiveMood(state, now = Date.now()) {
    if (!state || typeof state !== 'object') return 'idle';
    const mood = typeof state.mood === 'string' && state.mood.trim() ? state.mood.trim() : 'idle';
    const updatedAt = typeof state.updatedAt === 'number' && state.updatedAt > 0 ? state.updatedAt : 0;
    const autoRevertMs = typeof state.autoRevertMs === 'number' && state.autoRevertMs > 0 ? state.autoRevertMs : 0;
    if (autoRevertMs > 0 && updatedAt > 0 && (now - updatedAt) >= autoRevertMs) {
      return typeof state.revertMood === 'string' && state.revertMood.trim()
        ? state.revertMood.trim()
        : 'idle';
    }
    return mood;
  }

  function isSourceWorking(state, now = Date.now()) {
    if (!state || typeof state !== 'object') return false;
    const effMood = getEffectiveMood(state, now);
    if (!WORKING_MOODS.includes(effMood)) return false;
    const updatedAt = typeof state.updatedAt === 'number' && state.updatedAt > 0 ? state.updatedAt : 0;
    if (!updatedAt) return false;
    const ttl = effMood === 'approval' ? APPROVAL_TTL_MS : DEFAULT_WORKING_TTL_MS;
    return (now - updatedAt) < ttl;
  }

  function isSourceCelebrating(state, now = Date.now()) {
    if (!state || typeof state !== 'object') return false;
    const effMood = getEffectiveMood(state, now);
    if (effMood !== 'done') return false;
    const updatedAt = typeof state.updatedAt === 'number' && state.updatedAt > 0 ? state.updatedAt : 0;
    if (!updatedAt) return false;
    const ttl = typeof state.autoRevertMs === 'number' && state.autoRevertMs > 0
      ? state.autoRevertMs
      : DEFAULT_DONE_TTL_MS;
    return (now - updatedAt) < ttl;
  }

  function resolveSourceArbitration({
    sources = {},
    sourceMode = 'auto',
    incomingSource = null,
    currentSource = null,
    now = Date.now(),
  } = {}) {
    const ag = sources?.antigravity || null;
    const cx = sources?.codex || null;
    const agWorking = isSourceWorking(ag, now);
    const cxWorking = isSourceWorking(cx, now);
    const agCelebrating = isSourceCelebrating(ag, now);
    const cxCelebrating = isSourceCelebrating(cx, now);

    if (sourceMode === 'antigravity') {
      return {
        winner: 'antigravity',
        conflict: false,
        reason: 'locked-antigravity',
        suppressedSource: incomingSource === 'codex' ? 'codex' : null,
        agWorking,
        cxWorking,
        agCelebrating,
        cxCelebrating,
      };
    }

    if (sourceMode === 'codex') {
      return {
        winner: 'codex',
        conflict: false,
        reason: 'locked-codex',
        suppressedSource: incomingSource === 'antigravity' ? 'antigravity' : null,
        agWorking,
        cxWorking,
        agCelebrating,
        cxCelebrating,
      };
    }

    // auto mode: Antigravity always wins when both are working or AG is finishing a celebration
    if (agWorking && cxWorking) {
      return {
        winner: 'antigravity',
        conflict: true,
        reason: 'both-working-ag-priority',
        suppressedSource: 'codex',
        agWorking,
        cxWorking,
        agCelebrating,
        cxCelebrating,
      };
    }

    if (agWorking && !cxWorking) {
      return {
        winner: 'antigravity',
        conflict: cxCelebrating,
        reason: 'ag-working-only',
        suppressedSource: incomingSource === 'codex' ? 'codex' : null,
        agWorking,
        cxWorking,
        agCelebrating,
        cxCelebrating,
      };
    }

    if (agCelebrating && cxWorking) {
      return {
        winner: 'antigravity',
        conflict: true,
        reason: 'ag-celebrating-priority',
        suppressedSource: 'codex',
        agWorking,
        cxWorking,
        agCelebrating,
        cxCelebrating,
      };
    }

    if (!agWorking && !agCelebrating && cxWorking) {
      return {
        winner: 'codex',
        conflict: false,
        reason: 'codex-working-only',
        suppressedSource: null,
        agWorking,
        cxWorking,
        agCelebrating,
        cxCelebrating,
      };
    }

    // Neither source is actively working
    if (agCelebrating) {
      return {
        winner: 'antigravity',
        conflict: false,
        reason: 'ag-celebrating-only',
        suppressedSource: null,
        agWorking,
        cxWorking,
        agCelebrating,
        cxCelebrating,
      };
    }

    if (cxCelebrating) {
      return {
        winner: 'codex',
        conflict: false,
        reason: 'cx-celebrating-only',
        suppressedSource: null,
        agWorking,
        cxWorking,
        agCelebrating,
        cxCelebrating,
      };
    }

    if (cx && cx.event === 'SessionEnd') {
      return {
        winner: 'antigravity',
        conflict: false,
        reason: 'codex-session-ended-return-ag',
        suppressedSource: incomingSource === 'codex' ? 'codex' : null,
        agWorking,
        cxWorking,
        agCelebrating,
        cxCelebrating,
      };
    }

    if (ag || cx) {
      return {
        winner: 'antigravity',
        conflict: false,
        reason: 'idle-return-hajimi',
        suppressedSource: incomingSource === 'codex' ? 'codex' : null,
        agWorking,
        cxWorking,
        agCelebrating,
        cxCelebrating,
      };
    }

    return {
      winner: null,
      conflict: false,
      reason: 'none',
      suppressedSource: null,
      agWorking,
      cxWorking,
      agCelebrating,
      cxCelebrating,
    };
  }

  function pickPreferredState(sources = {}, sourceMode = 'auto', now = Date.now()) {
    const decision = resolveSourceArbitration({ sources, sourceMode, incomingSource: null, now });
    if (!decision.winner) return null;
    return sources?.[decision.winner] || null;
  }

  return {
    WORKING_MOODS,
    DEFAULT_WORKING_TTL_MS,
    APPROVAL_TTL_MS,
    DEFAULT_DONE_TTL_MS,
    getEffectiveMood,
    isSourceWorking,
    isSourceCelebrating,
    resolveSourceArbitration,
    pickPreferredState,
  };
});
