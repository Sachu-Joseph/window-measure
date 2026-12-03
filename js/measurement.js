export const WINDOW_TYPES = ["Sliding", "Casement", "Fixed", "Ventilator"];
export const MAX_DIMENSION_MM = 10_000;
const SQ_METRES_PER_SQ_FOOT = 0.09290304;

export function parseDimension(value, label) {
  const text = String(value ?? "").trim();
  if (!text) throw new Error(`${label} is required.`);
  if (!/^\d+$/.test(text)) throw new Error(`${label} must be a whole number in millimetres.`);
  const number = Number(text);
  if (!Number.isSafeInteger(number) || number < 1) throw new Error(`${label} must be greater than zero.`);
  if (number > MAX_DIMENSION_MM) throw new Error(`${label} cannot exceed ${MAX_DIMENSION_MM.toLocaleString()} mm.`);
  return number;
}

export function calculateMeasurement(width, height) {
  const widthMm = parseDimension(width, "Width");
  const heightMm = parseDimension(height, "Height");
  const areaMm2 = widthMm * heightMm;
  const areaM2 = areaMm2 / 1_000_000;
  return {
    widthMm,
    heightMm,
    areaMm2,
    areaM2,
    areaFt2: areaM2 / SQ_METRES_PER_SQ_FOOT
  };
}

export function formatNumber(number, maximumFractionDigits = 2) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits }).format(number);
}

export function formatArea(value, unit) {
  return `${formatNumber(value, unit === "ft²" ? 2 : 2)} ${unit}`;
}

export function formatProjectDate(date) {
  if (!date) return "No date";
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat(undefined, { day: "2-digit", month: "short", year: "numeric" }).format(parsed);
}

export function makeDiagram(widthMm, heightMm) {
  const maxWidth = 210;
  const maxHeight = 142;
  const scale = Math.min(maxWidth / widthMm, maxHeight / heightMm);
  const width = Math.max(1, widthMm * scale);
  const height = Math.max(1, heightMm * scale);
  return `<div class="diagram-wrap" role="img" aria-label="Window diagram, ${formatNumber(widthMm, 0)} millimetres wide by ${formatNumber(heightMm, 0)} millimetres high">
    <div class="diagram-frame" style="width:${width}px;height:${height}px">
      <span class="diagram-label width">${formatNumber(widthMm, 0)} mm</span>
      <span class="diagram-label height">${formatNumber(heightMm, 0)} mm</span>
    </div>
  </div>`;
}
