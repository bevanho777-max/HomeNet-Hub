// JSON Schema (ajv) validation for the three config files (§4, §2).
// Validation failure → caller keeps the previous good config and surfaces a
// structured error. The panel must never blow up on a bad edit.
import Ajv from 'ajv';

const ajv = new Ajv({ allErrors: true, allowUnionTypes: true, strict: false });

// ── English label variants (i18n) ───────────────────────────────────
// Every DISPLAY-TEXT field may carry an `_en` sibling; the frontend prefers it when the
// viewer picked English and silently falls back to the base value otherwise. They are
// declared explicitly rather than left to `additionalProperties: true` so a `title_en: 42`
// is caught by the same reload gate that catches every other malformed value, instead of
// reaching the browser and rendering as "42".
//
// A field is translatable when it is text a person READS. Metric keys, target ids, colours,
// formats and thresholds are references and are deliberately NOT given a variant: two
// spellings of an identifier is how a config silently stops matching itself.
const enString = { type: 'string' };

// ── metrics.yaml ─ metric templates (§4.1) ──────────────────────────
const metricsSchema = {
  type: 'object',
  required: ['metrics'],
  properties: {
    metrics: {
      type: 'object',
      additionalProperties: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          label_en: enString,
          // v2.30: a cell label's short form, for a cell too narrow for `label` (fit.js)
          label_short: { type: 'string' },
          label_short_en: enString,
          // `unit` is a symbol (%, °C, W, G) and `format` is a template — neither is prose,
          // so neither takes a variant.
          unit: { type: 'string' },
          format: { type: 'string' },
          higher_is_better: { type: 'boolean' },
          thresholds: {
            type: 'object',
            properties: {
              warn: { type: 'number' },
              danger: { type: 'number' },
            },
            additionalProperties: false,
          },
        },
        additionalProperties: true,
      },
    },
  },
  additionalProperties: true,
};

// ── targets.yaml ─ data sources (§4.2, §5.4, §5.5) ──────────────────
// A map entry is either a JSONPath string ("$.gpu") or an object of
// JSONPath strings ({ v: "$.x", max: "$.y" }). Validated loosely.
const mapEntry = {
  anyOf: [
    { type: 'string' },
    { type: 'object', additionalProperties: { type: 'string' } },
  ],
};

