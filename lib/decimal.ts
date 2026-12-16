// Exact decimal arithmetic for money that arrives as a string.
//
// general-ledger-svc returns ledger amounts, trial-balance lines and balances
// as exact decimal strings (ZS-DATA-001 D06: binary floating point is
// prohibited for monetary values). Summing them with Number would bring the
// float error back at the last step: 0.1 + 0.2 is not 0.3, and the sum is what
// decides whether a page says the books balance. These helpers work on scaled
// BigInts instead, so a total is exactly what the service would compute.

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

/**
 * Sum exact decimal strings. Values that are not decimals are skipped and
 * counted, so a caller can say "n values could not be read" rather than
 * presenting a total that silently left them out.
 */
export function sumDecimals(values: (string | null | undefined)[]): { total: string; skipped: number } {
  const parsed: Scaled[] = [];
  let skipped = 0;
  for (const v of values) {
    if (v == null || v === "") continue;
    const p = parseDecimal(v);
    if (p) parsed.push(p);
    else skipped += 1;
  }
  const scale = Math.max(2, ...parsed.map((p) => p.scale));
  const units = parsed.reduce((acc, p) => acc + rescale(p, scale), ZERO);
  return { total: render(units, scale), skipped };
}

/** a - b, exactly. Null when either side is not a decimal. */
export function subtractDecimal(a: string, b: string): string | null {
  const pa = parseDecimal(a);
  const pb = parseDecimal(b);
  if (!pa || !pb) return null;
  const scale = Math.max(2, pa.scale, pb.scale);
  return render(rescale(pa, scale) - rescale(pb, scale), scale);
}

/** -1, 0 or 1. Null when either side is not a decimal. */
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
