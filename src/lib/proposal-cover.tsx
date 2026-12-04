import React from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Font, Image as PDFImage, Circle, Defs, Line, LinearGradient, Link, Page, Path, Rect, Stop, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";

import { PDFBrand } from "./pdf-brand";

export const proposalFont = "Plus Jakarta Sans";
const fonts = path.join(process.cwd(), "public/fonts");
Font.register({
  family: proposalFont,
  fonts: [
    { src: path.join(fonts, "PlusJakartaSans-Regular.ttf"), fontWeight: 400 },
    { src: path.join(fonts, "PlusJakartaSans-SemiBold.ttf"), fontWeight: 600 },
    { src: path.join(fonts, "PlusJakartaSans-Bold.ttf"), fontWeight: 700 },
  ],
});

const artwork = {
  data: readFileSync(path.join(process.cwd(), "public/brand/proposal-cover-diagonal.jpg")),
  format: "jpg" as const,
};

const styles = StyleSheet.create({
  page: { fontFamily: proposalFont, color: "#122843", backgroundColor: "#FFFFFF" },
  artwork: { width: "100%", height: 841.89 },
  brand: { position: "absolute", top: 43, left: 410, width: 148, height: 49, paddingTop: 6, paddingLeft: 11, backgroundColor: "#FFFFFF" },
  month: { position: "absolute", left: 61, top: 117, fontSize: 10, color: "#DFE9F5", fontWeight: 700, letterSpacing: 1.65 },
  year: { position: "absolute", left: 60, top: 132, fontSize: 39, color: "#FFFFFF", fontWeight: 700, letterSpacing: -1.2 },
  heading: { position: "absolute", left: 48, width: 248, top: 276, color: "#FFFFFF" },
  primary: { fontWeight: 700, letterSpacing: -1.3 },
  secondary: { fontSize: 29, fontWeight: 600, letterSpacing: -.55, marginTop: 1 },
  description: { color: "#DFE9F5", width: 220, fontSize: 11.5, marginTop: 8, maxLines: 2, textOverflow: "ellipsis" },
  recipient: { position: "absolute", left: 48, top: 539, width: 490 },
  label: { fontSize: 9.2, color: "#41628B", fontWeight: 700, letterSpacing: 1.35, marginBottom: 8 },
  client: { fontSize: 23.6, fontWeight: 700, letterSpacing: -.6 },
  detail: { fontSize: 11, color: "#425976", marginTop: 2, maxLines: 1, textOverflow: "ellipsis" },
  sender: { position: "absolute", left: 48, top: 632, width: 490 },
  senderName: { fontSize: 15, fontWeight: 700, maxLines: 1, textOverflow: "ellipsis" },
  status: { fontSize: 9.5, fontWeight: 700, color: "#754515", marginTop: 6, maxLines: 1, textOverflow: "ellipsis" },
  meta: { position: "absolute", top: 716, left: 48, right: 48, flexDirection: "row", gap: 28, color: "#425976", fontSize: 9.3, fontWeight: 600 },
  footer: { position: "absolute", top: 786, left: 48, right: 48, flexDirection: "row", justifyContent: "space-between", color: "#0D2B55", fontSize: 9.6, fontWeight: 600 },
  web: { color: "#0D2B55", fontWeight: 700, textDecoration: "none" },
});

type Props = {
  title: readonly [string, ...string[]];
  client: string;
  issuedAt: string;
  locale?: "id" | "en";
  description?: string;
  contact?: string;
  sender?: string;
  senderRole?: string;
  reference?: string;
  status?: string;
  titleSizes?: { primary: number; secondary: number };
};

