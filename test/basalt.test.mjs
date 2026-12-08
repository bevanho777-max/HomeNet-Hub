import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EngineDetector, nodeCounters, speedQuery } from '../server/engine.js';
import { LiveCollector } from '../server/collectors/live.js';
import { nodeFigures, nodesOf } from '../server/collectors/nodes.js';

const node = {
  id: 'test-node', engine: { host: 'engine.example', ports: [8080], key_env: 'TEST_KEY' },
  prom_labels: { model: 'old-model', host: 'test' },
};

test('Basalt takes precedence over compatible slots and advertises its current model', async (t) => {
  const paths = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    const path = new URL(url).pathname;
    paths.push(path);
    if (path === '/v1/status') return Response.json({ backend: 'basalt-ada', model: 'new-model', context: 262144 });
    if (path === '/props') return Response.json({ total_slots: 1, build_info: 'basalt 0.5.7' });
    return Response.json([{ id: 0 }]);
  });
  const engine = new EngineDetector(null, { env: { TEST_KEY: 'fixture' } });
  t.after(() => engine.stop());
  const target = { nodes: [node] };
  await engine.configure(target);
  assert.deepEqual(paths, ['/v1/status', '/props']);
  const info = engine.info(node.id);
  assert.equal(info.engine, 'basalt');
  assert.equal(info.version, '0.5.7');
  assert.equal(info.context, 262144);
  assert.equal(engine.liveDef(node.id).key_env, 'TEST_KEY');
  assert.deepEqual(engine.sd('llamacpp', target)[0].targets, []);
  assert.deepEqual(engine.sd('basalt', target), [{
    targets: ['engine.example:8080'], labels: { model: 'new-model', host: 'test' },
  }]);
  const query = speedQuery(node.engine, '7d', 'basalt');
  assert.match(query, /basalt_prompt_tokens_total/);
  assert.match(query, / - sum\(rate\(basalt_prefix_cache_hit_tokens_total/);
  assert.match(query, /basalt_decode_seconds_total/);
  assert.doesNotMatch(query, /llamacpp/);
});

test('Basalt live slots and finished timings use native progress, rates and cache accounting', async (t) => {
  let state = 'prefill';
  const at = Date.now() / 1000 - 30;
  const rows = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.headers.Accept, 'application/json');
    if (new URL(url).pathname === '/metrics') return Response.json({
      live: { slots: { total: 1, active: state === 'idle' ? 0 : 1, queue_depth: 2 }, prefill_tok_s_mean: 125 },
      requests: [{ time: at, duration_s: 2, prompt_tokens: 200, reused: 80, prompt_ms: 600, decode_tok_s: 42 }],
    });
    assert.equal(new URL(url).pathname, '/slots');
    return Response.json([{
      id: 0, is_processing: true, state, started: at, generated: state === 'prefill' ? 0 : 36,
      prompt_tokens: 200, reused: 80, prefill_done: 100, max_tokens: 60, prompt_ms: 600, tok_s: 42,
    }]);
  });
  const live = new LiveCollector({
    env: {},
    tsdb: { lastPoint: () => null, recordAt: (points) => rows.push(...points) },
  });
  live.configure({ id: 'live' }, { nodes: [{ id: node.id, live: { kind: 'basalt', url: 'http://engine.example:8080' } }] });
  let report = (await live.poll()).nodes[node.id];
  assert.equal(report.phase, 'prefill');
  assert.equal(report.prefill_tps, 125);
  assert.equal(report.streams[0].read, 100);
  assert.equal(report.queued, 2);
  state = 'decode';
  report = (await live.poll()).nodes[node.id];
  assert.equal(report.phase, 'decode');
  assert.equal(report.decode_tps, 42);
  assert.equal(report.prefill_tps, 200);
  assert.equal(report.prefill_exact, true);
  state = 'idle';
  report = (await live.poll()).nodes[node.id];
  assert.equal(report.busy, 0);
  assert.equal(report.done_prefill.tps, 200);
  assert.equal(report.done_decode.tps, 42);
  assert.equal(rows.length, 2);
});

test('a later prefill-only mark cannot hide Basalt decode after migration', async (t) => {
  const now = Math.floor(Date.now() / 1000);
  const rows = [];
  const marks = new Map([[`live_rec_at:${node.id}`, (now - 10) * 1000]]);
  const req = { time: now - 40, duration_s: 2, prompt_tokens: 200, reused: 80, prompt_ms: 600, decode_tok_s: 78.4 };
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    live: { slots: { total: 1, active: 0, queue_depth: 0 } }, requests: [req],
  }));
  const tsdb = {
    lastPoint: (_target, metric) => metric.endsWith('_prefill')
      ? { value: 54.9, ts: now - 10 } : { value: 30.8, ts: now - 60 },
    recordAt: (points) => rows.push(...points),
    metaGet: (k) => marks.get(k),
    metaSet: (k, v) => marks.set(k, v),
  };
  const live = new LiveCollector({ env: {}, tsdb });
  const target = { nodes: [{ id: node.id, live: { kind: 'basalt', url: 'http://engine.example:8080' } }] };
  live.configure({ id: 'live' }, target);
  const report = (await live.poll()).nodes[node.id];
  assert.equal(report.done_prefill.tps, 54.9);
  assert.equal(report.done_decode.tps, 78.4);
  assert.equal(marks.get(`live_rec_at:${node.id}`), (now - 10) * 1000);
  assert.equal(marks.get(`live_rec_basalt_at:${node.id}`), (now - 38) * 1000);
  const restarted = new LiveCollector({ env: {}, tsdb });
  restarted.configure({ id: 'live' }, target);
  await restarted.poll();
  assert.equal(rows.length, 2);
});

test('the ledger retains old engine series and subtracts Basalt reuse only from net', async (t) => {
  const series = [
    ['llamacpp:prompt_tokens_total', 'strata', 60],
    ['llamacpp:prompt_tokens_cached_total', 'strata', 15],
    ['llamacpp:tokens_predicted_total', 'strata', 10],
    ['strata:requests_total', 'strata', 2],
    ['basalt_prompt_tokens_total', 'basalt_m133', 100],
    ['basalt_prefix_cache_hit_tokens_total', 'basalt_m133', 40],
    ['basalt_generation_tokens_total', 'basalt_m133', 10],
    ['basalt_requests_finished_total', 'basalt_m133', 1],
  ];
  t.mock.method(globalThis, 'fetch', async (url) => {
    const query = new URL(url).searchParams.get('query');
    const result = series.filter(([name]) => query.includes(name)).map(([name, job, increment]) => ({
      metric: { __name__: name, instance: 'engine.example:8080', job },
      ...(query.startsWith('last_over_time') ? { value: [100, '0'] } : { values: [[130, String(increment)]] }),
    }));
    return Response.json({ status: 'success', data: { result } });
  });
  const fixture = nodesOf({ nodes: [node] })[0];
  const counters = nodeCounters(node);
  assert.doesNotMatch(counters.tokens.join(' '), /basalt_prefix_cache_hit_tokens_total/);
  const result = await nodeFigures('http://prom.example', fixture, 100, 130, [], {
    inst: { engine: 'engine.example:8080', job: 'basalt' },
  });
  assert.equal(result.metrics.tokens, 195);
  assert.equal(result.metrics.net, 140);
  assert.equal(result.metrics.reqs, 3);
  assert.equal(result.kinds.reqs.source, 'engine.example:8080');
});
