import { INCLUDED_SIGNATURE_PARTICIPANTS } from "./signature-pricing";

// V7 replaces the learning content of these three programs. Localize that revision as a whole.
const revisedEnglishCopy: Record<string, Record<string, string | string[]>> = {
  "SS-04": {
    summary: "Communicate clearly. Influence effectively.",
    tagline: "Communicate clearly. Influence effectively.",
    learningObjectives: [
      "Organize messages clearly and logically for the audience.",
      "Use active listening and clarification to build shared understanding.",
      "Present confidently using effective verbal, nonverbal, and visual techniques.",
      "Build understanding and support for ideas through audience-centered communication.",
      "Demonstrate professional presence suited to the audience and setting.",
      "Practice respectful assertiveness, respect for differences, and professional conduct in simulations.",
    ],
    contentOutline: [
      "Communication fundamentals and message clarity", "Interpersonal communication and active listening",
      "Presentation structure, delivery, and presence", "Public speaking and handling questions",
      "Influence through audience needs and message design", "Professional presence, workplace norms, and respectful assertiveness",
    ],
    outputs: [
      "Clearer messages and presentations.", "Improved presentation and communication techniques.",
      "A personal communication commitment and practice feedback on assertiveness, respect, and conduct.",
    ],
  },
  "SS-31": {
    learningObjectives: [
      "Identify risks that could impede objectives.", "Assess risk likelihood and impact.", "Prioritize risks.",
      "Set mitigation actions, risk owners, and contingency plans.",
      "Decide when to accept, mitigate, or escalate a risk.",
      "Make decisions under uncertainty by weighing benefits, risk tolerance, safeguards, and contingencies.",
    ],
    contentOutline: [
      "Risk identification", "Likelihood and impact", "Risk appetite and tolerance",
      "Risk registers", "Mitigation and contingencies", "Risk indicators", "Monitoring and escalation",
      "Risk Management and Risk Taking", "Decision simulations and controlled trials",
    ],
    outputs: ["A risk register, a risk-priority map, a mitigation plan with owners, and scenario decisions with safeguards and contingencies."],
  },
  "SS-32": {
    learningObjectives: [
      "Identify one or two learning priorities from role demands, performance goals, reflection, and feedback.",
      "Choose learning topics based on impact, urgency, relevance, and feasibility, and set testable learning goals.",
      "Choose suitable learning methods and assess the credibility and usefulness of sources.",
      "Plan a measurable workplace experiment with feedback, evidence, and periodic reflection.",
      "Build a 90-day IDP with priorities, actions, evidence, support, and 30/60/90-day checkpoints.",
    ],
    contentOutline: [
      "Learning diagnosis using behavior evidence, feedback, and role demands.",
      "Learning Priority Matrix and selection of one or two priorities.",
      "Learning design, credible sources, and methods.",
      "Applied learning, stretch assignments, shadowing, peer learning, and mentoring.",
      "Workplace experiments, reflection, evidence, and feedback.",
      "IDP clinic, peer review, supervisor support, and 30/60/90-day checkpoints.",
    ],
    outputs: [
      "A Learning Priority Canvas with one or two priorities and their rationale.",
      "A completed 90-day Individual Development Plan with evidence and review checkpoints.",
      "A ready-to-start workplace experiment and feedback schedule.",
    ],
  },
};

export function signatureCatalogLocaleCopy(
  code: string, metadata: Record<string, unknown>, locale: "id" | "en",
) {
  const record = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return {
    ...record(record(metadata.localized)[locale]),
    ...record(record(metadata.publicCatalog)[locale]),
    ...(locale === "en" && metadata.publicCatalogContentVersion === "7.0-SS32" ? revisedEnglishCopy[code] : undefined),
  };
}

export type PublicCatalogModuleRow = {
  id: string;
  product_id: string;
  module_code: string;
  slug: string;
  name: string;
  description: string | null;
  standard_scope: string | null;
  deliverables: string | null;
  out_of_scope: string | null;
  duration_label: string | null;
  featured: boolean;
  display_order: number;
  catalog_version: string;
  metadata?: unknown;
};

export type PublicCatalogProductRow = {
  id: string;
  product_key: string;
  slug: string;
  name: string;
  objective: string | null;
  short_description: string | null;
  public_description: string | null;
  cover_image_url: string | null;
  featured: boolean;
  display_order: number;
};