const sourceSchema = {
  type: 'object',
  required: ['type'],
  properties: {
    type: { enum: ['http', 'http_push', 'sql', 'exec', 'demo', 'tcp', 'tls', 'prometheus', 'ssh', 'inference_nodes', 'usage', 'usage_projects', 'inference_live', 'node_speed', 'comfyui', 'kiwivm'] },
    // http
    url: { type: 'string' },
    readiness: { enum: ['llamacpp_models'] },
    fallback_urls: { type: 'array', minItems: 1, maxItems: 1, uniqueItems: true, items: { type: 'string', pattern: '^https?://' } },
    key_env: { type: 'string', pattern: '^[A-Z][A-Z0-9_]{0,63}$' },
    attempt_timeout_ms: { type: 'integer', minimum: 50, maximum: 2000 },
    interval: { type: 'string' },     // duration string e.g. "1.5s", "8s", "30s"
    proxy: { type: 'string' },
    timeout: { type: 'string' },
    // http_push
    token_env: { type: 'string' },
    stale_after_s: { type: 'number', default: 10 }, // §7.3 失效窗口秒;有效默认在 push.js(ajv 未开 useDefaults)
    // sql
    driver: { type: 'string' },
    dsn_env: { type: 'string' },
    query_file: { type: 'string' },
    // shape: how the collector interprets the query's rows. Omitted (default) =
    // the by-model token pivot. 'table' = generic row passthrough for a type:table
    // card — the query file still goes through the same queries/-only door.
    shape: { enum: ['table'] },
    // Opt-in row decoration for `shape: table`. 'litellm_keys' means: the query also
    // returns a `raw_key` column holding a LiteLLM key digest, and the collector should
    // replace that row's display label with the human alias the key was minted under
    // (and drop the digest before the row leaves the server). An enum, not a free
    // string, so config can only ask for a resolver that exists.
    resolve_names: { enum: ['litellm_keys'] },
    speed_query_file: { type: 'string' }, // B3 optional 2nd query → token_speed scalar
    speed_samples: { type: 'number', default: 10 }, // B3 whitelisted sample count
    total_query_file: { type: 'string' }, // B4 optional cumulative all-time query (slow-cycle cached)
    total_excludes_window: { type: 'boolean' }, // total query takes $1 = window days and covers only days BEFORE it
    // exec
    command: { type: 'string' },
    args: { type: 'array', items: { type: ['string', 'number', 'boolean'] } },
    // tcp / tls (slice 2c): a private-IPv4 host and one port. Both are re-validated at
    // collection time by net_guard — the schema only shapes them.
    host: { type: 'string' },
    port: { type: 'integer', minimum: 1, maximum: 65535 },
    // ssh (slice 2f): a reference to a vault credential. The secret itself is never
    // in config, in the database's target row, or anywhere a schema could describe it.
    credential_id: { type: 'string' },
    // v2.48 kiwivm: the NAMES of the .env variables holding the VPS id, the API key and an optional
    // http://host:port proxy (defaults KIWIVM_VEID / KIWIVM_API_KEY / KIWIVM_PROXY) -- never the values.
    // `usage_every` = how often getRawUsageStats is called (default 1h); `url` (optional) = the API base.
    veid_env: { type: 'string', pattern: '^[A-Z][A-Z0-9_]{0,63}$' },
    proxy_env: { type: 'string', pattern: '^[A-Z][A-Z0-9_]{0,63}$' },
    usage_every: { type: 'string' },
  },
  additionalProperties: true,
  allOf: [
    { if: { anyOf: [{ required: ['readiness'] }, { required: ['attempt_timeout_ms'] }] },
      then: { required: ['readiness', 'key_env', 'attempt_timeout_ms'], properties: { type: { const: 'http' } } } },
    // v2.31: a plain http probe may name one fallback URL too (tried after `url`)
    { if: { required: ['fallback_urls'] }, then: { properties: { type: { const: 'http' } } } },
    { if: { properties: { type: { const: 'http' } } }, then: { required: ['url'] } },
    { if: { properties: { type: { const: 'http_push' } } }, then: { required: ['token_env'] } },
    { if: { properties: { type: { const: 'sql' } } }, then: { required: ['query_file', 'dsn_env'] } },
    { if: { properties: { type: { const: 'exec' } } }, then: { required: ['command'] } },
    // Additive: the branches above are untouched. tcp/tls simply must carry the pair
    // they cannot work without, so a hand-edited row fails validation rather than
    // becoming a target that throws on every poll.
    { if: { properties: { type: { const: 'tcp' } } }, then: { required: ['host', 'port'] } },
    { if: { properties: { type: { const: 'tls' } } }, then: { required: ['host', 'port'] } },
    // B24 slice 2d: a scrape needs its endpoint; the host inside it is re-checked by
    // net_guard at collection time, same as tcp/tls.
    { if: { properties: { type: { const: 'prometheus' } } }, then: { required: ['url'] } },
    { if: { properties: { type: { const: 'ssh' } } }, then: { required: ['host', 'credential_id'] } },
    // v2.20: per-node usage (a queries/ file, same door as sql) + litellm route discovery.
    { if: { properties: { type: { const: 'inference_nodes' } } }, then: { required: ['query_file', 'dsn_env'] } },
    // v2.24 usage: all usage (inference-server counters + LiteLLM) by Beijing day. The
    // node list, endpoints and counters come from the inference_nodes target it names.
    { if: { properties: { type: { const: 'usage' } } }, then: { required: ['nodes_target', 'dsn_env', 'rows_query_file', 'legacy_query_file', 'logs_since'] } },
    { if: { properties: { type: { const: 'usage_projects' } } }, then: { required: ['usage_target'] } },
    // v2.25: live state read from each node's own server (the nodes' `live` blocks)
    { if: { properties: { type: { const: 'inference_live' } } }, then: { required: ['nodes_target'] } },
    // v2.29: a node's Prefill / Decode, the Prometheus query built from that node's `engine`
    { if: { properties: { type: { const: 'node_speed' } } }, then: { required: ['nodes_target', 'node'] } },
    // v2.48: a KiwiVM VPS -- its API base, when given, must be a plain https URL (no query: the key is added by the collector)
    { if: { properties: { type: { const: 'kiwivm' } } }, then: { properties: { url: { pattern: '^https://[^\\s?#]+$' }, key_env: { pattern: '^[A-Z][A-Z0-9_]{0,63}$' } } } },
  ],
};

