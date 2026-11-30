// Parámetros comerciales del cotizador interno.
// Costo base por hora: USD 50. Precio de venta = costo × (1 + markup).
export const COSTO_HORA_BASE = 50;
export const MARKUP_PORCENTAJE = 0.3;
export const PRECIO_HORA = Math.round(COSTO_HORA_BASE * (1 + MARKUP_PORCENTAJE) * 100) / 100;
export const MONEDA = "USD";

// Tokens de marca tomados del Manual Integral MN-MKT-04 V09 (Netlife).
// Impresos (DOCX): negro de identidad, gris, naranja. Tipografía de respaldo
// para equipos sin las fuentes licenciadas (ITC Avant Garde, Chalet).
export const MARCA = {
  negro: "1D1D1B",
  gris: "4D4D4C",
  naranja: "ED7004",
  amarilloUi: "F49819",
  blanco: "FFFFFF",
  fuenteTitulo: "Century Gothic",
  fuenteCuerpo: "Arial",
} as const;

export const money = (n: number) =>
  new Intl.NumberFormat("es-EC", { style: "currency", currency: MONEDA }).format(n);
