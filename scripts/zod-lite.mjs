// A small stand-in for zod, for the canvas bundle only (scripts/build.mjs maps "zod/*" here for code
// bundled into dist/canvas.html). The MCP SDK and the MCP Apps client use zod to tell JSON-RPC
// messages apart and to check what a host sends; that needs objects (stripped, loose or strict),
// literals, unions, arrays, records, optional and default values, and little else. This keeps those
// meanings (zod 4's) in about 3 KB instead of 37 KB. It never builds JSON Schema (the canvas does not).
const ok = (value) => ({ ok: true, value });
const bad = (message, path = []) => ({ ok: false, issues: [{ message, path }] });
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export class ZodError extends Error {
  constructor(issues) {
    super(JSON.stringify(issues));
    this.name = "ZodError";
    this.issues = issues;
  }
}

function schema(def, run) {
  const s = {
    _zod: { def, run },
    _def: def,
    safeParse(v) {
      const r = run(v);
      return r.ok ? { success: true, data: r.value } : { success: false, error: new ZodError(r.issues) };
    },
    parse(v) {
      const r = s.safeParse(v);
      if (!r.success) throw r.error;
      return r.data;
    },
    async safeParseAsync(v) {
      return s.safeParse(v);
    },
    async parseAsync(v) {
      return s.parse(v);
    },
    optional: () => optional(s),
    nullable: () => schema({ type: "nullable", innerType: s }, (v) => (v === null ? ok(v) : run(v))),
    nullish: () => optional(s.nullable()),
    default: (d) =>
      schema({ type: "default", innerType: s }, (v) => (v === undefined ? ok(typeof d === "function" ? d() : d) : run(v))),
    describe: () => s,
    meta: () => s,
    refine: (fn, msg) => schema(def, (v) => {
      const r = run(v);
      return r.ok && !fn(r.value) ? bad(typeof msg === "string" ? msg : "Invalid input") : r;
    }),
    superRefine: () => s,
    transform: (fn) => schema(def, (v) => {
      const r = run(v);
      return r.ok ? ok(fn(r.value)) : r;
    }),
    array: () => array(s),
    or: (o) => union([s, o]),
    and: (o) => intersection(s, o),
    int: () => s.refine(Number.isInteger),
    min: (n) => s.refine((v) => (typeof v === "number" ? v : v.length) >= n),
    max: (n) => s.refine((v) => (typeof v === "number" ? v : v.length) <= n),
    nonnegative: () => s.refine((v) => v >= 0),
    positive: () => s.refine((v) => v > 0),
    url: () => s,
    startsWith: (p) => s.refine((v) => v.startsWith(p)),
  };
  return s;
}

const prim = (type, test) => () => schema({ type }, (v) => (test(v) ? ok(v) : bad(`Expected ${type}`)));
export const string = prim("string", (v) => typeof v === "string");
export const number = prim("number", (v) => typeof v === "number" && !Number.isNaN(v));
export const boolean = prim("boolean", (v) => typeof v === "boolean");
export const bigint = prim("bigint", (v) => typeof v === "bigint");
const _null = prim("null", (v) => v === null);
const _undefined = prim("undefined", (v) => v === undefined);
export { _null as null, _undefined as undefined };
export const unknown = prim("unknown", () => true);
export const any = prim("any", () => true);
export const never = prim("never", () => false);
export const custom = (fn) => schema({ type: "custom" }, (v) => (!fn || fn(v) ? ok(v) : bad("Invalid input")));
export const iso = { datetime: () => string(), date: () => string(), time: () => string() };

export function literal(value) {
  const values = Array.isArray(value) ? value : [value];
  const s = schema({ type: "literal", values, value: values[0] }, (v) => (values.includes(v) ? ok(v) : bad(`Expected ${JSON.stringify(values[0])}`)));
  s.value = values[0];
  return s;
}

function _enum(values) {
  const list = Array.isArray(values) ? values : Object.values(values);
  const s = schema({ type: "enum", values: list }, (v) => (list.includes(v) ? ok(v) : bad("Invalid option")));
  s.options = list;
  return s;
}
export { _enum as enum };

export function optional(inner) {
  return schema({ type: "optional", innerType: inner }, (v) => (v === undefined ? ok(v) : inner._zod.run(v)));
}

