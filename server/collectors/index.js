// Collector registry + scheduler (§5.2).
// Each enabled target runs on its own interval. http/exec/sql are polled;
// http_push is fed by the POST route and swept for staleness. On config
// hot-reload we tear down all timers and rebuild from the new config.
import { collectHttp } from './http.js';
import { collectTcp, collectTls } from './net_probe.js';
import { collectPrometheus } from './prometheus.js';
import { collectSsh } from './ssh.js';
import { collectExec } from './exec.js';
import { collectSql, collectSqlScalar, collectSqlRows } from './sql.js';
import { collectDemo, demoTokenRows, demoTokenSpeed } from './demo.js';
import { markPush, isPushStale, checkPushToken } from './push.js';
import { collectNodes, promQuery } from './nodes.js';
import { speedQuery } from '../engine.js';
import { normalize, samplableRows } from '../normalize.js';
import { applyIdleSpin } from '../idle_spin.js';
import { pivotTokens } from '../token_detail.js';
import { followUrl, portOf } from '../comfy_follow.js';

const SNAPSHOT_TOKEN_DAYS = 30; // window for the token card day-trend + 5-day spark
const PUSH_SWEEP_MS = 5000;
const TOTALS_TTL_MS = 600000; // B4: cumulative all-time totals cache TTL (10 min)

export function parseDuration(s, fallbackMs = 5000) {
  if (typeof s === 'number') return s;
  if (typeof s !== 'string') return fallbackMs;
  const m = s.trim().match(/^([\d.]+)\s*(ms|s|m|h|d)?$/);
  if (!m) return fallbackMs;
  const v = Number(m[1]);
  const unit = m[2] || 's';
  // h/d added in slice 2c alongside tls_cert's hour-scale interval. ms/s/m unchanged,
  // and an unknown unit cannot reach here (the regex gates it).
  const mult = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return v * (mult[unit] ?? 1000);
}

export class Scheduler {
  constructor(ctx) {
    this.ctx = ctx;                 // { snapshot, tsdb, env, getMetrics }
    this.timers = [];
    this.pushTargets = new Map();   // id -> target (for token validation + sweep)
    this._totals = new Map();       // B4: id -> { at, rows } cumulative all-time cache
    this._inflight = new Set();     // target ids currently being polled
    this._sweep = null;
  }

