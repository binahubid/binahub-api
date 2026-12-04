import React from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Font, Image as PDFImage, Link, Page, Path, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";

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

const coverVariants = {
  diagnosis: { paper: '#EDF3FA', ink: '#0A285F', dark: '#0A285F', accent: '#4675AF', detail: '#B3C7E5', landscape: false },
  solution: { paper: '#F5F4ED', ink: '#13504C', dark: '#124542', accent: '#4C887D', detail: '#BCD9CE', landscape: true },
  delivery: { paper: '#F1F5FB', ink: '#0A285F', dark: '#0D2C61', accent: '#3167AB', detail: '#EDB864', landscape: true },
  peta: { paper: '#F1F7F4', ink: '#1B5145', dark: '#225647', accent: '#669987', detail: '#ACDACE', landscape: false },
  tbos: { paper: '#F7F4EC', ink: '#323A55', dark: '#343B58', accent: '#846E99', detail: '#CABEDE', landscape: false },
} as const;

export function EditorialCover({
  variant, title, client, contact, sender, senderRole, issuedAt, reference, status, description, locale = 'id',
}: Omit<Props, 'titleSizes'> & { variant: keyof typeof coverVariants }) {
  const theme = coverVariants[variant];
  const wide = theme.landscape;
  const date = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'id-ID', { dateStyle: 'long', timeZone: 'Asia/Jakarta' })
    .format(new Date(issuedAt));
  const geometry = variant === 'solution' ? 'M 80 0 L 400 0 L 400 560 L 0 560 Z'
    : variant === 'delivery' ? 'M 180 0 L 400 0 L 400 560 L 40 560 L 135 313 L 14 313 Z'
    : 'M 110 0 L 400 0 L 400 560 L 0 560 L 93 236 L 43 142 Z';
  return <Page size={wide ? presentationPage : 'A4'} wrap={false} style={{ backgroundColor: theme.paper, fontFamily: proposalFont, color: theme.ink }}>
    <View style={{ height: wide ? 540 : 841.89, width: '100%' }}>
    <View style={{ position: 'absolute', top: wide ? 0 : 60, right: 0, width: wide ? 390 : 242, height: wide ? 540 : 655 }}>
      <Svg width="100%" height="100%" viewBox="0 0 400 560" preserveAspectRatio="none">
        <Path d={geometry} fill={theme.dark} />
        <Path d="M 400 65 L 173 560 L 246 560 L 400 217 Z" fill={theme.accent} />
        <Path d="M 400 227 L 274 560 L 291 560 L 400 285 Z" fill={theme.detail} />
      </Svg>
    </View>
    <View style={{ paddingHorizontal: wide ? 55 : 46, paddingTop: 45, width: wide ? 570 : 390 }}>
      <PDFBrand />
      <View style={{ marginTop: wide ? 44 : 105 }}>
        {description && <Text style={{ fontSize: 11, fontWeight: 700, marginBottom: 9 }}>{description}</Text>}
        {title.map((line, index) => <Text key={line} style={{ fontSize: wide ? (index === 0 ? 38 : 33) : (index === 0 ? 25 : 29), fontWeight: 700, marginBottom: 2 }}>{line}</Text>)}
      </View>
      <View style={{ marginTop: wide ? 32 : 75, paddingTop: 15, borderTopWidth: 1, borderTopColor: theme.accent }}>
        <Text style={{ fontSize: 20, fontWeight: 700, maxLines: 2, textOverflow: 'ellipsis' }}>{client}</Text>
        {contact && <Text style={{ fontSize: 11, marginTop: 3 }}>{contact}</Text>}
        {sender && <Text style={{ fontSize: 11, marginTop: 4 }}>{sender}{senderRole ? ' | ' + senderRole : ''}</Text>}
        {status && <Text style={{ fontSize: 10, fontWeight: 700, marginTop: 6 }}>{status}</Text>}
      </View>
    </View>
    <Text style={{ position: 'absolute', bottom: 47, left: wide ? 55 : 46, fontSize: 8 }}>People. Learning. Elevated.</Text>
    <Text style={{ position: 'absolute', bottom: 30, left: wide ? 55 : 46, fontSize: 10 }}>{date}{reference ? '   |   ' + reference : ''}</Text>
    </View>
  </Page>;
}
