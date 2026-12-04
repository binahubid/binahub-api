import { z } from "zod";
import { proposalMoney } from "./pricing";

export const documentKind = z.enum(["skp", "invoice", "bap"]);
export type DocumentKind = z.infer<typeof documentKind>;
export const documentTitles: Record<DocumentKind, string> = {
  skp: "Surat Konfirmasi Pekerjaan",
  invoice: "Invoice",
  bap: "Berita Acara Serah Terima Pekerjaan",
};
export const skpSigner = { name: "Bilal Dwi Nugraha", role: "CEO" } as const;

const shortText = z.string().trim().min(1).max(200);
const optionalText = z.string().trim().max(400);
export const legacyBapIntroduction = "Pada tanggal yang tercantum di atas, kami yang bertanda tangan di bawah ini menyatakan serah terima pekerjaan sebagai berikut.";
export const defaultInvoiceWording = "Mohon melakukan pembayaran sesuai rincian tagihan dan tanggal jatuh tempo yang tercantum. Terima kasih.";
const amount = z.number().int().positive().max(100_000_000_000_000);
const termSchema = z.object({
  name: shortText,
  amountIdr: amount,
  dueOn: z.iso.date(),
  basis: z.enum(["advance", "after_delivery"]),
}).strict();
export type PaymentTerm = z.infer<typeof termSchema>;
const itemSchema = z.object({
  description: z.string().trim().min(1).max(400),
  quantity: z.number().int().min(1).max(100000),
  unitPriceIdr: amount,
}).strict();

export const documentDraftInput = z.object({
  proposalId: z.uuid(),
  workspaceVersion: z.number().int().nonnegative(),
  revision: z.number().int().nonnegative(),
  skpRevision: z.number().int().positive().nullable(),
  kind: documentKind,
  termIndex: z.number().int().min(0).max(12),
  fields: z.object({
    title: z.string().trim().min(1).max(250),
    number: z.string().trim().min(1).max(80).regex(/^[a-z0-9][a-z0-9/._ -]*$/i),
    issuedOn: z.iso.date(),
    issuedPlace: optionalText,
    clientName: shortText,
    clientRole: optionalText,
    clientCompany: shortText,
    clientAddress: optionalText,
    senderName: shortText,
    senderRole: optionalText,
    senderDomicile: optionalText.default(""),
    senderCaption: shortText,
    clientCaption: optionalText,
    purchaseOrder: optionalText,
    paymentInstructions: z.string().trim().max(1000),
    bankName: optionalText.default(""),
    bankAccountHolder: optionalText.default(""),
    bankAccountNumber: z.string().trim().max(40).transform(value => value.replace(/[ \t]+/g, " "))
      .refine(value => value === "" || (/^\d+(?:[ -]\d+)*$/.test(value) && value.replace(/[ -]/g, "").length <= 32)).default(""),
    wording: z.string().trim().max(14000),
    terms: z.array(termSchema).max(12),
    items: z.array(itemSchema).max(12),
  }).strict(),
}).strict()
  .refine(value => value.kind === "skp"
    ? value.termIndex === 0 && value.skpRevision === null
    : value.termIndex > 0 && value.skpRevision !== null)
  .refine(value => value.kind === "invoice" || value.fields.wording.length > 0);
export type DocumentFields = z.infer<typeof documentDraftInput>["fields"];

export const documentDate = (value: string) => new Intl.DateTimeFormat("id-ID", {
  dateStyle: "long", timeZone: "UTC",
}).format(new Date(value + "T00:00:00Z"));
export const formatToday = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" }).format(new Date());