// classify block (§12-step1) — config-driven model classification for sql/token
// targets. Optional; when present it must be well-formed or the reload is
// rejected and the previous good config is kept (§2).
const classifySchema = {
  type: 'object',
  required: ['rules', 'fallback'],
  properties: {
    by: { type: 'string' },
    rules: {
      type: 'array',
      items: {
        type: 'object',
        required: ['name', 'match', 'color'],
        properties: {
          name: { type: 'string' },
          color: { type: 'string' },
          // v2.24 usage: this class is where the inference servers' own counters land
          // (chat = the nodes' chat endpoints, embed = their embedding endpoints).
          counters: { enum: ['chat', 'embed'] },
          match: {
            type: 'object',
            required: ['regex'],
            properties: { regex: { type: 'string' } },
            additionalProperties: true,
          },
        },
        additionalProperties: true,
      },
    },
    fallback: {
      type: 'object',
      required: ['name', 'color'],
      properties: { name: { type: 'string' }, color: { type: 'string' } },
      additionalProperties: true,
    },
  },
  additionalProperties: true,
};

const targetsSchema = {
  type: 'object',
  required: ['targets'],
  properties: {
    defaults: { type: 'object', additionalProperties: true },
    targets: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'source'],
        properties: {
          id: { type: 'string', pattern: '^[a-zA-Z0-9_]+$' },
          name: { type: 'string' },
          name_en: enString,
          color: { type: 'string' },
          badge: { type: 'string' },
          badge_en: enString,
          enabled: { type: 'boolean' },
          source: sourceSchema,
          map: { type: 'object', additionalProperties: mapEntry },
          classify: classifySchema,
          gpu_count: { type: 'number' },
          // v2.20: false = this service is often off on purpose (m110). Unreachable then
          // reads as grey "no service", never red. true/omitted = unreachable is a fault.
          always_on: { type: 'boolean' },
          // v2.32: what the machine is for, a pill after the machine card's title (LLM / ComfyUI)
          role: { type: 'string', maxLength: 24 },
          // v2.35: the machine target (a push agent) this service runs on. Its status pill is grey
          // 未开机 while that machine is off, red only when the machine is up and the service is not.
          machine: { type: 'string', pattern: '^[a-zA-Z0-9_]+$' },
          // v2.41: the service is this process on `machine` (its agent reports it, extra.comfyui): an http probe
          // follows the port it actually listens on, and a failed probe while the process runs is yellow
          // 连线中断 / Unreachable, red only when the process is gone (server/comfy_follow.js, web/app.js)
          process: { type: 'string', enum: ['comfyui'] },
          // v2.50: this status pill follows the role of that ComfyUI / LLM machine (the comfyui target's node id):
          // 「136 · ComfyUI」 or 「136 · LLM」, judged as the ComfyUI / LLM card judges it (web/renderers/comfy.js)
          role_chip: { type: 'string', pattern: '^[a-zA-Z0-9_]+$' },
          // v2.20 inference_nodes: which rows of today's usage belong to which node, and
          // the host:port endpoints used to find the litellm instances routing to it.
          nodes: {
            type: 'array',
            items: {
              type: 'object',
              required: ['id'],
              properties: {
                id: { type: 'string', pattern: '^[a-zA-Z0-9_]+$' },
                // v2.32 comfyui: the ComfyUI server's base URL (read-only GETs + a listening /ws)
                url: { type: 'string', pattern: '^https?://[^\\s]+$' },
                // v2.42 comfyui: ComfyUI here runs only while its owner opens it by hand (m110). With its machine up
                // and no ComfyUI process the column is grey 未运行 / Not running, not red; nothing restarts it.
                on_demand: { type: 'boolean' },
                // v2.50 comfyui: this machine also runs an LLM at times (one or the other) -- the id of its node in the
                // inference_nodes target; the ComfyUI / LLM card shows whichever runs (server/roles.js)
                llm: { type: 'string', pattern: '^[a-zA-Z0-9_]+$' },
                // v2.50.2 comfyui: something outside the hub moves litellm to the engine's port once the two differ for
                // this many minutes (24's homenet-llm-port-follow); only the 「≠ :port」 tooltip says so -- the hub changes nothing
                llm_port_follow: { type: 'integer', minimum: 1, maximum: 1440 },
                // chat host:port; v2.50 "host:*" = every port of that host (server/endpoints.js)
                endpoints: { type: 'array', items: { type: 'string' } },
                // v2.25: where the live state is read (inference_live target): llama.cpp
                // /slots or Strata /status; key_env names the .env variable with Strata's key
                live: {
                  type: 'object',
                  required: ['kind', 'url'],
                  properties: { kind: { enum: ['llamacpp', 'strata', 'basalt'] }, url: { type: 'string' }, key_env: { type: 'string' } },
                  additionalProperties: false,
                },
                embed_endpoints: { type: 'array', items: { type: 'string' } },   // embedding host:port
                // v2.29: find the engine instead of naming it (engine.js): the candidate ports
                // are asked in order; live, Prometheus (/api/prom/sd) and the counters follow
                // what answers. `logs` = llama-log-exporter.py's port (request counter);
                // `logs_unit` picks one unit of a static exporter (else role="chat").
                engine: {
                  type: 'object',
                  required: ['host', 'ports'],
                  properties: {
                    host: { type: 'string', pattern: '^[A-Za-z0-9.-]{1,253}$' },
                    ports: { type: 'array', minItems: 1, maxItems: 8, uniqueItems: true, items: { type: 'integer', minimum: 1, maximum: 65535 } },
                    key_env: { type: 'string', pattern: '^[A-Z][A-Z0-9_]{0,63}$' },
                    logs: { type: 'integer', minimum: 1, maximum: 65535 },
                    logs_unit: { type: 'string', pattern: '^[A-Za-z0-9@._-]{1,128}$' },
                    // v2.46: ports the node's engine USED to answer on -- only in the counter selectors (never
                    // probed), so a finished day can still be recomputed from the series it had then (m25: 9878)
                    counter_ports: { type: 'array', maxItems: 8, uniqueItems: true, items: { type: 'integer', minimum: 1, maximum: 65535 } },
                    // v2.50: the machine target whose agent reports this engine (extra.llm) -- its port is asked first,
                    // and Ollama / LM Studio / any OpenAI-compatible server are recognised too (engine.js)
                    follow: { type: 'string', pattern: '^[a-zA-Z0-9_]+$' },
                  },
                  additionalProperties: false,
                },
                // v2.29: labels Prometheus gives this node's scraped series (http_sd) -- keep
                // them as they were in a static job, or the series start over
                prom_labels: {
                  type: 'object',
                  propertyNames: { pattern: '^[a-zA-Z][a-zA-Z0-9_]{0,63}$' },
                  additionalProperties: { type: 'string', maxLength: 128, pattern: '^[^"\\\\\\n]*$' },
                },
                // v2.22: Prometheus counter selectors summed into today's totals
                counters: {
                  type: 'object',
                  properties: {
                    requests: { type: 'array', items: { type: 'string' } },
                    tokens: { type: 'array', items: { type: 'string' } },
                    embed_requests: { type: 'array', items: { type: 'string' } },
                    embed_tokens: { type: 'array', items: { type: 'string' } },
                    // v2.24: actually-computed tokens (processed prompt + generated, no
                    // cache hits) and the generated-token counter for the live t/s
                    net: { type: 'array', items: { type: 'string' } },
                    generated: { type: 'array', items: { type: 'string' } },
                  },
                  additionalProperties: false,
                },
              },
              additionalProperties: false,
            },
          },
          // v2.19: no service here is expected, not a fault -> neutral grey card.
          when_down: {
            type: 'object',
            properties: { note: { type: 'string' }, note_en: enString },
            additionalProperties: false,
          },
          // v2.19: per-metric measurement timestamps; older than max_age shows "—".
          freshness: {
            type: 'object',
            required: ['at'],
            properties: {
              max_age: { type: ['string', 'number'] },
              lookback: { type: 'string' },
              at: { type: 'object', additionalProperties: { type: 'string' } },
            },
            additionalProperties: false,
          },
        },
        additionalProperties: true,
      },
    },
  },
  additionalProperties: true,
};

