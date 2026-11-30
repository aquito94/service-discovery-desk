import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { FileDown, Loader2, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  COSTO_HORA_BASE,
  MARKUP_PORCENTAJE,
  PRECIO_HORA,
  money,
} from "@/lib/cotizador/config";
import { extraerCotizacion, type Cotizacion, type Documento } from "@/lib/cotizador/cotizacion.functions";
import { generarDocx, type CotizacionEditable } from "@/lib/cotizador/docx";

export const Route = createFileRoute("/interno/cotizador")({
  head: () => ({
    meta: [
      { title: "Cotizador interno · Netlife" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: CotizadorInterno,
});

async function leerArchivo(file: File): Promise<Documento> {
  const nombre = file.name;
  const ext = nombre.split(".").pop()?.toLowerCase() ?? "";

  const base64 = () =>
    new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
      r.onerror = () => reject(r.error);
      r.readAsDataURL(file);
    });

  if (ext === "pdf") {
    return { nombre, tipo: "pdf", contenido: await base64() };
  }
  const imagenes: Record<string, "image/png" | "image/jpeg" | "image/webp" | "image/gif"> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    gif: "image/gif",
  };
  if (ext in imagenes) {
    if (file.size > 5 * 1024 * 1024) throw new Error(`${nombre} supera 5 MB.`);
    return { nombre, tipo: "imagen", mime: imagenes[ext], contenido: await base64() };
  }
  if (ext === "docx") {
    const mammoth = await import("mammoth");
    const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return { nombre, tipo: "texto", contenido: value };
  }
  if (ext === "txt" || ext === "md" || ext === "csv") {
    return { nombre, tipo: "texto", contenido: await file.text() };
  }
  throw new Error(`Formato no soportado: ${nombre}. Usa PDF, DOCX, TXT, MD o imagen.`);
}

const numeroNuevo = () => {
  const d = new Date();
  const ymd = d.toISOString().slice(0, 10).replace(/-/g, "");
  return `NL-${ymd}-${Math.floor(1000 + Math.random() * 9000)}`;
};

const aLineas = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

function CotizadorInterno() {
  const [codigo, setCodigo] = useState("");
  const [archivos, setArchivos] = useState<File[]>([]);
  const [analizando, setAnalizando] = useState(false);
  const [generando, setGenerando] = useState(false);
  const [c, setC] = useState<(CotizacionEditable) | null>(null);

  const [requerimientosTxt, setRequerimientosTxt] = useState("");
  const [incluyeTxt, setIncluyeTxt] = useState("");
  const [excluyeTxt, setExcluyeTxt] = useState("");
  const [supuestosTxt, setSupuestosTxt] = useState("");

  const totalHoras = useMemo(
    () => (c?.actividades ?? []).reduce((s, a) => s + (Number.isFinite(a.horas) ? a.horas : 0), 0),
    [c],
  );
  const costo = totalHoras * COSTO_HORA_BASE;
  const precio = Math.round(totalHoras * PRECIO_HORA * 100) / 100;

  const cargarEnFormulario = (r: Cotizacion) => {
    setC({ ...r, numero: numeroNuevo(), fecha: new Date().toLocaleDateString("es-EC", { year: "numeric", month: "long", day: "numeric" }) });
    setRequerimientosTxt(r.requerimientos.join("\n"));
    setIncluyeTxt(r.alcance.incluye.join("\n"));
    setExcluyeTxt(r.alcance.excluye.join("\n"));
    setSupuestosTxt(r.alcance.supuestos.join("\n"));
  };

  const analizar = async () => {
    if (!codigo.trim()) { toast.error("Ingresa el código de acceso."); return; }
    if (archivos.length === 0) { toast.error("Sube al menos un documento."); return; }
    setAnalizando(true);
    try {
      const documentos = await Promise.all(archivos.map(leerArchivo));
      const r = await extraerCotizacion({ data: { codigoAcceso: codigo, documentos } });
      cargarEnFormulario(r);
      toast.success("Análisis listo. Revisa y ajusta antes de generar el DOCX.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No fue posible analizar los documentos.");
    } finally {
      setAnalizando(false);
    }
  };

  const descargar = async () => {
    if (!c) return;
    setGenerando(true);
    try {
      const final: CotizacionEditable = {
        ...c,
        requerimientos: aLineas(requerimientosTxt),
        alcance: {
          incluye: aLineas(incluyeTxt),
          excluye: aLineas(excluyeTxt),
          supuestos: aLineas(supuestosTxt),
        },
      };
      const blob = await generarDocx(final);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Propuesta-${c.cliente.empresa || "cliente"}-${c.numero}.docx`.replace(/\s+/g, "_");
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setGenerando(false);
    }
  };

  const setActividad = (i: number, patch: Partial<{ descripcion: string; horas: number }>) =>
    setC((prev) =>
      prev && {
        ...prev,
        actividades: prev.actividades.map((a, idx) => (idx === i ? { ...a, ...patch } : a)),
      },
    );

  const inputCls = "h-9";

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-5 py-10">
      <div>
        <p className="text-xs tracking-widest text-primary uppercase">Uso interno</p>
        <h1 className="mt-2 text-3xl font-semibold">Cotizador con análisis de documentos</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Sube los documentos del cliente. El modelo propone cliente, requerimientos, alcance y horas. Revisa antes de generar la propuesta.
        </p>
      </div>

      <Card className="space-y-4 p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Código de acceso</label>
            <Input type="password" value={codigo} onChange={(e) => setCodigo(e.target.value)} className={inputCls} />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Documentos (PDF, DOCX, TXT, MD, imágenes)</label>
            <Input
              type="file"
              multiple
              accept=".pdf,.docx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp,.gif"
              onChange={(e) => setArchivos(Array.from(e.target.files ?? []))}
              className="h-auto py-1.5"
            />
          </div>
        </div>
        <Button onClick={analizar} disabled={analizando} className="bg-[#ef7c0f] text-black hover:bg-[#ef7c0f]/90">
          {analizando ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Upload className="mr-2 size-4" />}
          {analizando ? "Analizando documentos…" : "Analizar documentos"}
        </Button>
      </Card>

      {c && (
        <>
          <Card className="space-y-4 p-6">
            <h2 className="text-sm font-semibold tracking-wide uppercase">Cliente</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              {(["empresa", "contacto", "sector"] as const).map((k) => (
                <div key={k} className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground capitalize">{k}</label>
                  <Input value={c.cliente[k]} onChange={(e) => setC({ ...c, cliente: { ...c.cliente, [k]: e.target.value } })} className={inputCls} />
                </div>
              ))}
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Resumen del proyecto</label>
              <Textarea value={c.resumen} onChange={(e) => setC({ ...c, resumen: e.target.value })} rows={3} />
            </div>
          </Card>

          <Card className="space-y-4 p-6">
            <h2 className="text-sm font-semibold tracking-wide uppercase">Requerimientos y alcance</h2>
            <p className="text-xs text-muted-foreground">Un elemento por línea.</p>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5 md:col-span-2">
                <label className="text-xs font-medium text-muted-foreground">Requerimientos</label>
                <Textarea value={requerimientosTxt} onChange={(e) => setRequerimientosTxt(e.target.value)} rows={4} />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Incluye</label>
                <Textarea value={incluyeTxt} onChange={(e) => setIncluyeTxt(e.target.value)} rows={5} />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">No incluye</label>
                <Textarea value={excluyeTxt} onChange={(e) => setExcluyeTxt(e.target.value)} rows={5} />
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <label className="text-xs font-medium text-muted-foreground">Supuestos</label>
                <Textarea value={supuestosTxt} onChange={(e) => setSupuestosTxt(e.target.value)} rows={3} />
              </div>
            </div>
          </Card>

          <Card className="space-y-4 p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold tracking-wide uppercase">Actividades y horas</h2>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setC({ ...c, actividades: [...c.actividades, { descripcion: "", horas: 1 }] })}
              >
                <Plus className="mr-1 size-4" /> Agregar
              </Button>
            </div>
            <div className="space-y-2">
              {c.actividades.map((a, i) => (
                <div key={i} className="grid grid-cols-[1fr_96px_36px] items-center gap-2">
                  <Input value={a.descripcion} onChange={(e) => setActividad(i, { descripcion: e.target.value })} placeholder="Descripción" className={inputCls} />
                  <Input
                    type="number"
                    min={0}
                    step={0.5}
                    value={a.horas}
                    onChange={(e) => setActividad(i, { horas: Number(e.target.value) })}
                    className={inputCls}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Eliminar actividad"
                    onClick={() => setC({ ...c, actividades: c.actividades.filter((_, idx) => idx !== i) })}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </div>

            <div className="grid gap-3 rounded-lg border border-border p-4 text-sm sm:grid-cols-4">
              <div>
                <p className="text-xs text-muted-foreground">Horas totales</p>
                <p className="font-semibold">{totalHoras}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Costo interno ({money(COSTO_HORA_BASE)}/h)</p>
                <p className="font-semibold">{money(costo)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Tarifa de venta (+{Math.round(MARKUP_PORCENTAJE * 100)}%)</p>
                <p className="font-semibold">{money(PRECIO_HORA)}/h</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Total propuesta</p>
                <p className="font-semibold text-[#ef7c0f]">{money(precio)}</p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              El costo interno y el margen no aparecen en el DOCX. Solo se muestra la tarifa de venta.
            </p>

            <Button onClick={descargar} disabled={generando} className="bg-[#ef7c0f] text-black hover:bg-[#ef7c0f]/90">
              <FileDown className="mr-2 size-4" />
              {generando ? "Generando…" : "Descargar propuesta (DOCX)"}
            </Button>
          </Card>
        </>
      )}
    </div>
  );
}