export function ProposalCoverPage({
  title: [headline, ...secondary], client, issuedAt, locale = "id",
  description, contact, sender = "BinaHub", senderRole, reference, status, titleSizes,
}: Props) {
  const lang = locale === "en" ? "en-US" : "id-ID";
  const timezone = { timeZone: "Asia/Jakarta" };
  const date = new Date(issuedAt);
  const month = new Intl.DateTimeFormat(lang, { ...timezone, month: "long" }).format(date);
  const year = new Intl.DateTimeFormat(lang, { ...timezone, year: "numeric" }).format(date);
  const fullDate = new Intl.DateTimeFormat(lang, { ...timezone, dateStyle: "long" }).format(date);
  const primarySize = titleSizes?.primary ?? (headline.length > 14 ? 28 : headline.length > 10 ? 35 : 56);

  return (
    <Page size="A4" style={styles.page} wrap={false}>
      <PDFImage src={artwork} style={styles.artwork} />
      <View style={styles.brand}><PDFBrand /></View>
      <Text style={styles.month}>{month.toLocaleUpperCase(lang)}</Text>
      <Text style={styles.year}>{year}</Text>
      <View style={styles.heading}>
        <Text style={[styles.primary, { fontSize: primarySize }]}>{headline}</Text>
        {secondary.map(line => <Text key={line} style={[styles.secondary, { fontSize: titleSizes?.secondary ?? (line.length > 14 ? 25 : 29) }]}>{line}</Text>)}
        {description && <Text style={styles.description}>{description}</Text>}
      </View>
      <View style={styles.recipient}>
        <Text style={styles.label}>{locale === "en" ? "PREPARED FOR" : "DISIAPKAN UNTUK"}</Text>
        <Text style={[styles.client, { fontSize: client.length > 55 ? 17 : 23.6, maxLines: 2, textOverflow: "ellipsis" }]}>{client}</Text>
        {contact && <Text style={styles.detail}>{contact}</Text>}
      </View>
      <View style={styles.sender}>
        <Text style={styles.label}>{locale === "en" ? "PREPARED BY" : "DISUSUN OLEH"}</Text>
        <Text style={styles.senderName}>{sender}</Text>
        {senderRole && <Text style={styles.detail}>{senderRole}</Text>}
        {status && <Text style={styles.status}>{status}</Text>}
      </View>
      <View style={styles.meta}>
        <Text>{fullDate}</Text>
        {reference && <Text>{reference}</Text>}
      </View>
      <View style={styles.footer}>
        <Text>People. Learning. Elevated.</Text>
        <Link style={styles.web} src="https://binahub.id/">binahub.id</Link>
      </View>
    </Page>
  );
}

export const presentationPage: [number, number] = [960, 540];


const reportThemes = {
  diagnosis: { ink: "#11284B", night: "#10284F", mid: "#2454A1", light: "#90C5F6", tint: "#E6F0FD" },
  peta: { ink: "#154A45", night: "#123D3C", mid: "#357C73", light: "#A8DBBE", tint: "#E7F3EB" },
  tbos: { ink: "#292C49", night: "#262B4B", mid: "#4E5490", light: "#B6BCF8", tint: "#ECEFFD" },
} as const;

type EditorialProps = Omit<Props, "titleSizes"> & {
  variant: keyof typeof reportThemes | "solution" | "delivery";
};