// ── layout.yaml ─ presentation (§4.3) ───────────────────────────────
const gridCard = {
  type: 'object',
  required: ['type'],
  properties: {
    target: { type: 'string' },
    // v2.48.1 'unsupported' is not written by hand: it is what tolerate.js turns a card of a type this version
    // does not know into (a small grey placeholder; `unsupported_type` / `target` say what it was)
    type: { enum: ['machine', 'token', 'service', 'history', 'info', 'stack', 'table', 'nodes', 'comfy', 'vps', 'unsupported'] },
    children: { type: 'array', items: { type: 'string' } }, // B12: stack child target ids
    // v2.22: columns the card takes in the grid (default 1). 2 falls back to the whole row
    // when the screen only has one column; 'full' is always the whole row.
    span: { enum: [1, 2, 'full'] },
    // v2.23: the grid packer may widen this card to close a gap at the end of its row.
    stretch: { type: 'boolean' },
    // v2.20 nodes card: one column per inference node, in instance-port order.
    // v2.32 comfy card: one column per ComfyUI node (`node` = id in the comfyui target; no probe).
    nodes: {
      type: 'array',
      items: {
        type: 'object',
        required: ['node'],
        properties: {
          node: { type: 'string' },           // id inside the inference_nodes target
          name: { type: 'string' }, name_en: enString,
          probe: { type: 'string' },          // http target: status / latency / model
          speed: { type: 'string' },          // prometheus-backed speed target (optional)
          speed_note: { type: 'string' }, speed_note_en: enString, // why there is no speed
        },
        additionalProperties: false,
      },
    },
    direction: { enum: ['row', 'column'] }, // B12: stack layout direction (default column)
    min_row_width: { type: 'number' }, // B12-row: min px width to lay row out (else children×180)
    title: { type: 'string' },               // §12-step4: info card title (no target needed)
    title_en: enString,
    rings: { type: 'array', items: { type: 'string' } },
    // v2.27 machine card: { <item metric>: <metric> } -- the second metric is shown on that
    // cell's second line (label + value) instead of taking a cell of its own
    subs: { type: 'object', additionalProperties: { type: 'string' } },
    // v2.34 machine card: { <item metric>: <label> } -- a cell's own label where the metric's
    // (shared with its ring) says too little in a cell
    cell_labels: { type: 'object', additionalProperties: { type: 'string' } },
    cell_labels_en: { type: 'object', additionalProperties: { type: 'string' } },
    // metric-key strings (machine/service) OR {label,value,level} objects (info, §12-step4)
    items: {
      type: 'array',
      items: {
        anyOf: [
          { type: 'string' },
          {
            type: 'object',
            required: ['label', 'value'],
            // An info row's `value` is a literal sentence as often as it is a number, so
            // it takes a variant too — unlike a metric key, which is a reference.
            properties: {
              label: { type: 'string' }, label_en: enString,
              value: { type: 'string' }, value_en: enString,
              level: { type: 'string' },
            },
            additionalProperties: true,
          },
        ],
      },
    },
    header_right: { anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] }, // B13: single or combined
    header_right_en: enString,        // v2.24: English variant of a header_right template
    clickable: { type: 'string' },
    // Windows offered by this card's detail modal (default 24h/7d/30d). Keys of RANGE_SEC.
    detail_ranges: { type: 'array', minItems: 1, items: { enum: ['1h', '6h', '24h', '1d', '3d', '7d', '30d'] } },
    // §12-step2: externalized card-local labels (all optional strings)
    hint: { type: 'string' },
    hint_en: enString,
    detail_title: { type: 'string' },
    detail_title_en: enString,
    // table card: the "N rows did not fit, click for all of them" line's leading words.
    more_label: { type: 'string' },
    more_label_en: enString,
    // columns: ordered map of row-key → label. A table card may give an object
    // instead, { label, format } — format picks how a cell is rendered
    // (compact/number/text); omitted, the renderer infers it from the value.
    columns: {
      type: 'object',
      additionalProperties: {
        anyOf: [
          { type: 'string' },
          {
            type: 'object',
            required: ['label'],
            properties: {
              label: { type: 'string' }, label_en: enString,
              format: { enum: ['compact', 'number', 'text'] },
            },
            additionalProperties: true,
          },
        ],
      },
    },
    // The English column map: same keys, translated labels. An entry may be a bare string
    // (the label alone, keeping the base entry's format) or an object merged over it. A
    // per-entry `label_en` above does the same job one column at a time; this block is for
    // translating a whole card at once.
    columns_en: {
      type: 'object',
      additionalProperties: {
        anyOf: [
          { type: 'string' },
          {
            type: 'object',
            properties: { label: { type: 'string' }, format: { enum: ['compact', 'number', 'text'] } },
            additionalProperties: true,
          },
        ],
      },
    },
    // table card: the modal's column map, same shape as `columns`. Omitted, the modal
    // derives its own from whatever the rows carry — see web/renderers/table_detail.js
    // for why that derivation has a denylist rather than trusting the query.
    detail_columns: {
      type: 'object',
      additionalProperties: {
        anyOf: [
          { type: 'string' },
          {
            type: 'object',
            required: ['label'],
            properties: {
              label: { type: 'string' }, label_en: enString,
              format: { enum: ['compact', 'number', 'text'] },
            },
            additionalProperties: true,
          },
        ],
      },
    },
    detail_columns_en: {
      type: 'object',
      additionalProperties: {
        anyOf: [
          { type: 'string' },
          {
            type: 'object',
            properties: { label: { type: 'string' }, format: { enum: ['compact', 'number', 'text'] } },
            additionalProperties: true,
          },
        ],
      },
    },
    // table card: what to show instead of rows when the query returns none.
    empty_note: { type: 'string' },
    empty_note_en: enString,
    // §12-step2 patch: token card front labels { today, requests_suffix, total }
    labels: { type: 'object', additionalProperties: { type: 'string' } },
    labels_en: { type: 'object', additionalProperties: { type: 'string' } },
    // §12-step6: max class boxes on the token card front (default 3); modal shows all
    front_max: { type: 'number' },
  },
  // data-bound cards need a target; info cards may be static (no target)
  allOf: [
    { if: { properties: { type: { enum: ['machine', 'token', 'service', 'history'] } } }, then: { required: ['target'] } },
    // A table card is nothing without its target's rows and a column map to name them.
    { if: { properties: { type: { const: 'table' } } }, then: { required: ['target', 'columns'] } },
    { if: { properties: { type: { const: 'stack' } } }, then: { required: ['children', 'items'] } }, // B12; items required (B12-addendum)
    // a nodes card column is nothing without its probe target; a comfy card reads one comfyui target
    { if: { properties: { type: { const: 'nodes' } } }, then: { required: ['target'], properties: { nodes: { items: { required: ['node', 'probe'] } } } } },
    { if: { properties: { type: { const: 'comfy' } } }, then: { required: ['target', 'nodes'] } },
    // v2.48 a VPS card reads one kiwivm target
    { if: { properties: { type: { const: 'vps' } } }, then: { required: ['target'] } },
  ],
  additionalProperties: true,
};