const ones = ["", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas"];
function numberWords(value: number): string {
  if (value < 12) return ones[value];
  if (value < 20) return `${ones[value - 10]} belas`;
  if (value < 100) return `${ones[Math.floor(value / 10)]} puluh ${numberWords(value % 10)}`.trim();
  if (value < 200) return `seratus ${numberWords(value - 100)}`.trim();
  if (value < 1000) return `${ones[Math.floor(value / 100)]} ratus ${numberWords(value % 100)}`.trim();
  if (value < 2000) return `seribu ${numberWords(value - 1000)}`.trim();
  const units = [[1e12, "triliun"], [1e9, "miliar"], [1e6, "juta"], [1e3, "ribu"]] as const;
  const [divisor, label] = units.find(([base]) => value >= base)!;
  return `${numberWords(Math.floor(value / divisor))} ${label} ${numberWords(value % divisor)}`.trim();
}

export function defaultDocumentWording(kind: DocumentKind, data: {
  client: string; programs: string; schedule: string; location: string; scope: string; participants: number;
}) {
  if (kind === "invoice") return "";
  if (kind === "bap") {
    return [
      `PIHAK PERTAMA telah melaksanakan pekerjaan ${data.programs} pada ${data.schedule}, berlokasi di ${data.location}, untuk ${data.participants} peserta, dan telah menyerahkan hasil pekerjaan kepada PIHAK KEDUA.`,
      data.scope,
      "PIHAK KEDUA menyetujui bahwa PIHAK PERTAMA telah menyelesaikan pekerjaan dan dapat mengajukan tagihan senilai [[NILAI]].",
      "Demikian Berita Acara ini dibuat untuk dipergunakan sebagaimana mestinya.",
    ].filter(Boolean).join("\n\n");
  }
  return [
    `Yth. ${data.client},`,
    `Menindaklanjuti diskusi kita terkait pelaksanaan kegiatan ${data.programs} pada ${data.schedule}, berlokasi di ${data.location}, berikut layanan yang akan kami berikan.`,
    `## Spesifikasi pekerjaan\n${data.scope || data.programs}\nJumlah peserta ${data.participants} orang.`,
    "## Kompensasi\nKompensasi untuk pekerjaan di atas adalah sebesar [[NILAI]].",
    "## Termin Pembayaran\n[[TERMIN]]",
    "Demikian yang dapat kami sampaikan. Surat ini merupakan kesepakatan resmi yang akan dipergunakan sebagai acuan kerja dan keperluan administrasi pembayaran. Terima kasih atas kepercayaan dan kerja samanya.",
  ].join("\n\n");
}

export function documentBankWording(kind: "skp" | "invoice", fields: DocumentFields) {
  const { bankName, bankAccountNumber, bankAccountHolder } = fields;
  if (!bankName || !bankAccountNumber || !bankAccountHolder) return "";
  if (kind === "invoice") return `${bankAccountHolder}, ${bankName} no. ${bankAccountNumber}`;
  return `Pembayaran dapat ditransfer ke rekening ${bankName} no. ${bankAccountNumber} a.n. ${bankAccountHolder}.`;
}

export function invoiceNote(value: string) {
  if (value === defaultInvoiceWording) return "";
  return value.startsWith(defaultInvoiceWording + "\n") ? value.slice(defaultInvoiceWording.length).trimStart() : value;
}

export function documentWording(kind: DocumentKind, fields: DocumentFields, total: number, term?: PaymentTerm) {
  const value = term?.amountIdr ?? total;
  const formatted = `${proposalMoney(value)} (${numberWords(value)} rupiah)`;
  const paymentTerms = fields.terms.map(item =>
    `- ${item.name} · ${proposalMoney(item.amountIdr)} · ${item.basis === "advance" ? "sebelum pelaksanaan" : "setelah pekerjaan diterima"} · jatuh tempo ${documentDate(item.dueOn)}`).join("\n");
  const bank = kind === "skp" ? documentBankWording(kind, fields) : "";
  return fields.wording.replaceAll("[[NILAI]]", () => formatted)
    .replaceAll("[[TERMIN]]", () => [paymentTerms, bank].filter(Boolean).join("\n\n"));
}

export function invoiceTerbilang(value: number) {
  return `${numberWords(value)} rupiah`;
}