function ReportCoverArt({ variant }: { variant: keyof typeof reportThemes }) {
  const theme = reportThemes[variant];
  return <Svg width="100%" height="100%" viewBox="0 0 500 253" preserveAspectRatio="none">
    <Defs>
      <LinearGradient id="report-field" x1="0%" y1="100%" x2="100%" y2="0%">
        <Stop offset="0%" stopColor={theme.night} />
        <Stop offset="62%" stopColor={theme.mid} />
        <Stop offset="100%" stopColor={theme.light} />
      </LinearGradient>
      <LinearGradient id="report-ribbon" x1="0%" y1="100%" x2="100%" y2="0%">
        <Stop offset="0%" stopColor={theme.mid} />
        <Stop offset="100%" stopColor="#E6F2FF" />
      </LinearGradient>
    </Defs>
    <Rect x={0} y={0} width={500} height={253} fill="url(#report-field)" />
    {Array.from({ length: 12 }, (_, i) => <Line key={i} x1={i * 46} x2={i * 46} y1={0} y2={253} stroke="#FFFFFF" strokeOpacity={0.12} strokeWidth={0.45} />)}
    {Array.from({ length: 7 }, (_, i) => <Line key={i} x1={0} x2={500} y1={i * 42} y2={i * 42} stroke="#FFFFFF" strokeOpacity={0.12} strokeWidth={0.45} />)}
    {variant === "diagnosis" && <>
      <Path d="M0 218 C100 260 155 194 225 134 C287 82 344 129 373 79 C406 24 456 56 500 0 L500 253 L0 253Z" fill={theme.night} fillOpacity={0.62} />
      <Path d="M0 242 C102 262 160 220 225 164 C295 102 335 148 388 83 C419 45 457 83 500 31 L500 253 L0 253Z" fill="url(#report-ribbon)" fillOpacity={0.63} />
      {Array.from({ length: 11 }, (_, i) => <Path key={i} d={`M0 ${225 - i * 8} C78 ${267 - i * 9} 146 ${223 - i * 8} 213 ${151 - i * 6} C266 ${89 - i * 4} 314 ${135 - i * 9} 365 ${94 - i * 7} C406 ${55 - i * 5} 456 ${67 - i * 6} 500 ${14 - i * 4}`} fill="none" stroke="#DCEEFF" strokeWidth={0.7} strokeOpacity={0.3 + i * 0.028} />)}
    </>}
    {variant === "peta" && Array.from({ length: 4 }, (_, i) => {
      const left = 76 + i * 115;
      const top = i % 2 === 0 ? 132 : 115;
      return <React.Fragment key={i}>
        <Circle cx={left} cy={top} r={94} fill={theme.light} fillOpacity={0.13 + i * 0.06} />
        <Circle cx={left} cy={top} r={69} fill="none" stroke="#DBF4E9" strokeOpacity={0.61} strokeWidth={0.8} />
        <Circle cx={left} cy={top} r={47} fill="none" stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={0.5} />
        <Circle cx={left} cy={top} r={3.7} fill="#E0F9EF" />
      </React.Fragment>;
    })}
    {variant === "tbos" && Array.from({ length: 12 }, (_, i) => {
      const left = 26 + i * 42;
      const y = 76 + Math.cos(i * .62) * 22 + (11 - i) * 8;
      return <React.Fragment key={i}>
        <Line x1={left} x2={left} y1={y} y2={225} stroke={theme.light} strokeOpacity={.36} />
        <Circle cx={left} cy={y} r={5.2} fill="#E6ECFF" />
        <Circle cx={left} cy={y + 24} r={4.5} fill="#D8E2FF" fillOpacity={.7} />
        <Circle cx={left} cy={y + 47} r={4} fill="#B0C0E8" fillOpacity={.65} />
      </React.Fragment>;
    })}
  </Svg>;
}

function SolutionCoverArt() {
  return <Svg width="100%" height="100%" viewBox="0 0 960 540" preserveAspectRatio="none">
    <Defs>
      <LinearGradient id="solution-paper" x1="0%" y1="85%" x2="100%" y2="8%">
        <Stop offset="0%" stopColor="#F1F8F1" />
        <Stop offset="63%" stopColor="#EAF5ED" />
        <Stop offset="100%" stopColor="#DAEEE8" />
      </LinearGradient>
    </Defs>
    <Rect x={0} y={0} width={960} height={540} fill="url(#solution-paper)" />
    <Path d="M422 553 C521 499 535 414 587 346 C634 284 747 276 788 330 C821 373 788 427 730 419 C655 410 644 321 692 247 C739 173 849 182 908 94 C933 56 948 15 991 -12" fill="none" stroke="#72A596" strokeWidth={69} strokeLinecap="round" />
    <Path d="M431 563 C530 508 539 421 592 355 C645 291 749 286 782 335 C809 375 778 417 732 410 C668 398 658 320 705 255 C756 184 864 183 919 99 C945 60 957 20 1000 -5" fill="none" stroke="#E8F4E8" strokeWidth={1.6} strokeOpacity={.8} />
    <Path d="M580 540 C635 478 680 495 721 507 C806 533 867 488 855 429 C847 376 873 338 960 301" fill="none" stroke="#A4C6AB" strokeWidth={51} strokeLinecap="round" />
    <Path d="M602 540 C653 493 689 502 727 515 C814 543 875 490 862 424 C853 382 888 335 960 311" fill="none" stroke="#D7EADB" strokeWidth={1.1} />
  </Svg>;
}

const deliveryArtwork = {
  data: readFileSync(path.join(process.cwd(), "public/brand/report-section-folds.jpg")),
  format: "jpg" as const,
};