const layoutSchema = {
  type: 'object',
  required: ['grid'],
  properties: {
    header: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        title_en: enString,
        clock: { type: 'boolean' },
      },
      additionalProperties: true,
    },
    // §12-step2: externalized global UI chrome labels (all optional strings).
    // `text_en` overlays it key by key in English mode; a key missing there falls back to
    // `text`, and a key in neither falls back to the frontend's built-in string.
    text: { type: 'object', additionalProperties: { type: 'string' } },
    text_en: { type: 'object', additionalProperties: { type: 'string' } },
    status_bar: {
      type: 'object',
      properties: { targets: { type: 'array', items: { type: 'string' } } },
      additionalProperties: true,
    },
    grid: { type: 'array', items: gridCard },
    history: {
      type: 'object',
      properties: {
        type: { type: 'string' },
        title: { type: 'string' },
        title_en: enString,
        ranges: { type: 'array', items: { type: 'string' } },
        default_range: { type: 'string' },
        selectable_targets: { type: 'array', items: { type: 'string' } },
        default: { type: 'array', items: { type: 'string' } },
      },
      additionalProperties: true,
    },
  },
  additionalProperties: true,
};

// ── theme.yaml ─ appearance, visual-only (§12-step6) ────────────────
const themeSchema = {
  type: 'object',
  properties: {
    font_family: { type: 'string' },
    subtitle: { type: 'string' },
    subtitle_en: enString,
    card_bg: { type: 'string' },
    background: {
      type: 'object',
      properties: { base0: { type: 'string' }, base1: { type: 'string' }, base2: { type: 'string' } },
      additionalProperties: true,
    },
    status: {
      type: 'object',
      properties: { ok: { type: 'string' }, warn: { type: 'string' }, danger: { type: 'string' }, cool: { type: 'string' } },
      additionalProperties: true,
    },
    accent: { type: 'object', additionalProperties: { type: 'string' } },
    roles: { type: 'object', additionalProperties: { type: 'string' } }, // B14: gpu/host/service auto-color
  },
  additionalProperties: true,
};