export function array(el) {
  return schema({ type: "array", element: el }, (v) => {
    if (!Array.isArray(v)) return bad("Expected array");
    const out = [];
    for (let i = 0; i < v.length; i++) {
      const r = el._zod.run(v[i]);
      if (!r.ok) return bad(r.issues[0].message, [i, ...r.issues[0].path]);
      out.push(r.value);
    }
    return ok(out);
  });
}

export function record(keyOrValue, value) {
  const val = value ?? keyOrValue;
  return schema({ type: "record" }, (v) => {
    if (!isObj(v)) return bad("Expected object");
    const out = {};
    for (const k of Object.keys(v)) {
      const r = val._zod.run(v[k]);
      if (!r.ok) return bad(r.issues[0].message, [k, ...r.issues[0].path]);
      out[k] = r.value;
    }
    return ok(out);
  });
}

export function union(options) {
  const s = schema({ type: "union", options }, (v) => {
    let first = null;
    for (const o of options) {
      const r = o._zod.run(v);
      if (r.ok) return r;
      first ??= r;
    }
    return first ?? bad("No option");
  });
  s.options = options;
  return s;
}
export const discriminatedUnion = (_key, options) => union(options);

export function intersection(a, b) {
  return schema({ type: "intersection" }, (v) => {
    const ra = a._zod.run(v);
    if (!ra.ok) return ra;
    const rb = b._zod.run(v);
    if (!rb.ok) return rb;
    return ok(isObj(ra.value) && isObj(rb.value) ? { ...ra.value, ...rb.value } : rb.value);
  });
}

export const preprocess = (fn, inner) => schema({ type: "pipe" }, (v) => inner._zod.run(fn(v)));

/** mode: "strip" (zod's default: unknown keys dropped), "loose" (kept), "strict" (refused), or a schema (catchall). */
export function object(shape, mode = "strip") {
  const s = schema({ type: "object", shape }, (v) => {
    if (!isObj(v)) return bad("Expected object");
    const out = {};
    for (const k in shape) {
      const r = shape[k]._zod.run(v[k]);
      if (!r.ok) return bad(r.issues[0].message, [k, ...r.issues[0].path]);
      if (r.value !== undefined || k in v) out[k] = r.value;
    }
    for (const k of Object.keys(v)) {
      if (k in shape) continue;
      if (mode === "strict") return bad(`Unrecognized key: "${k}"`);
      if (mode === "loose") out[k] = v[k];
      else if (typeof mode === "object") {
        const r = mode._zod.run(v[k]);
        if (!r.ok) return bad(r.issues[0].message, [k, ...r.issues[0].path]);
        out[k] = r.value;
      }
    }
    return ok(out);
  });
  s.shape = shape;
  s.extend = (more) => object({ ...shape, ...more }, mode);
  s.merge = (o) => object({ ...shape, ...o.shape }, mode);
  s.strict = () => object(shape, "strict");
  s.loose = s.passthrough = () => object(shape, "loose");
  s.strip = () => object(shape, "strip");
  s.catchall = (c) => object(shape, c);
  s.partial = () => object(Object.fromEntries(Object.entries(shape).map(([k, v]) => [k, optional(v)])), mode);
  s.pick = (keys) => object(Object.fromEntries(Object.keys(keys).map((k) => [k, shape[k]])), mode);
  s.omit = (keys) => object(Object.fromEntries(Object.entries(shape).filter(([k]) => !keys[k])), mode);
  return s;
}
export const looseObject = (shape) => object(shape, "loose");
export const strictObject = (shape) => object(shape, "strict");

export const safeParse = (s, v) => s.safeParse(v);
export const safeParseAsync = async (s, v) => s.safeParse(v);
export const parse = (s, v) => s.parse(v);
export const config = () => ({});
export const toJSONSchema = () => ({});

export const z = {
  string, number, boolean, bigint, null: _null, undefined: _undefined, unknown, any, never, custom, iso, literal,
  enum: _enum, optional, array, record, union, discriminatedUnion, intersection, preprocess, object, looseObject,
  strictObject, safeParse, safeParseAsync, parse, config, toJSONSchema, ZodError,
};
export default z;
