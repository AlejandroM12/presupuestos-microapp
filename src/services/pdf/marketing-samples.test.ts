import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "vitest";
import { defaultQuote, emptyItem } from "@/domain/quote/defaults";
import { quoteSchema } from "@/domain/quote/schema";
import { TEMPLATES } from "@/domain/templates";
import { DEMO_LABEL, demoDocument, demoLogo } from "./demo-fixtures";
import { renderQuotePdf } from "./render";

/**
 * Utilidad de desarrollo (no es una prueba): genera los PDF reales con los que se arman las
 * imágenes de la landing y el material de marketing. Se activa con PDF_MARKETING_DIR=<carpeta>.
 * Todos los documentos llevan datos ficticios y la leyenda de demostración.
 */
describe.runIf(process.env.PDF_MARKETING_DIR)("PDF de muestra para marketing", () => {
  it("genera los documentos reales de la landing", async () => {
    const dir = process.env.PDF_MARKETING_DIR!;
    mkdirSync(dir, { recursive: true });

    const render = async (
      file: string,
      key: Parameters<typeof demoDocument>[0],
      templateId: string,
    ) => {
      const doc = demoDocument(key);
      const meta = TEMPLATES.find((t) => t.id === templateId)!;
      doc.quote.templateId = templateId;
      doc.quote.notes = `${DEMO_LABEL}. ${doc.quote.notes}`;
      writeFileSync(
        path.join(dir, file),
        await renderQuotePdf(doc.quote, {
          templateId,
          showBrand: meta.tier === "free",
          allowCustomColor: false,
        }),
      );
    };

    // Comparación de los seis diseños con el mismo presupuesto
    for (const t of TEMPLATES) await render(`diseno-${t.id}.pdf`, "servicios-tecnicos", t.id);
    // Ejemplos por rubro
    // Con el diseño gratuito: todo lo que se muestra como ejemplo está disponible hoy.
    await render("rubro-talleres.pdf", "taller-mecanico", "minimalista");
    await render("rubro-construccion.pdf", "construccion", "minimalista");
    await render("rubro-tecnicos.pdf", "servicios-tecnicos", "minimalista");
    // Imagen principal: el diseño gratuito
    await render("hero-minimalista.pdf", "servicios-tecnicos", "minimalista");

    // Video de lanzamiento: el mismo presupuesto que se escribe en el editor (sin logo ni extras),
    // con la plantilla gratuita.
    const quote = defaultQuote();
    quote.issuer.businessName = "Clima Hogar Servicio Técnico";
    quote.customer.name = "Lucía Fernández";
    quote.title = "Reparación de aire acondicionado";
    quote.items = [
      ["Diagnóstico y visita técnica", "14500"],
      ["Carga de gas refrigerante R410A", "30400"],
      ["Mano de obra técnica (2 horas)", "32000"],
    ].map(([description, unitPrice]) => ({ ...emptyItem(), description, unitPrice }));
    writeFileSync(
      path.join(dir, "video-minimalista.pdf"),
      await renderQuotePdf(quoteSchema.parse(quote), {
        templateId: "minimalista",
        showBrand: true,
        allowCustomColor: false,
      }),
    );

    // Video v2: presupuesto más completo, con todo lo que permite el plan gratuito (logo, descripción,
    // conceptos, plazo y forma de pago). Los mismos datos se escriben en el editor (capture-editor.mjs).
    const v2 = defaultQuote();
    v2.issuer.businessName = "Clima Hogar Servicio Técnico";
    v2.issuer.logo = demoLogo("copo");
    v2.customer.name = "Lucía Fernández";
    v2.title = "Reparación de aire acondicionado split";
    v2.description =
      "Equipo que no enfría y pierde agua. Incluye diagnóstico, repuestos y limpieza completa.";
    v2.items = [
      ["Diagnóstico y visita técnica", "14500"],
      ["Carga de gas refrigerante R410A", "30400"],
      ["Capacitor de arranque (provisión y reemplazo)", "21800"],
      ["Limpieza profunda de unidad interior y exterior", "32000"],
    ].map(([description, unitPrice]) => ({ ...emptyItem(), description, unitPrice }));
    v2.deliveryTime = "Dentro de las 48 h de la aprobación";
    v2.paymentTerms = "Al finalizar el servicio (efectivo o transferencia)";
    writeFileSync(
      path.join(dir, "video-minimalista-v2.pdf"),
      await renderQuotePdf(quoteSchema.parse(v2), {
        templateId: "minimalista",
        showBrand: true,
        allowCustomColor: false,
      }),
    );
    writeFileSync(
      path.join(dir, "logo-demo.png"),
      Buffer.from(demoLogo("copo").replace(/^data:image\/png;base64,/, ""), "base64"),
    );
  }, 120_000);
});
