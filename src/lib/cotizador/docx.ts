import {
  AlignmentType,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  BorderStyle,
} from "docx";

import { MARCA, MONEDA, PRECIO_HORA, money } from "./config";
import type { Cotizacion } from "./cotizacion.functions";

export type CotizacionEditable = Cotizacion & { numero: string; fecha: string };

const lista = (items: string[]) =>
  items.filter((s) => s.trim()).map(
    (texto) =>
      new Paragraph({
        children: [new TextRun({ text: texto, font: MARCA.fuenteCuerpo, size: 20 })],
        bullet: { level: 0 },
        spacing: { after: 60 },
      }),
  );

const titulo = (texto: string) =>
  new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 280, after: 120 },
    children: [
      new TextRun({
        text: texto.toUpperCase(),
        font: MARCA.fuenteTitulo,
        bold: true,
        size: 22,
        color: MARCA.negro,
      }),
    ],
  });

const parrafo = (texto: string) =>
  new Paragraph({
    spacing: { after: 120 },
    children: [new TextRun({ text: texto, font: MARCA.fuenteCuerpo, size: 20, color: MARCA.gris })],
  });

const celda = (texto: string, opts: { bold?: boolean; fondo?: string; color?: string; right?: boolean } = {}) =>
  new TableCell({
    ...(opts.fondo ? { shading: { type: ShadingType.CLEAR, color: "auto", fill: opts.fondo } } : {}),
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    children: [
      new Paragraph({
        alignment: opts.right ? AlignmentType.RIGHT : AlignmentType.LEFT,
        children: [
          new TextRun({
            text: texto,
            font: MARCA.fuenteCuerpo,
            size: 20,
            bold: !!opts.bold,
            color: opts.color ?? MARCA.negro,
          }),
        ],
      }),
    ],
  });

async function cargarLogo(): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch("/media/netlife-business-logo.png");
    return res.ok ? await res.arrayBuffer() : null;
  } catch {
    return null;
  }
}

export async function generarDocx(c: CotizacionEditable): Promise<Blob> {
  const logo = await cargarLogo();

  const actividades = c.actividades.filter((a) => a.descripcion.trim());
  const totalHoras = actividades.reduce((s, a) => s + a.horas, 0);
  const total = Math.round(totalHoras * PRECIO_HORA * 100) / 100;

  const filasActividades = actividades.map(
    (a) =>
      new TableRow({
        children: [
          celda(a.descripcion),
          celda(String(a.horas), { right: true }),
          celda(money(PRECIO_HORA), { right: true }),
          celda(money(Math.round(a.horas * PRECIO_HORA * 100) / 100), { right: true }),
        ],
      }),
  );

  const tablaActividades = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: "CCCCCC" },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: "CCCCCC" },
      left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: "E5E5E5" },
      insideVertical: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
    },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          celda("Concepto", { bold: true, fondo: MARCA.naranja, color: MARCA.negro }),
          celda("Horas", { bold: true, fondo: MARCA.naranja, color: MARCA.negro, right: true }),
          celda(`Tarifa/hora (${MONEDA})`, { bold: true, fondo: MARCA.naranja, color: MARCA.negro, right: true }),
          celda(`Subtotal (${MONEDA})`, { bold: true, fondo: MARCA.naranja, color: MARCA.negro, right: true }),
        ],
      }),
      ...filasActividades,
      new TableRow({
        children: [
          celda("Total", { bold: true }),
          celda(String(totalHoras), { bold: true, right: true }),
          celda("", {}),
          celda(money(total), { bold: true, right: true }),
        ],
      }),
    ],
  });

  const encabezado: (Paragraph | Table)[] = [];
  if (logo) {
    encabezado.push(
      new Paragraph({
        children: [
          new ImageRun({
            type: "png",
            data: logo,
            transformation: { width: 180, height: 60 },
          }),
        ],
      }),
    );
  }

  const doc = new Document({
    creator: "Netlife Business",
    title: `Propuesta ${c.numero}`,
    styles: {
      default: { document: { run: { font: MARCA.fuenteCuerpo, size: 20, color: MARCA.negro } } },
    },
    sections: [
      {
        properties: { page: { margin: { top: 1000, bottom: 1000, left: 1100, right: 1100 } } },
        children: [
          ...encabezado,
          new Paragraph({
            spacing: { before: 240, after: 60 },
            children: [
              new TextRun({
                text: "Propuesta económica",
                font: MARCA.fuenteTitulo,
                bold: true,
                size: 40,
                color: MARCA.negro,
              }),
            ],
          }),
          new Paragraph({
            border: { bottom: { style: BorderStyle.SINGLE, size: 24, color: MARCA.naranja, space: 4 } },
            spacing: { after: 240 },
            children: [
              new TextRun({
                text: `N.º ${c.numero}  ·  ${c.fecha}`,
                font: MARCA.fuenteCuerpo,
                size: 18,
                color: MARCA.gris,
              }),
            ],
          }),

          titulo("Cliente"),
          parrafo(`Empresa: ${c.cliente.empresa || "—"}`),
          parrafo(`Contacto: ${c.cliente.contacto || "—"}`),
          parrafo(`Sector: ${c.cliente.sector || "—"}`),

          titulo("Resumen del proyecto"),
          parrafo(c.resumen || "—"),

          ...(c.requerimientos.length ? [titulo("Requerimientos"), ...lista(c.requerimientos)] : []),

          titulo("Alcance"),
          ...(c.alcance.incluye.length ? [new Paragraph({ children: [new TextRun({ text: "Incluye", bold: true, font: MARCA.fuenteCuerpo, size: 20 })] }), ...lista(c.alcance.incluye)] : []),
          ...(c.alcance.excluye.length ? [new Paragraph({ spacing: { before: 120 }, children: [new TextRun({ text: "No incluye", bold: true, font: MARCA.fuenteCuerpo, size: 20 })] }), ...lista(c.alcance.excluye)] : []),
          ...(c.alcance.supuestos.length ? [new Paragraph({ spacing: { before: 120 }, children: [new TextRun({ text: "Supuestos", bold: true, font: MARCA.fuenteCuerpo, size: 20 })] }), ...lista(c.alcance.supuestos)] : []),

          titulo("Inversión"),
          tablaActividades,
          new Paragraph({
            spacing: { before: 160 },
            children: [
              new TextRun({
                text: "Valores expresados antes de impuestos. Precios sujetos a validación del alcance final.",
                font: MARCA.fuenteCuerpo,
                size: 16,
                italics: true,
                color: MARCA.gris,
              }),
            ],
          }),
        ],
      },
    ],
  });

  return Packer.toBlob(doc);
}
