// Reading and displaying money that arrives as an exact decimal string.
//
// general-ledger-svc returns ledger amounts, trial-balance lines and balances
// as exact decimal strings (ZS-DATA-001 D06: binary floating point is
// prohibited for monetary values). Passing them through Number would round
// them; these helpers work on scaled BigInts so a figure is shown exactly as
// the service sent it.
//
// There is deliberately no sum or subtract here. Totals, balances and whether
// books agree are the service's to state, not the browser's (ZS-API-001 §13:
// "clients do not recalculate … ledger results"; ZS-FIN-FE-DEC-001 §04:
// "exact decimal arithmetic alone does not make a frontend sum
// authoritative"). Show the total the service returned, or none.

// BigInt() calls rather than 0n literals: the project targets below ES2020.
const ZERO = BigInt(0);
const ONE = BigInt(1);
const TEN = BigInt(10);

const DECIMAL = /^([+-])?(\d+)(?:\.(\d+))?$/;

type Scaled = { units: bigint; scale: number };

/** Parse an exact decimal string. Returns null for anything that is not one. */
export function parseDecimal(value: string | null | undefined): Scaled | null {
  if (value == null) return null;
  const m = DECIMAL.exec(value.trim());
  if (!m) return null;
  const frac = m[3] ?? "";
  const units = BigInt(m[2] + frac) * (m[1] === "-" ? -ONE : ONE);
  return { units, scale: frac.length };
}

function rescale(v: Scaled, scale: number): bigint {
  return v.units * TEN ** BigInt(scale - v.scale);
}

function render(units: bigint, scale: number): string {
  const negative = units < ZERO;
  const digits = (negative ? -units : units).toString().padStart(scale + 1, "0");
  const whole = scale ? digits.slice(0, -scale) : digits;
  const frac = scale ? `.${digits.slice(-scale)}` : "";
  return `${negative ? "-" : ""}${whole}${frac}`;
}

/** -1, 0 or 1. Null when either side is not a decimal. For ordering, not for judging balances. */
export function compareDecimal(a: string, b: string): -1 | 0 | 1 | null {
  const pa = parseDecimal(a);
  const pb = parseDecimal(b);
  if (!pa || !pb) return null;
  const scale = Math.max(pa.scale, pb.scale);
  const d = rescale(pa, scale) - rescale(pb, scale);
  return d < ZERO ? -1 : d > ZERO ? 1 : 0;
}

export function isZeroDecimal(value: string): boolean {
  return parseDecimal(value)?.units === ZERO;
}

/**
 * Group digits for display without passing the value through a float.
 * Keeps at least two decimal places and every place the service sent, so a
 * figure is never shown rounded to something it is not.
 */
export function formatDecimal(value: string | null | undefined): string {
  const p = parseDecimal(value);
  if (!p) return value ?? "—";
  const scale = Math.max(2, p.scale);
  const text = render(rescale(p, scale), scale);
  const negative = text.startsWith("-");
  const [whole, frac] = (negative ? text.slice(1) : text).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${grouped}.${frac}`;
}
