(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.HajimiQuotaState = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const LOW_QUOTA_THRESHOLD = 10;
  const QUOTA_LIVE_MS = 15_000;
  const QUOTA_EXPIRE_MS = 45_000;
  const RESET_WINDOW_TOLERANCE_MS = 5 * 60 * 1000;

  function emptyQuotaInfo(reason = 'offline', fetchedAt = Date.now()) {
    return {
      available: false,
      status: 'unavailable',
      reason: String(reason || 'offline'),
      groupId: null,
      groupLabel: null,
      shortGroupLabel: null,
      modelName: null,
      fiveHourPct: null,
      fiveHourResetsAt: null,
      weeklyPct: null,
      weeklyResetsAt: null,
      effectivePct: null,
      lowFiveHour: false,
      lowWeekly: false,
      isLow: false,
      observedAt: null,
      fetchedAt,
      allGroups: [],
    };
  }

  function finitePercent(val) {
    if (typeof val !== 'number' || !Number.isFinite(val)) return null;
    if (val < 0 || val > 100) return null;
    return val;
  }

  function normalizeWindow(raw) {
    const k = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    if (k === '5h' || k === 'five_hour' || k === '5_hour' || k === 'five-hour' || k === '5-hour' || k === 'session') {
      return '5h';
    }
    if (k === 'weekly' || k === 'week' || k === '7d' || k === '1w') {
      return 'weekly';
    }
    return null;
  }

  function shortenGroupLabel(id, label) {
    const text = String(label || id || '').trim();
    if (!text) return 'AG';
    if (/gemini/i.test(text)) return 'Gemini';
    if (/claude|gpt|3p/i.test(text)) return 'Claude/GPT';
    return text.length > 14 ? `${text.slice(0, 12)}…` : text;
  }

  function pickValidBucket(group, targetWindow, now) {
    if (!group || !Array.isArray(group.buckets)) return null;
    for (const b of group.buckets) {
      if (!b || typeof b !== 'object') continue;
      if (normalizeWindow(b.window) !== targetWindow) continue;
      if (b.enabled === false) continue;
      const pct = finitePercent(b.percent);
      if (pct === null) continue;
      const resetsAt = typeof b.resetsAt === 'string' && b.resetsAt.trim() ? b.resetsAt.trim() : null;
      if (resetsAt) {
        const resetMs = Date.parse(resetsAt);
        if (Number.isFinite(resetMs) && resetMs <= now) continue;
      }
      return { percent: pct, resetsAt };
    }
    return null;
  }

  function pickActiveGroup(groups, activeGroupId, modelName) {
    if (!Array.isArray(groups) || groups.length === 0) return null;
    if (typeof activeGroupId === 'string' && activeGroupId.trim()) {
      const exact = groups.find((g) => g && g.id === activeGroupId.trim());
      if (exact) return exact;
    }
    if (typeof modelName === 'string' && modelName.trim()) {
      const m = modelName.trim();
      if (/claude|gpt|openai|opus|sonnet|anthropic/i.test(m)) {
        const thirdParty = groups.find((g) => g && (/claude|gpt|3p/i.test(String(g.id || '')) || /claude|gpt/i.test(String(g.label || ''))));
        if (thirdParty) return thirdParty;
      }
      if (/gemini|neon|carbon|helium|hydrogen|orchestrator/i.test(m)) {
        const gemini = groups.find((g) => g && (/gemini/i.test(String(g.id || '')) || /gemini/i.test(String(g.label || ''))));
        if (gemini) return gemini;
      }
    }
    const defaultGemini = groups.find((g) => g && g.id === 'gemini-models');
    if (defaultGemini) return defaultGemini;
    return groups[0] || null;
  }

  function extractQuotaFromSnapshot(snapshot, now = Date.now()) {
    if (!snapshot || typeof snapshot !== 'object') {
      return emptyQuotaInfo('no-snapshot', now);
    }
    const q = snapshot.quota;
    if (!q || typeof q !== 'object' || !Array.isArray(q.groups) || q.groups.length === 0) {
      return emptyQuotaInfo(snapshot.status || 'no-quota', now);
    }

    const observedAt = typeof q.observedAt === 'number' && Number.isFinite(q.observedAt) ? q.observedAt : null;
    const age = observedAt === null ? Infinity : (now - observedAt);
    const computedStatus = (q.status === 'unavailable' || age < -5000 || age > QUOTA_EXPIRE_MS)
      ? 'unavailable'
      : (q.error || q.status === 'cached' || age > QUOTA_LIVE_MS ? 'cached' : 'live');

    if (computedStatus === 'unavailable') {
      return emptyQuotaInfo(q.error || 'expired', now);
    }

    const modelName = (typeof snapshot.composerModelName === 'string' && snapshot.composerModelName.trim())
      || (typeof snapshot.conversation?.modelName === 'string' && snapshot.conversation.modelName.trim())
      || null;

    const activeGroup = pickActiveGroup(q.groups, snapshot.activeQuotaGroupId, modelName);
    if (!activeGroup) {
      return emptyQuotaInfo('no-group', now);
    }

    const b5h = pickValidBucket(activeGroup, '5h', now);
    const bWeekly = pickValidBucket(activeGroup, 'weekly', now);
    const fiveHourPct = b5h ? b5h.percent : null;
    const weeklyPct = bWeekly ? bWeekly.percent : null;

    const allGroups = q.groups.map((g) => {
      const g5 = pickValidBucket(g, '5h', now);
      const gw = pickValidBucket(g, 'weekly', now);
      return {
        id: String(g.id || ''),
        label: String(g.label || g.id || ''),
        shortLabel: shortenGroupLabel(g.id, g.label),
        fiveHourPct: g5 ? g5.percent : null,
        fiveHourResetsAt: g5 ? g5.resetsAt : null,
        weeklyPct: gw ? gw.percent : null,
        weeklyResetsAt: gw ? gw.resetsAt : null,
      };
    });

    if (fiveHourPct === null && weeklyPct === null) {
      return {
        ...emptyQuotaInfo('no-buckets', now),
        groupId: String(activeGroup.id || ''),
        groupLabel: String(activeGroup.label || ''),
        shortGroupLabel: shortenGroupLabel(activeGroup.id, activeGroup.label),
        modelName,
        observedAt,
        allGroups,
      };
    }

    const validNums = [fiveHourPct, weeklyPct].filter((v) => v !== null);
    const effectivePct = validNums.length > 0 ? Math.min(...validNums) : null;
    const lowFiveHour = fiveHourPct !== null && fiveHourPct < LOW_QUOTA_THRESHOLD;
    const lowWeekly = weeklyPct !== null && weeklyPct < LOW_QUOTA_THRESHOLD;

    return {
      available: true,
      status: computedStatus,
      reason: null,
      groupId: String(activeGroup.id || ''),
      groupLabel: String(activeGroup.label || activeGroup.id || 'Antigravity'),
      shortGroupLabel: shortenGroupLabel(activeGroup.id, activeGroup.label),
      modelName,
      fiveHourPct,
      fiveHourResetsAt: b5h ? b5h.resetsAt : null,
      weeklyPct,
      weeklyResetsAt: bWeekly ? bWeekly.resetsAt : null,
      effectivePct,
      lowFiveHour,
      lowWeekly,
      isLow: lowFiveHour || lowWeekly,
      observedAt,
      fetchedAt: now,
      allGroups,
    };
  }

  function createMockQuotaInfo(spec, now = Date.now()) {
    const raw = String(spec || '').trim();
    if (!raw) return emptyQuotaInfo('mock-empty', now);
    let fiveHourPct = null;
    let weeklyPct = null;
    let groupId = 'gemini-models';
    let groupLabel = 'Gemini Models';
    for (const part of raw.split(',')) {
      const [kRaw, vRaw] = part.split(':').map((s) => (s || '').trim());
      if (!kRaw) continue;
      const k = kRaw.toLowerCase();
      if (k === '5h' || k === 'fivehour') {
        const n = Number(vRaw);
        if (Number.isFinite(n) && n >= 0 && n <= 100) fiveHourPct = n;
      } else if (k === 'weekly' || k === 'week' || k === 'w') {
        const n = Number(vRaw);
        if (Number.isFinite(n) && n >= 0 && n <= 100) weeklyPct = n;
      } else if (k === 'group' && vRaw) {
        groupId = vRaw;
        groupLabel = vRaw;
      }
    }
    const buckets = [];
    if (fiveHourPct !== null) {
      buckets.push({
        id: 'mock-5h',
        window: '5h',
        percent: fiveHourPct,
        resetsAt: new Date(now + 2 * 3600 * 1000).toISOString(),
        enabled: true,
      });
    }
    if (weeklyPct !== null) {
      buckets.push({
        id: 'mock-weekly',
        window: 'weekly',
        percent: weeklyPct,
        resetsAt: new Date(now + 3 * 24 * 3600 * 1000).toISOString(),
        enabled: true,
      });
    }
    return extractQuotaFromSnapshot({
      status: 'ok',
      activeQuotaGroupId: groupId,
      composerModelName: 'Gemini Neon (High)',
      quota: {
        status: 'live',
        observedAt: now,
        error: null,
        groups: [{ id: groupId, label: groupLabel, buckets }],
      },
    }, now);
  }

  function createQuotaAlertState(saved = null) {
    if (!saved || typeof saved !== 'object') {
      return {
        dismissedFiveHour: false,
        fiveHourResetsAt: null,
        dismissedWeekly: false,
        weeklyResetsAt: null,
        dismissedGroupId: null,
        dismissedAt: 0,
      };
    }
    return {
      dismissedFiveHour: Boolean(saved.dismissedFiveHour),
      fiveHourResetsAt: typeof saved.fiveHourResetsAt === 'string' ? saved.fiveHourResetsAt : null,
      dismissedWeekly: Boolean(saved.dismissedWeekly),
      weeklyResetsAt: typeof saved.weeklyResetsAt === 'string' ? saved.weeklyResetsAt : null,
      dismissedGroupId: typeof saved.dismissedGroupId === 'string' ? saved.dismissedGroupId : null,
      dismissedAt: typeof saved.dismissedAt === 'number' && Number.isFinite(saved.dismissedAt) ? saved.dismissedAt : 0,
    };
  }

  function isDifferentResetWindow(prevIso, curIso) {
    if (!prevIso || !curIso) return false;
    const prevMs = Date.parse(prevIso);
    const curMs = Date.parse(curIso);
    if (!Number.isFinite(prevMs) || !Number.isFinite(curMs)) return false;
    return Math.abs(curMs - prevMs) > RESET_WINDOW_TOLERANCE_MS;
  }

  function reconcileQuotaAlert(alertState, quotaInfo) {
    const next = createQuotaAlertState(alertState);
    if (!quotaInfo || !quotaInfo.available) {
      return {
        alertState: next,
        active: false,
        dismissed: false,
        reasons: [],
      };
    }

    if (next.dismissedGroupId && quotaInfo.groupId && next.dismissedGroupId !== quotaInfo.groupId) {
      next.dismissedFiveHour = false;
      next.fiveHourResetsAt = null;
      next.dismissedWeekly = false;
      next.weeklyResetsAt = null;
      next.dismissedGroupId = null;
    }

    if (!quotaInfo.lowFiveHour || isDifferentResetWindow(next.fiveHourResetsAt, quotaInfo.fiveHourResetsAt)) {
      next.dismissedFiveHour = false;
      next.fiveHourResetsAt = null;
    }

    if (!quotaInfo.lowWeekly || isDifferentResetWindow(next.weeklyResetsAt, quotaInfo.weeklyResetsAt)) {
      next.dismissedWeekly = false;
      next.weeklyResetsAt = null;
    }

    if (!next.dismissedFiveHour && !next.dismissedWeekly) {
      next.dismissedGroupId = null;
    }

    const reasons = [];
    if (quotaInfo.lowFiveHour && !next.dismissedFiveHour) reasons.push('5h');
    if (quotaInfo.lowWeekly && !next.dismissedWeekly) reasons.push('weekly');

    const active = reasons.length > 0;
    const dismissed = Boolean(quotaInfo.isLow && !active);

    return {
      alertState: next,
      active,
      dismissed,
      reasons,
    };
  }

  function dismissQuotaAlert(alertState, quotaInfo, now = Date.now()) {
    const next = createQuotaAlertState(alertState);
    if (!quotaInfo || !quotaInfo.available || !quotaInfo.isLow) {
      return next;
    }
    next.dismissedGroupId = quotaInfo.groupId || next.dismissedGroupId;
    next.dismissedAt = now;
    if (quotaInfo.lowFiveHour) {
      next.dismissedFiveHour = true;
      next.fiveHourResetsAt = quotaInfo.fiveHourResetsAt || null;
    }
    if (quotaInfo.lowWeekly) {
      next.dismissedWeekly = true;
      next.weeklyResetsAt = quotaInfo.weeklyResetsAt || null;
    }
    return next;
  }

  function getDefaultIdleMood(quotaAlertActive) {
    return quotaAlertActive ? 'tokenOut' : 'idle';
  }

  function formatQuotaPercent(pct) {
    if (typeof pct !== 'number' || !Number.isFinite(pct)) return '--';
    const clamped = Math.max(0, Math.min(100, pct));
    if (clamped === 0) return '0%';
    if (clamped < LOW_QUOTA_THRESHOLD) {
      // Floor to 1 decimal so values like 9.96% never display as "10%" while triggering <10%
      const floored = Math.floor(clamped * 10) / 10;
      const text = floored % 1 === 0 ? String(floored) : floored.toFixed(1);
      return `${text}%`;
    }
    return `${Math.round(clamped)}%`;
  }

  function formatResetCountdown(iso, now = Date.now()) {
    if (!iso || typeof iso !== 'string') return '';
    const target = Date.parse(iso);
    if (!Number.isFinite(target)) return '';
    const rem = target - now;
    if (rem <= 0) return '即将重置';
    const mins = Math.floor(rem / 60_000);
    if (mins < 1) return '<1分钟';
    if (mins < 60) return `${mins}分钟`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ${String(mins % 60).padStart(2, '0')}m`;
    const days = Math.floor(hours / 24);
    return `${days}d ${hours % 24}h`;
  }

  function buildLowQuotaSpeech(quotaInfo, reasons = []) {
    if (!quotaInfo || !quotaInfo.available) {
      return '呜呜钱包空空，一滴额度都没啦…快喂我鲷鱼烧喵 😭';
    }
    const s5 = formatQuotaPercent(quotaInfo.fiveHourPct);
    const sw = formatQuotaPercent(quotaInfo.weeklyPct);
    const has5h = reasons.includes('5h') || (reasons.length === 0 && quotaInfo.lowFiveHour);
    const hasW = reasons.includes('weekly') || (reasons.length === 0 && quotaInfo.lowWeekly);
    if (has5h && hasW) {
      return `钱包彻底空啦！5h ${s5} · 周 ${sw}，快喂鲷鱼烧解除喵 😭`;
    }
    if (has5h) {
      return `钱包空空！5h 仅剩 ${s5}（周 ${sw}），喂鲷鱼烧解除喵 😭`;
    }
    if (hasW) {
      return `钱包空空！周额度仅剩 ${sw}（5h ${s5}），喂鲷鱼烧解除喵 😭`;
    }
    return `钱包空空！5h ${s5} · 周 ${sw}，喂鲷鱼烧解除喵 😭`;
  }

  function buildQuotaTooltip(quotaInfo, alertActive = false, dismissed = false, now = Date.now()) {
    if (!quotaInfo || !quotaInfo.available) {
      return '未检测到 Antigravity Monitor (127.0.0.1:4599)，当前显示本地模拟能量 · 点击重试连接';
    }
    const lines = [];
    const groupText = quotaInfo.groupLabel || quotaInfo.groupId || 'Antigravity';
    const statusText = quotaInfo.status === 'cached' ? '缓存' : '实时';
    lines.push(`Antigravity 额度（${groupText} · ${statusText}）`);
    if (quotaInfo.fiveHourPct !== null) {
      const cd = formatResetCountdown(quotaInfo.fiveHourResetsAt, now);
      lines.push(`• 5h 额度：${formatQuotaPercent(quotaInfo.fiveHourPct)}${cd ? `（${cd}后重置）` : ''}`);
    }
    if (quotaInfo.weeklyPct !== null) {
      const cd = formatResetCountdown(quotaInfo.weeklyResetsAt, now);
      lines.push(`• 周额度：${formatQuotaPercent(quotaInfo.weeklyPct)}${cd ? `（${cd}后重置）` : ''}`);
    }
    if (alertActive) {
      lines.push('⚠️ 额度低于 10%，已进入钱包空空状态（喂 🐟 鲷鱼烧可解除）');
    } else if (dismissed) {
      lines.push('🐟 已通过喂鲷鱼烧临时解除钱包空空状态（待额度恢复后重新监测）');
    }
    lines.push('点击立即刷新额度');
    return lines.join('\n');
  }

  function quotaSignature(q) {
    if (!q || !q.available) return `off:${q?.reason || 'offline'}`;
    const p5 = q.fiveHourPct === null ? 'n' : q.fiveHourPct.toFixed(1);
    const pw = q.weeklyPct === null ? 'n' : q.weeklyPct.toFixed(1);
    return `${q.status}|${q.groupId || ''}|5h:${p5}:${q.fiveHourResetsAt || ''}|w:${pw}:${q.weeklyResetsAt || ''}`;
  }

  return {
    LOW_QUOTA_THRESHOLD,
    QUOTA_LIVE_MS,
    QUOTA_EXPIRE_MS,
    emptyQuotaInfo,
    extractQuotaFromSnapshot,
    createMockQuotaInfo,
    createQuotaAlertState,
    reconcileQuotaAlert,
    dismissQuotaAlert,
    getDefaultIdleMood,
    formatQuotaPercent,
    formatResetCountdown,
    buildLowQuotaSpeech,
    buildQuotaTooltip,
    quotaSignature,
  };
});