function DeliveryCoverArt() {
  return <View style={{ width: 500, height: 346, position: "relative", overflow: "hidden", backgroundColor: "#102C54" }}>
    <PDFImage src={deliveryArtwork} style={{ width: 500, height: 346, objectFit: "cover" }} />
    <View style={{ position: "absolute", top: 0, left: 0, width: 500, height: 346 }}>
      <Svg width={500} height={346} viewBox="0 0 500 346">
        <Path d="M500 0 H458 L332 346 H500Z" fill="#FAFBFD" />
        <Path d="M157 0 H166 L35 346 H26Z M242 0 H249 L118 346 H111Z" fill="#FAFBFD" />
        <Path d="M0 296H259L241 346H0Z" fill="#10274A" fillOpacity={.91} />
        <Path d="M317 346L365 220H379L331 346Z" fill="#E1AB45" />
      </Svg>
    </View>
  </View>;
}

export function EditorialCover({
  variant, title, client, contact, sender, senderRole, issuedAt, reference, status, description, locale = "id",
}: EditorialProps) {
  const date = new Intl.DateTimeFormat(locale === "en" ? "en-US" : "id-ID", { dateStyle: "long", timeZone: "Asia/Jakarta" })
    .format(new Date(issuedAt));
  const preparedFor = locale === "en" ? "Prepared for" : "Disiapkan untuk";
  const preparedBy = locale === "en" ? "Prepared by" : "Disusun oleh";

  if (variant === "solution") return <Page size={presentationPage} wrap={false} style={{ fontFamily: proposalFont, color: "#153C39", backgroundColor: "#EAF5ED" }}>
    <View style={{ width: 960, height: 540, position: "relative" }}>
      <View style={{ position: "absolute", right: 0, top: 0, width: 960, height: 540 }}><SolutionCoverArt /></View>
      <View style={{ padding: "32 48 0", width: 570 }}>
        <PDFBrand />
        <View style={{ marginTop: 41 }}>
          {title.map(line => <Text key={line} style={{ fontSize: 81, fontWeight: 700, letterSpacing: -4.2, marginBottom: -10 }}>{line}</Text>)}
        </View>
        <View style={{ marginTop: 30, maxWidth: 375 }}>
          {description && <Text style={{ fontSize: 14, fontWeight: 600 }}>{description}</Text>}
          {status && <Text style={{ marginTop: 7, fontSize: 10, color: "#715A22" }}>{status}</Text>}
        </View>
      </View>
      <View style={{ position: "absolute", left: 48, bottom: 55, width: 365, borderTopWidth: 1, borderTopColor: "#8CAEA6", paddingTop: 11 }}>
        <Text style={{ fontSize: 9, color: "#3D6A65", fontWeight: 700, marginBottom: 6 }}>{preparedFor}</Text>
        <Text style={{ fontSize: 17, fontWeight: 700, maxLines: 2, textOverflow: "ellipsis" }}>{client}</Text>
        {contact && <Text style={{ fontSize: 10, marginTop: 4, maxLines: 1, textOverflow: "ellipsis" }}>{contact}</Text>}
      </View>
      <Text style={{ position: "absolute", right: 47, top: 36, fontSize: 10, fontWeight: 700 }}>{date}</Text>
      <Text style={{ position: "absolute", left: 48, bottom: 24, fontSize: 8.5 }}>People. Learning. Elevated.</Text>
    </View>
  </Page>;

  if (variant === "delivery") return <Page size={presentationPage} wrap={false} style={{ fontFamily: proposalFont, color: "#11284B", backgroundColor: "#FAFBFD" }}>
    <View style={{ width: 960, height: 540, position: "relative" }}>
      <View style={{ position: "absolute", top: 28, left: 46 }}><PDFBrand /></View>
      <Text style={{ position: "absolute", top: 36, right: 46, fontSize: 10, color: "#3D5576" }}>{date}</Text>
      <View style={{ position: "absolute", top: 94, left: 0 }}><DeliveryCoverArt /></View>
      <View style={{ position: "absolute", top: 110, left: 483, width: 431 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 9, marginBottom: 14 }}>
          <View style={{ backgroundColor: "#E1AB45", width: 33, height: 4 }} />
          <Text style={{ fontSize: 10, fontWeight: 700, color: "#506785" }}>{reference}</Text>
        </View>
        {title.map(line => <Text key={line} style={{ fontSize: 58, fontWeight: 700, letterSpacing: -2.6, marginBottom: -5 }}>{line}</Text>)}
        {description && <Text style={{ marginTop: 13, fontSize: 11 }}>{description}</Text>}
      </View>
      <View style={{ position: "absolute", top: 331, left: 483, right: 46, borderTopWidth: 1, borderTopColor: "#BCCDE2" }}>
        <View style={{ paddingTop: 12 }}>
          <Text style={{ fontWeight: 700, fontSize: 9, color: "#405779", marginBottom: 5 }}>{preparedFor}</Text>
          <Text style={{ fontSize: 18, fontWeight: 700, maxLines: 2, textOverflow: "ellipsis" }}>{client}</Text>
          {contact && <Text style={{ fontSize: 10, marginTop: 4, maxLines: 1, textOverflow: "ellipsis" }}>{contact}</Text>}
        </View>
        <View style={{ paddingTop: 14 }}>
          <Text style={{ fontWeight: 700, fontSize: 9, color: "#405779", marginBottom: 5 }}>{preparedBy}</Text>
          <Text style={{ fontSize: 14, fontWeight: 700, maxLines: 2, textOverflow: "ellipsis" }}>{sender || "BinaHub"}</Text>
          {senderRole && <Text style={{ fontSize: 10, marginTop: 4 }}>{senderRole}</Text>}
        </View>
      </View>
      <Text style={{ position: "absolute", bottom: 32, left: 46, fontSize: 9 }}>People. Learning. Elevated.</Text>
      <View style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 13, backgroundColor: "#E1AB45" }} />
    </View>
  </Page>;

  const theme = reportThemes[variant];
  return <Page size="A4" wrap={false} style={{ fontFamily: proposalFont, color: theme.ink, backgroundColor: "#F8FAFD" }}>
    <View style={{ width: "100%", height: 841.89, paddingHorizontal: 43 }}>
      <View style={{ paddingTop: 38, paddingBottom: 10, flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", borderBottomWidth: .8, borderBottomColor: "#D3DEE9" }}>
        <PDFBrand />
        {status && <Text style={{ padding: "5 9", borderRadius: 4, color: theme.ink, backgroundColor: theme.tint, fontSize: 8.5, fontWeight: 700, marginTop: 5 }}>{status}</Text>}
      </View>
      <View style={{ paddingTop: 34 }}>
        {description && <Text style={{ fontSize: 12, fontWeight: 600, marginBottom: 11 }}>{description}</Text>}
        <Text style={{ fontSize: 14, marginBottom: 7, fontWeight: 600 }}>{title[0]}</Text>
        {title.slice(1).map(line => <Text key={line} style={{ fontSize: line.length > 26 ? 30 : 36, fontWeight: 700, letterSpacing: -1.15 }}>{line}</Text>)}
      </View>
      <View style={{ position: "absolute", top: 310, left: 43, right: 43, height: 279, overflow: "hidden", borderRadius: 6 }}>
        <ReportCoverArt variant={variant} />
      </View>
      <View style={{ position: "absolute", top: 620, left: 43, right: 43, flexDirection: "row", justifyContent: "space-between", borderTopWidth: .8, borderTopColor: "#D3DEE9", paddingTop: 16 }}>
        <View style={{ flex: 1, marginRight: 20 }}>
          <Text style={{ fontSize: 9, fontWeight: 700, marginBottom: 7 }}>{preparedFor}</Text>
          <Text style={{ fontSize: 21, fontWeight: 700, maxLines: 2, textOverflow: "ellipsis" }}>{client}</Text>
          {contact && <Text style={{ fontSize: 11, marginTop: 5, maxLines: 1, textOverflow: "ellipsis" }}>{contact}</Text>}
        </View>
        <View style={{ fontSize: 10, width: 131, paddingLeft: 11 }}>
          <Text style={{ fontSize: 9, fontWeight: 700, marginBottom: 7 }}>{locale === "en" ? "Report date" : "Tanggal laporan"}</Text>
          <Text>{date}</Text>
          {reference && <Text style={{ marginTop: 6 }}>{reference}</Text>}
          {sender && sender !== "BinaHub" && <Text style={{ marginTop: 5 }}>{sender}</Text>}
        </View>
      </View>
      <View style={{ position: "absolute", bottom: 28, left: 43, right: 43, flexDirection: "row", justifyContent: "space-between", borderTopWidth: .8, borderTopColor: "#D3DEE9", paddingTop: 10 }}>
        <Text style={{ fontSize: 8.5 }}>People. Learning. Elevated.</Text>
        <Link src="https://binahub.id/" style={{ fontSize: 8.5, textDecoration: "none", color: theme.ink }}>binahub.id</Link>
      </View>
    </View>
  </Page>;
}
