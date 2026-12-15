/**
 * Conversión de unidades de medida para stock y fichas técnicas.
 *
 * Cada producto guarda su stock en su propia unidad (Product.unit). Las fichas
 * técnicas pueden expresar cada insumo en cualquier unidad compatible con la
 * del producto (por ejemplo 120 g de harina cuando el stock está en kg).
 * La familia "other" agrupa unidades no métricas (lata, botella, sobre...):
 * solo son compatibles consigo mismas.
 */

export type UnitFamily = "mass" | "volume" | "count" | "other";

type UnitInfo = {
  family: UnitFamily;
  factor: number;
  canonical: string;
};

export function normalizeUnit(unit: string | null | undefined): string {
  return String(unit ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\.+$/g, "");
}

export function unitLabel(unit: string | null | undefined): string {
  const trimmed = String(unit ?? "").trim();
  return trimmed || "u";
}

const ALIASES: Record<string, UnitInfo> = {
  // Masa (base: g)
  mg: { family: "mass", factor: 0.001, canonical: "mg" },
  g: { family: "mass", factor: 1, canonical: "g" },
  gr: { family: "mass", factor: 1, canonical: "g" },
  gramo: { family: "mass", factor: 1, canonical: "g" },
  gramos: { family: "mass", factor: 1, canonical: "g" },
  kg: { family: "mass", factor: 1000, canonical: "kg" },
  kilo: { family: "mass", factor: 1000, canonical: "kg" },
  kilos: { family: "mass", factor: 1000, canonical: "kg" },
  kilogramo: { family: "mass", factor: 1000, canonical: "kg" },
  kilogramos: { family: "mass", factor: 1000, canonical: "kg" },
  lb: { family: "mass", factor: 453.59237, canonical: "lb" },
  libra: { family: "mass", factor: 453.59237, canonical: "lb" },
  libras: { family: "mass", factor: 453.59237, canonical: "lb" },
  oz: { family: "mass", factor: 28.349523125, canonical: "oz" },
  onza: { family: "mass", factor: 28.349523125, canonical: "oz" },
  onzas: { family: "mass", factor: 28.349523125, canonical: "oz" },

  // Volumen (base: ml)
  ml: { family: "volume", factor: 1, canonical: "ml" },
  mililitro: { family: "volume", factor: 1, canonical: "ml" },
  mililitros: { family: "volume", factor: 1, canonical: "ml" },
  cl: { family: "volume", factor: 10, canonical: "cl" },
  dl: { family: "volume", factor: 100, canonical: "dl" },
  l: { family: "volume", factor: 1000, canonical: "L" },
  lt: { family: "volume", factor: 1000, canonical: "L" },
  litro: { family: "volume", factor: 1000, canonical: "L" },
  litros: { family: "volume", factor: 1000, canonical: "L" },

  // Conteo (base: u)
  u: { family: "count", factor: 1, canonical: "u" },
  ud: { family: "count", factor: 1, canonical: "u" },
  uds: { family: "count", factor: 1, canonical: "u" },
  unidad: { family: "count", factor: 1, canonical: "u" },
  unidades: { family: "count", factor: 1, canonical: "u" },
  unid: { family: "count", factor: 1, canonical: "u" },
  pieza: { family: "count", factor: 1, canonical: "u" },
  piezas: { family: "count", factor: 1, canonical: "u" },
  pz: { family: "count", factor: 1, canonical: "u" },
  porcion: { family: "count", factor: 1, canonical: "u" },
  porciones: { family: "count", factor: 1, canonical: "u" },
  docena: { family: "count", factor: 12, canonical: "docena" },
  docenas: { family: "count", factor: 12, canonical: "docena" },
  par: { family: "count", factor: 2, canonical: "par" },
  pares: { family: "count", factor: 2, canonical: "par" },
};

export function unitInfo(unit: string | null | undefined): UnitInfo {
  const key = normalizeUnit(unit) || "u";
  return (
    ALIASES[key] ?? {
      family: "other",
      factor: 1,
      canonical: key,
    }
  );
}

export function unitFamily(unit: string | null | undefined): UnitFamily {
  return unitInfo(unit).family;
}

/**
 * Devuelve el valor convertido de `from` a `to`, o null si las unidades no
 * son compatibles. Si alguna está vacía se asume la misma unidad.
 */
export function convertQuantity(
  value: number,
  from: string | null | undefined,
  to: string | null | undefined
): number | null {
  if (!Number.isFinite(value)) return null;
  const fromKey = normalizeUnit(from);
  const toKey = normalizeUnit(to);
  if (!fromKey || !toKey || fromKey === toKey) return value;

  const source = unitInfo(from);
  const target = unitInfo(to);
  if (source.family !== target.family) return null;
  if (source.family === "other") return null;
  return (value * source.factor) / target.factor;
}

export function canConvertUnits(
  from: string | null | undefined,
  to: string | null | undefined
): boolean {
  return convertQuantity(1, from, to) !== null;
}

/** Unidades sugeridas para expresar cantidades de un producto. */
export function compatibleUnits(unit: string | null | undefined): string[] {
  const info = unitInfo(unit);
  const original = String(unit ?? "").trim();
  const baseOptions =
    info.family === "mass"
      ? ["g", "kg", "mg"]
      : info.family === "volume"
        ? ["ml", "L"]
        : info.family === "count"
          ? ["u", "docena"]
          : [];
  const options = [...baseOptions];
  if (info.family === "other") {
    return [original || "u"];
  }
  if (
    original &&
    !options.some(
      (option) => normalizeUnit(option) === normalizeUnit(original)
    )
  ) {
    options.push(original);
  }
  return options;
}

export function roundQuantity(value: number, digits = 4): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/** Formatea una cantidad sin ceros sobrantes: 0.12 -> "0.12", 1 -> "1". */
export function formatQuantity(value: number, maxDigits = 4): string {
  if (!Number.isFinite(value)) return "0";
  return Number(value.toFixed(maxDigits)).toLocaleString("es-ES", {
    maximumFractionDigits: maxDigits,
  });
}

export function formatQuantityWithUnit(
  value: number,
  unit: string | null | undefined,
  maxDigits = 4
): string {
  return `${formatQuantity(value, maxDigits)} ${unitLabel(unit)}`;
}

/**
 * Describe una conversión de forma amigable para la interfaz.
 * Ej: 120 g equivalen a 0.12 kg.
 */
export function describeConversion(
  value: number,
  from: string | null | undefined,
  to: string | null | undefined
): string | null {
  const fromLabel = unitLabel(from);
  const toLabel = unitLabel(to);
  if (normalizeUnit(fromLabel) === normalizeUnit(toLabel)) return null;
  const converted = convertQuantity(value, from, to);
  if (converted === null) return null;
  return `${formatQuantity(value)} ${fromLabel} = ${formatQuantity(converted)} ${toLabel}`;
}