const validators = {
  metrics: ajv.compile(metricsSchema),
  targets: ajv.compile(targetsSchema),
  layout: ajv.compile(layoutSchema),
  theme: ajv.compile(themeSchema),
};

// One ajv error as the text every caller has always logged ("targets/targets/31/source/type must be equal to ...").
export const formatError = (kind, e) => `${kind}${e.instancePath || ''} ${e.message}` +
  (e.params && Object.keys(e.params).length ? ` (${JSON.stringify(e.params)})` : '');

/**
 * Validate one config kind.
 * @returns {{ ok: true } | { ok: false, errors: string[] }}
 */
export function validate(kind, data) {
  const r = validateDetailed(kind, data);
  return r.ok ? { ok: true } : { ok: false, errors: r.errors.map((e) => formatError(kind, e)) };
}

/** v2.48.1 the raw ajv errors (instancePath / keyword / params), for tolerate.js. */
export function validateDetailed(kind, data) {
  const v = validators[kind];
  if (!v) return { ok: false, errors: [{ instancePath: '', keyword: 'kind', message: `unknown config kind: ${kind}`, params: {} }] };
  if (v(data)) return { ok: true, errors: [] };
  // (copied: ajv reuses its errors array on the next call)
  return { ok: false, errors: (v.errors || []).map((e) => ({ ...e })) };
}