  apply(config) {
    this._clear();
    const metrics = config.metrics.metrics || {};
    this.ctx.getMetrics = () => metrics;
    // §12-step2 patch: token card front labels (e.g. total) for the pivot
    this.tokenLabels = (config.layout?.grid || []).find((c) => c.type === 'token')?.labels || {};
    const enabled = (config.targets.targets || []).filter((t) => t.enabled !== false);
    // v2.24 usage: one engine, configured from the usage target + the inference_nodes
    // target it names (nodes, endpoints, counters, Prometheus).
    const usageT = enabled.find((t) => t.source?.type === 'usage');
    if (usageT && this.ctx.usage) this.ctx.usage.configure(usageT, enabled.find((t) => t.id === usageT.source.nodes_target) || null);
    this.usageProjects = enabled.filter((t) => t.source?.type === 'usage_projects');
    this.usageTarget = usageT || null;
    // v2.29: which engine answers on each node with `engine:` (engine.js) -- before the live
    // reader, which reads where it says
    this.nodesTargets = new Map(enabled.filter((t) => t.source?.type === 'inference_nodes').map((t) => [t.id, t]));
    const nodesT = [...this.nodesTargets.values()][0] || null;
    if (this.ctx.engine) {
      // (v2.50 `follow` nodes ask the ports their machine's agent reports: extra.llm of that machine's snapshot)
      this.ctx.engine.machineOf = (id) => this.ctx.snapshot.get(id);
      this.ctx.engine.configure(nodesT, { every: parseDuration(nodesT?.source?.engine_probe_every, 180000) });
    }
    this.nodesTargetId = nodesT?.id || null;
    // v2.25 live inference state (2 s, straight from the servers)
    const liveT = enabled.find((t) => t.source?.type === 'inference_live');
    if (liveT && this.ctx.live) {
      this.ctx.live.configure(liveT, enabled.find((t) => t.id === liveT.source.nodes_target) || null, {
        timeoutMs: parseDuration(liveT.source.timeout, 1000), maxAgeMs: parseDuration(liveT.source.last_max_age, 600000),
      });
    }
    // v2.32 ComfyUI nodes (2 s, read-only; see comfyui.js)
    const comfyT = enabled.find((t) => t.source?.type === 'comfyui');
    if (this.ctx.comfy) this.ctx.comfy.configure(comfyT || null, { timeoutMs: parseDuration(comfyT?.source?.timeout, 1500) });
    // v2.50 ComfyUI / LLM nodes: which of the two each machine runs now (roles.js), judged on every ComfyUI poll
    if (this.ctx.roles) this.ctx.roles.configure(comfyT || null, new Map(enabled.map((t) => [t.id, t])));
    // v2.48 KiwiVM VPS targets (kiwivm.js keeps each one's last good figures and back-off)
    if (this.ctx.kiwivm) this.ctx.kiwivm.configure(enabled.filter((t) => t.source?.type === 'kiwivm'));
    this.ctx.snapshot.prune(enabled.map((t) => t.id));

    for (const target of enabled) {
      const type = target.source?.type;
      if (type === 'http_push') {
        this.pushTargets.set(target.id, target);
        continue;
      }
      // tls gets its own default: a certificate moves once a day at most, and the
      // generic 8s fallback would mean a handshake every 8 seconds forever if a
      // hand-written target omitted `interval`.
      const interval = parseDuration(target.source?.interval,
        type === 'inference_live' || type === 'comfyui' ? 2000
          : type === 'usage' || type === 'usage_projects' || type === 'node_speed' ? 30000
          : type === 'http' ? 1500 : type === 'demo' ? 2000
          : type === 'tls' ? 3600000 : type === 'tcp' ? 10000 : type === 'kiwivm' ? 300000
            : type === 'prometheus' ? 10000 : type === 'ssh' ? 10000
              : type === 'inference_nodes' ? 60000 : 8000);
      const tick = () => {
        if (this._inflight.has(target.id)) return;
        this._inflight.add(target.id);
        Promise.resolve(this._poll(target, metrics))
          .catch(() => {})
          .finally(() => this._inflight.delete(target.id));
      };
      tick(); // immediate first sample
      this.timers.push(setInterval(tick, interval));
    }

    // single staleness sweep for push targets
    this._sweep = setInterval(() => {
      for (const [id, target] of this.pushTargets) {
        if (isPushStale(id, target.source?.stale_after_s)) this.ctx.snapshot.update(id, { online: false, error: 'no push (stale)' });
      }
    }, PUSH_SWEEP_MS);

    console.log(`[scheduler] scheduled ${this.timers.length} polled + ${this.pushTargets.size} push target(s)`);
  }

  /**
   * 'litellm_keys': map each row's `raw_key` (a sha256 key digest, which is what
   * LiteLLM's spend table stores) to the alias the key was minted under, and write it
   * over the row's `project` label. Rows whose digest has no alias — a key that was
   * deleted since, or one minted without a name — keep whatever label the query already
   * produced, which is a short hash. That fallback is the point: usage from a revoked
   * key must stay visible rather than vanish because its name is gone.
   *
   * `raw_key` is ALWAYS deleted afterwards, resolved or not. The board is public by
   * default; a full key digest has no business on it, and it is only in the row so this
   * function can read it.
   */
  async _resolveNames(target, rows) {
    if (target.source?.resolve_names !== 'litellm_keys' || !Array.isArray(rows)) return;
    const names = this.ctx.litellmKeys ? await this.ctx.litellmKeys.aliasMap() : new Map();
    for (const row of rows) {
      const digest = row?.raw_key;
      if (typeof digest === 'string' && names.has(digest)) row.project = names.get(digest);
      if (row && 'raw_key' in row) delete row.raw_key;
    }
  }

