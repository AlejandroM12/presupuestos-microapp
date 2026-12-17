export const siteConfig = {
  name: "AtajoLab Presupuestos",
  shortName: "Presupuestos",
  parent: "AtajoLab",
  parentUrl: "https://atajolab.com.ar",
  catalogUrl: "https://atajolab.com.ar/es/microapps/",
  url: process.env.APP_URL ?? "https://presupuestos.atajolab.com.ar",
  locale: "es-AR",
  tagline:
    "Creá presupuestos profesionales en minutos. Personalizalos con tu logo, descargalos en PDF y compartilos con tus clientes. Empezá gratis.",
} as const;
