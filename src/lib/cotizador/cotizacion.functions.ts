import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

// Extracción de datos de cotización con un LLM vía API de Anthropic.
// Requiere en el entorno de despliegue: ANTHROPIC_API_KEY e INTERNAL_ACCESS_CODE.
// Opcional: COTIZADOR_MODEL (por defecto claude-sonnet-5-5).

const MODEL_DEFAULT = "claude-sonnet-5-5";
const MAX_TOTAL_BYTES = 4 * 1024 * 1024; // límite práctico del body de una función serverless

const documentoSchema = z.object({
  nombre: z.string().min(1).max(200),
  tipo: z.enum(["texto", "pdf", "imagen"]),
  mime: z.enum(["image/png", "image/jpeg", "image/webp", "image/gif"]).optional(),
  contenido: z.string().min(1), // texto plano, o base64 si tipo = pdf/imagen
});

const entradaSchema = z.object({
  codigoAcceso: z.string().min(1).max(200),
  documentos: z.array(documentoSchema).min(1).max(10),
});

export const cotizacionSchema = z.object({
  cliente: z.object({
    empresa: z.string(),
    contacto: z.string(),
    sector: z.string(),
  }),
  resumen: z.string(),
  requerimientos: z.array(z.string()),
  alcance: z.object({
    incluye: z.array(z.string()),
    excluye: z.array(z.string()),
    supuestos: z.array(z.string()),
  }),
  actividades: z.array(
    z.object({
      descripcion: z.string(),
      horas: z.number().min(0).max(10000),
    }),
  ),
});

export type Cotizacion = z.infer<typeof cotizacionSchema>;

const SYSTEM = `Eres un analista de preventa de Netlife Business. A partir de documentos del cliente (propuestas, correos, requerimientos, alcances, estimaciones), extrae la información para elaborar una cotización.

Reglas:
- Responde SOLO con un objeto JSON válido, sin texto adicional ni bloques de código.
- No inventes datos. Si un dato no aparece en los documentos, usa "" (texto) o [] (listas).
- "horas" son horas hombre estimadas para cada actividad. Si el documento da horas, úsalas. Si no, estima de forma conservadora y marca el supuesto en "supuestos".
- Cada actividad debe ser una tarea concreta y entregable, no una categoría genérica.
- Escribe en español neutro y formal.

Formato exacto:
{
  "cliente": { "empresa": "", "contacto": "", "sector": "" },
  "resumen": "Resumen del proyecto en 2-3 frases",
  "requerimientos": ["..."],
  "alcance": { "incluye": ["..."], "excluye": ["..."], "supuestos": ["..."] },
  "actividades": [ { "descripcion": "...", "horas": 0 } ]
}`;

function extraerJson(texto: string): unknown {
  const inicio = texto.indexOf("{");
  const fin = texto.lastIndexOf("}");
  if (inicio === -1 || fin === -1) throw new Error("La respuesta del modelo no contiene JSON.");
  return JSON.parse(texto.slice(inicio, fin + 1));
}

export const extraerCotizacion = createServerFn({ method: "POST" })
  .inputValidator((data) => entradaSchema.parse(data))
  .handler(async ({ data }) => {
    const codigoEsperado = process.env["INTERNAL_ACCESS_CODE"];
    const apiKey = process.env["ANTHROPIC_API_KEY"];
    if (!codigoEsperado || !apiKey) {
      throw new Error("El cotizador no está configurado en el servidor.");
    }
    if (data.codigoAcceso !== codigoEsperado) {
      throw new Error("Código de acceso incorrecto.");
    }

    const totalBytes = data.documentos.reduce((s, d) => s + d.contenido.length, 0);
    if (totalBytes > MAX_TOTAL_BYTES) {
      throw new Error("Los documentos superan el límite de 4 MB. Sube menos archivos.");
    }

    const contenido: unknown[] = data.documentos.map((d) => {
      if (d.tipo === "pdf") {
        return {
          type: "document",
          title: d.nombre,
          source: { type: "base64", media_type: "application/pdf", data: d.contenido },
        };
      }
      if (d.tipo === "imagen") {
        return {
          type: "image",
          source: { type: "base64", media_type: d.mime ?? "image/png", data: d.contenido },
        };
      }
      return { type: "text", text: `--- Documento: ${d.nombre} ---\n${d.contenido}` };
    });
    contenido.push({
      type: "text",
      text: "Extrae la información de cotización de los documentos anteriores y responde solo con el JSON indicado.",
    });

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: process.env["COTIZADOR_MODEL"] || MODEL_DEFAULT,
        max_tokens: 4096,
        system: SYSTEM,
        messages: [{ role: "user", content: contenido }],
      }),
    });

    if (!res.ok) {
      console.error(`Anthropic API error [${res.status}]: ${await res.text()}`);
      throw new Error("El servicio de análisis no respondió. Intenta de nuevo.");
    }

    const payload = (await res.json()) as { content?: { type: string; text?: string }[] };
    const texto = (payload.content ?? [])
      .filter((b) => b.type === "text")
      .map((b) => b.text ?? "")
      .join("");

    const parsed = cotizacionSchema.safeParse(extraerJson(texto));
    if (!parsed.success) {
      console.error("Cotización con formato inválido", parsed.error.flatten());
      throw new Error("No fue posible interpretar los documentos. Revisa los archivos e intenta de nuevo.");
    }
    return parsed.data;
  });

export type Documento = z.infer<typeof documentoSchema>;