  async _poll(target, metrics) {
    const { snapshot, tsdb, env } = this.ctx;
    const tried = Date.now();
    // v2.41 `process: comfyui` (+ `machine`): an http probe of a ComfyUI server goes to the port its machine's
    // agent says ComfyUI listens on (comfy_follow.js); the port tried is kept in the snapshot's extra either way
    const follow = target.process === 'comfyui' && target.machine && target.source?.type === 'http' && target.source.url;
    const src = follow ? { ...target.source, url: followUrl(target.source.url, snapshot.get(target.machine)) } : target.source;
    const followExtra = follow ? { extra: { port: portOf(src.url), followed: src.url !== target.source.url } } : {};
    try {
      const type = target.source.type;
      // A `shape: table` sql target is the generic one: run its queries/ file and
      // hand the rows to the frontend as-is. No pivot, no per-purpose logic here —
      // which columns are shown, and under what labels, is a layout decision.
      // (pg returns bigint as a string; the renderer coerces.)
      // v2.20 推理节点: today's usage split by node + which litellm instance routes to it.
      if (type === 'inference_nodes') {
        const { metrics: m, extra } = await collectNodes(target, env, { engine: this.ctx.engine });
        snapshot.update(target.id, { online: true, metrics: m, extra });
        const rows = samplableRows(target.id, { metrics: m }, metrics);
        // v2.47 each sample at a time inside the day it belongs to (a poll that began before midnight
        // and finished after it is still that day's), never on the day's settled point (23:59:59)
        const ts = Math.min(Math.floor(Date.now() / 1000), Number(extra.day_start) + 86400 - 2);
        if (rows.length) tsdb.recordAt(rows.map(([t, k, v]) => [ts, t, k, v]));
        // v2.24: the Token Usage card takes today's counters from this snapshot -- refresh it
        // now, so the two cards never show different "today" figures for a whole poll
        const ut = this.usageTarget;
        if (ut && ut.source.nodes_target === target.id && !this._inflight.has(ut.id)) {
          this._inflight.add(ut.id);
          Promise.resolve(this._poll(ut, metrics)).catch(() => {}).finally(() => this._inflight.delete(ut.id));
        }
        return;
      }
      // v2.25: live state, pushed to the browsers (SSE) the moment it is read. Speeds and
      // tokens history keeps coming from Prometheus.
      if (type === 'inference_live') {
        const view = await this.ctx.live.poll();
        this._liveView = view;            // v2.38: handlePush judges 空闲轮询 against it (idle_spin.js)
        snapshot.update(target.id, { online: true, metrics: {}, extra: { live: view } });
        this.ctx.liveBus?.emit(view);
        // v2.26: per node the running streams, the total and each stream's decode go into
        // the timeseries (the node modal's concurrency chart); the store keeps one sample
        // per 5 s per series, so a 2 s poll does not triple the writes.
        const rows = this.ctx.live.historyRows(target.id, view);
        if (rows.length) tsdb.record(rows);
        return;
      }
      // v2.32: ComfyUI nodes -- what each one is doing now and today's images (comfyui.js);
      // the queue goes into the timeseries for the column modal
      if (type === 'comfyui') {
        // v2.41: each node probed on the port its machine's agent says ComfyUI listens on (comfy_follow.js)
        const view = await this.ctx.comfy.poll((id) => snapshot.get(id));
        // v2.50 the role of each machine (ComfyUI / LLM / off), from this reading, the live reader's and the agents'
        if (this.ctx.roles) {
          view.roles = this.ctx.roles.update({ now: view.at, comfyView: view, machineOf: (id) => snapshot.get(id), liveView: this._liveView,
            engine: this.ctx.engine, nodesSnap: this.nodesTargetId ? snapshot.get(this.nodesTargetId) : null });
        }
        snapshot.update(target.id, { online: true, metrics: {}, extra: { comfy: view } });
        const rows = this.ctx.comfy.historyRows(target.id, view);
        if (rows.length) tsdb.record(rows);
        return;
      }
      // v2.48: a KiwiVM (BandwagonHost) VPS -- transfer, reset, status, memory, disk (kiwivm.js). A failed API
      // call keeps the last good figures on the card with their time and the error (extra.vps.api); the target
      // only goes offline when there has never been an answer. Written to the timeseries only when fresh.
      if (type === 'kiwivm') {
        if (!this.ctx.kiwivm) throw new Error('kiwivm collector not available');
        const view = await this.ctx.kiwivm.poll(target, {
          env, timeoutMs: parseDuration(target.source.timeout, 15000), usageEveryMs: parseDuration(target.source.usage_every, 3600000),
        });
        if (!view.has_data) throw new Error(view.api.err || 'no answer from the KiwiVM API yet');
        const norm = normalize(view, target, metrics);
        snapshot.update(target.id, { online: true, metrics: norm.metrics, extra: { vps: view } });
        if (view.fresh) {
          const rows = samplableRows(target.id, norm, metrics);
          if (rows.length) tsdb.record(rows);
        }
        return;
      }
      // v2.24: all usage (counters + LiteLLM) by Beijing day -- see server/usage.js
      if (type === 'usage') {
        const u = this.ctx.usage;
        if (!u) throw new Error('usage engine not available');
        await u.refresh();
        // Right after a start the inference_nodes target has not been polled yet: today
        // would read as LiteLLM only. Publish nothing for up to 3 minutes rather than a
        // figure that is about to jump; after that, publish with the "partial" note.
        if (u.nodesPending && process.uptime() < 180) return;
        const card = u.card(this.tokenLabels?.total);
        const norm = normalize({ token_speed: card.speed }, target, metrics);
        snapshot.update(target.id, { online: true, metrics: norm.metrics, extra: { token: card } });
        // the Per-Project table(s) from the SAME refresh, so its rows always add up to the
        // Chat figure on screen (on its own timer it could be one refresh behind)
        for (const pt of this.usageProjects || []) {
          if (pt.source.usage_target !== target.id) continue;
          const rows = u.projects().map((r) => ({ ...r }));
          await this._resolveNames(pt, rows);
          snapshot.update(pt.id, { online: true, metrics: {}, extra: { rows } });
        }
        return;
      }
      // Normally published by the usage poll above; this poll only covers the first moments
      // after a (re)start and a usage target that is not the one it names.
      if (type === 'usage_projects') {
        const u = this.ctx.usage;
        if (!u || !u.ready || snapshot.get(target.id)?.online) return;
        const rows = u.projects().map((r) => ({ ...r }));
        await this._resolveNames(target, rows);
        snapshot.update(target.id, { online: true, metrics: {}, extra: { rows } });
        return;
      }
      if (type === 'sql' && target.source.shape === 'table') {
        const rows = await collectSqlRows(target.source, env, target.source.query_file);
        // `resolve_names` is the one decoration this generic path performs, and it is
        // config-gated by an enum so it stays a named capability rather than
        // per-target logic. Everything else about the row still reaches the frontend
        // exactly as the query wrote it.
        await this._resolveNames(target, rows);
        snapshot.update(target.id, { online: true, metrics: {}, extra: { rows } });
        return;
      }
      if (type === 'sql') {
        const rows = await collectSql(target.source, env, SNAPSHOT_TOKEN_DAYS);
        // B3: optional 2nd query → token_speed scalar (same security envelope).
        let speed = null;
        if (target.source.speed_query_file) {
          try {
            speed = await collectSqlScalar(target.source, env, target.source.speed_query_file, target.source.speed_samples ?? 10, 'speed');
          } catch { /* speed optional; leave null → "—" */ }
        }
        // B4: cumulative all-time totals for the "all"/requests columns, cached
        // ~10min (full-table scan kept off the poll cadence). Trend/today/spark
        // still come from the windowed `rows` above.
        //
        // total_excludes_window: the cached query covers only the days BEFORE the live
        // window, and the window (fetched every poll) is added on top. Past days do not
        // change, so "all" is exact on every poll instead of trailing "today" by up to
        // TTL + interval. The cache is re-keyed when the UTC day rolls (LiteLLM buckets
        // by UTC date), because that is when a day leaves the window.
        let totals = null;
        const split = target.source.total_excludes_window === true;
        if (target.source.total_query_file) {
          const epoch = split ? new Date().toISOString().slice(0, 10) : null;
          const cached = this._totals.get(target.id);
          if (cached && cached.epoch === epoch && (Date.now() - cached.at) < TOTALS_TTL_MS) {
            totals = cached.rows;
          } else {
            try {
              totals = await collectSqlRows(target.source, env, target.source.total_query_file,
                split ? SNAPSHOT_TOKEN_DAYS : undefined);
              this._totals.set(target.id, { at: Date.now(), rows: totals, epoch });
            } catch { totals = cached && cached.epoch === epoch ? cached.rows : null; } // keep last good on error
          }
        }
        const pivot = pivotTokens(rows, { classify: target.classify, totalLabel: this.tokenLabels?.total, speed, totals,
          totalsExcludeWindow: split });
        const raw = { token_speed: pivot.speed };
        const norm = normalize(raw, target, metrics);
        snapshot.update(target.id, { online: true, metrics: norm.metrics, extra: { token: pivot } });
        return;
      }
      // demo token target (synthetic rows → classify → pivot)
      if (type === 'demo' && target.classify) {
        const rows = demoTokenRows(target.classify, SNAPSHOT_TOKEN_DAYS);
        const pivot = pivotTokens(rows, { classify: target.classify, totalLabel: this.tokenLabels?.total });
        const raw = { token_speed: demoTokenSpeed(target.id) };
        const norm = normalize(raw, target, metrics);
        snapshot.update(target.id, { online: true, metrics: norm.metrics, extra: { token: pivot } });
        return;
      }
      const raw = type === 'http' ? await collectHttp(src, parseDuration(target.source.timeout, 3000), env)
        : type === 'exec' ? await collectExec(target.source)
        : type === 'tcp' ? await collectTcp(target.source, parseDuration(target.source.timeout, 3000))
        : type === 'tls' ? await collectTls(target.source, parseDuration(target.source.timeout, 4000))
        : type === 'prometheus' ? await collectPrometheus(target.source, parseDuration(target.source.timeout, 4000))
        : type === 'ssh' ? await collectSsh(target.source, {
          // The vault and the credential store reach the collector through ctx, not
          // through the target: a source row can name a credential, never carry one.
          vault: this.ctx.vault, credStore: this.ctx.credStore,
          timeoutMs: parseDuration(target.source.timeout, 6000),
        })
        : type === 'demo' ? collectDemo(target, metrics)
        : type === 'node_speed' ? await this._nodeSpeed(target)
        : null;
      if (raw == null) throw new Error(`unsupported source type: ${type}`);
      const norm = normalize(raw, target, metrics);
      snapshot.update(target.id, { online: true, metrics: norm.metrics, ...followExtra });
      this._rememberModel(target, norm.metrics.model);
      const rows = samplableRows(target.id, norm, metrics);
      if (rows.length) tsdb.record(rows);
    } catch (e) {
      snapshot.update(target.id, { online: false, error: String(e?.message || e), tried, ...followExtra });
      this._recallModel(target);
    }
  }