export function buildPublicCatalog(
  products: PublicCatalogProductRow[],
  modules: PublicCatalogModuleRow[],
  locale: "id" | "en" = "id",
) {
  const englishCategories: Record<string, { name: string; description: string }> = {
    "signature-self": { name: "Self Transformation", description: "Individual and leadership development solutions." },
    "signature-team": { name: "Team Transformation", description: "Solutions for collaboration, trust, and team effectiveness." },
    "signature-organization": { name: "Organization Transformation", description: "Solutions for organizational capability and change." },
    "signature-specialized": { name: "Specialized Solutions", description: "Development journeys for specific needs." },
  };
  const localizedModule = (module: PublicCatalogModuleRow) => {
    const metadata = module.metadata && typeof module.metadata === "object" && !Array.isArray(module.metadata)
      ? module.metadata as Record<string, unknown> : {};
    const source = metadata.publicCatalog ?? metadata.localized;
    const localized = source && typeof source === "object" && !Array.isArray(source)
      ? source as Record<string, unknown> : {};
    const copy = signatureCatalogLocaleCopy(module.module_code, metadata, locale);
    const details = (key: string) => Array.isArray(copy[key])
      ? (copy[key] as unknown[]).filter((value): value is string => typeof value === "string")
      : [];
    const field = (key: string) => typeof copy[key] === "string" ? copy[key] as string : null;
    const teamBuilding = module.module_code === "SS-11";
    return {
      // CEO solution titles remain English in both locales; localize body only.
      name: field("name") && metadata.publicCatalog ? field("name") : (localized.en && typeof localized.en === "object" && !Array.isArray(localized.en)
        && typeof (localized.en as Record<string, unknown>).name === "string"
        ? (localized.en as Record<string, string>).name : null) || module.name,
      description: field("summary") || module.description,
      tagline: field("tagline"),
      learningObjectives: details("learningObjectives"),
      contentOutline: details("contentOutline"),
      outputs: details("outputs"),
      bestFor: field("bestFor"),
      engagementFormat: field("engagementFormat"),
      duration: field("duration") || module.duration_label,
      capacity: teamBuilding
        ? locale === "en"
          ? `Base scope covers up to ${INCLUDED_SIGNATURE_PARTICIPANTS} participants. Larger groups can be accommodated.`
          : `Cakupan dasar hingga ${INCLUDED_SIGNATURE_PARTICIPANTS} peserta. Jumlah peserta bisa ditambah.`
        : field("capacity"),
      serviceBrand: field("serviceBrand"),
      coreCompetencies: details("coreCompetencies"),
      secondaryCompetencies: details("secondaryCompetencies"),
      specialProgram: copy.specialProgram === true,
      catalogContentVersion: typeof metadata.publicCatalogContentVersion === "string" ? metadata.publicCatalogContentVersion : null,
      notes: teamBuilding
        ? locale === "en"
          ? "Activities are designed around the team’s goals and the way they work together."
          : "Aktivitas dirancang sesuai tujuan tim dan cara mereka bekerja bersama."
        : field("notes"),
    };
  };
  const modulesByProduct = new Map<string, PublicCatalogModuleRow[]>();
  for (const catalogModule of modules) {
    const current = modulesByProduct.get(catalogModule.product_id) || [];
    current.push(catalogModule);
    modulesByProduct.set(catalogModule.product_id, current);
  }

  return products
    .map((product) => ({
      key: product.product_key,
      slug: product.slug,
      name: englishCategories[product.product_key]?.name || product.name,
      objective: product.objective,
      shortDescription: product.short_description,
      description: locale === "en" ? englishCategories[product.product_key]?.description || product.public_description : product.public_description,
      coverImageUrl: product.cover_image_url,
      featured: product.featured,
      modules: (modulesByProduct.get(product.id) || []).map((catalogModule) => {
        const content = localizedModule(catalogModule);
        return {
          id: catalogModule.id,
          code: catalogModule.module_code,
          slug: catalogModule.slug,
          ...content,
          standardScope: content.contentOutline.join("\n") || catalogModule.standard_scope,
          deliverables: content.outputs.join("\n") || catalogModule.deliverables,
          outOfScope: catalogModule.out_of_scope,
          durationLabel: catalogModule.duration_label,
          featured: catalogModule.featured,
          catalogVersion: catalogModule.catalog_version,
        };
      }),
    }))
    .filter((product) => product.modules.length > 0);
}