// ── cross-file referential checks (§2: catch dangling target ids) ───
export function crossValidate({ metrics, targets, layout }) {
  const errors = [];
  const metricKeys = new Set(Object.keys(metrics?.metrics || {}));
  const targetIds = new Set((targets?.targets || []).map((t) => t.id));
  // A layout item/ring may reference a key defined in ITS target's `map` even
  // without a metrics.yaml template — normalize renders it by shape ({v,max}
  // bytes-pair, {rx,tx} net, string text…). Keys in neither the registry nor the
  // target map are still rejected (keeps typo detection).
  const mapKeysByTarget = new Map((targets?.targets || []).map((t) => [t.id, new Set(Object.keys(t.map || {}))]));

  const refTarget = (id, where) => {
    if (id && !targetIds.has(id)) errors.push(`${where}: unknown target id "${id}"`);
  };
  const refMetric = (key, where, targetId) => {
    if (!key) return;
    if (metricKeys.has(key)) return;
    if (targetId && mapKeysByTarget.get(targetId)?.has(key)) return;
    errors.push(`${where}: unknown metric "${key}"`);
  };

  for (const c of layout?.grid || []) {
    // (v2.48.1: a placeholder for a card this version cannot draw references nothing it needs)
    if (c.type === 'unsupported') continue;
    refTarget(c.target, `layout.grid[type=${c.type}]`);
    (c.rings || []).forEach((m) => refMetric(m, `layout.grid[${c.target}].rings`, c.target));
    // only string items are metric keys (machine/service); info items are
    // {label,value} objects and are not metric references.
    (c.items || []).forEach((m) => { if (typeof m === 'string') refMetric(m, `layout.grid[${c.target}].items`, c.target); });
    for (const [k, m] of Object.entries(c.subs || {})) {
      refMetric(k, `layout.grid[${c.target}].subs`, c.target);
      refMetric(m, `layout.grid[${c.target}].subs.${k}`, c.target);
    }
    (c.children || []).forEach((id) => refTarget(id, `layout.grid[type=stack].children`)); // B12
    (c.nodes || []).forEach((n, i) => {
      refTarget(n.probe, `layout.grid[type=nodes].nodes[${i}].probe`);
      if (n.speed) refTarget(n.speed, `layout.grid[type=nodes].nodes[${i}].speed`);
    });
  }
  for (const id of layout?.status_bar?.targets || []) refTarget(id, 'layout.status_bar');
  for (const id of layout?.history?.selectable_targets || []) refTarget(id, 'layout.history.selectable_targets');

  return errors.length ? { ok: false, errors } : { ok: true };
}