  /**
   * v2.29 node_speed: a node's Prefill / Decode from Prometheus, the query built from its
   * `engine:` (every candidate port, any job: Strata and llama.cpp export the same families),
   * answered in the shape of a Prometheus /api/v1/query response -- so the target's map and
   * freshness are those of a hand-written query URL.
   */
  async _nodeSpeed(target) {
    const nt = this.nodesTargets?.get(target.source.nodes_target);
    const node = nt?.nodes?.find((n) => n.id === target.source.node);
    if (!node?.engine) throw new Error(`node_speed: no node ${target.source.node} with engine in ${target.source.nodes_target}`);
    const prom = nt.source?.prometheus;
    if (!prom) throw new Error('node_speed: the nodes target has no prometheus');
    const now = Math.floor(Date.now() / 1000);
    const kind = this.ctx.engine?.info(node.id)?.engine;
    const result = await promQuery(prom, speedQuery(node.engine, target.freshness?.lookback || '7d', kind), now);
    return { status: 'success', data: { resultType: 'vector', result } };
  }

  // v2.20: a node that is often switched off (always_on: false — m110) shows the last model
  // it was seen serving, greyed, instead of a blank. The snapshot already keeps the last
  // good metrics while the hub runs; this carries the name across a hub restart too, via
  // the timeseries' small key/value table. Written only when the name changes.
  _rememberModel(target, m) {
    if (target.always_on !== false || typeof m?.value !== 'string' || !m.value) return;
    const k = `last_model:${target.id}`;
    if (this.ctx.tsdb.metaGet?.(k) !== m.value) this.ctx.tsdb.metaSet?.(k, m.value);
  }

  _recallModel(target) {
    if (target.always_on !== false) return;
    const e = this.ctx.snapshot.get(target.id);
    if (!e || e.metrics?.model) return;
    const v = this.ctx.tsdb.metaGet?.(`last_model:${target.id}`);
    if (v) e.metrics = { ...(e.metrics || {}), model: { value: v, level: null, display: v, last_seen: true } };
  }

  // Called by POST /api/push/:id after token check.
  handlePush(target, body) {
    const metrics = this.ctx.getMetrics();
    markPush(target.id);
    const norm = normalize(body || {}, target, metrics);
    // v2.38 空闲轮询: a multi-GPU Strata node that serves nothing yet reads GPU busy (idle_spin.js)
    applyIdleSpin(body || {}, target, norm.metrics, this._liveView);
    // §7.5 原样保留原始 body.extra 到快照(缺省则 update 内部沿用上次)
    this.ctx.snapshot.update(target.id, { online: true, metrics: norm.metrics, extra: body.extra });
    const rows = samplableRows(target.id, norm, metrics);
    if (rows.length) this.ctx.tsdb.record(rows);
  }

  getPushTarget(id) { return this.pushTargets.get(id) || null; }
  validatePush(target, headerToken) { return checkPushToken(target, headerToken, this.ctx.env); }

  _clear() {
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    clearInterval(this._sweep);
    this._sweep = null;
    this.pushTargets.clear();
    this._totals.clear();
  }

  stop() { this._clear(); this.ctx.comfy?.stop(); }
}
