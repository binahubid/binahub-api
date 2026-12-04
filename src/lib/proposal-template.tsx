import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { Image as PDFImage, Link, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { pdfStyles, PDFListItem } from "./pdf-brand";
import { presentationPage, proposalFont } from "./proposal-cover";

export type ProposalFamily = "recommendation" | "solution" | "delivery";
const variants = { recommendation: [1, 6], solution: [2, 5], delivery: [3, 4] } as const;
type Design = typeof variants[ProposalFamily][number];

export function proposalDesign(family: ProposalFamily, identity: string) {
  const bit = createHash("sha256").update(family).update("\0").update(identity).digest()[0] & 1;
  return variants[family][bit];
}

type Position = { x: number; y: number; w: number; size: number; color: string; align?: "left" | "center" | "right" };
type Logo = readonly [x: number, y: number, width: number, plate?: string];
type Cover = {
  title: Position;
  date: Position;
  client: Position;
  summary?: Position;
  sender?: Position;
  reference?: Position;
  logo: Logo;
  badges?: { box: Position; text: string }[];
};
type Section = {
  title: Position;
  eyebrow: Position;
  body: readonly [x: number, y: number, width: number, height: number];
  ink: string;
  accent: string;
  logo: Logo;
  pageNumber: Position;
  badges?: Position[];
};
const place = (x: number, y: number, w: number, size: number, color: string, align?: Position["align"]): Position =>
  ({ x, y, w, size, color, align });

const navy = "#14243D";
const mintInk = "#162C26";
const forest = "#0C2422";
const gold = "#F8B842";
const teal = "#106461";
const white = "#FFFFFF";
const paper = "#F4F4F5";
const lightGreen = "#ECFBF1";

const covers: Record<Design, Cover> = {
  1: {
    title: place(61, 130, 650, 72, white), summary: place(65, 325, 491, 17, white),
    client: place(65, 407, 580, 20, white), date: place(386, 474, 177, 10, white, "center"),
    logo: [62, 54, 106, white],
    badges: [
      { box: place(374, 44, 211, 10, white, "center"), text: "BinaHub" },
      { box: place(787, 208, 91, 10, navy), text: "Konteks" },
      { box: place(729, 294, 88, 10, navy), text: "Program" },
      { box: place(750, 380, 92, 10, navy), text: "Diskusi" },
    ],
  },
  2: {
    title: place(57, 112, 570, 88, mintInk), summary: place(647, 209, 245, 15, mintInk, "right"),
    client: place(57, 417, 440, 18, mintInk), date: place(696, 475, 192, 11, mintInk, "right"),
    logo: [57, 31, 108],
  },
  3: {
    title: place(481, 163, 402, 65, navy), summary: place(488, 329, 358, 15, navy),
    client: place(517, 383, 173, 12, white, "center"),
    sender: place(556, 466, 290, 14, navy), reference: place(553, 119, 167, 10, navy),
    date: place(770, 48, 132, 10, navy, "right"), logo: [64, 39, 127, paper],
  },
  4: {
    title: place(135, 166, 690, 65, "#291D13", "center"),
    summary: place(209, 332, 542, 15, "#463126", "center"),
    client: place(173, 378, 614, 20, "#291D13", "center"), sender: place(209, 421, 542, 11, "#463126", "center"),
    date: place(757, 474, 144, 10, "#463126", "right"), logo: [61, 47, 114],
    badges: [
      { box: place(254, 261, 190, 12, "#2A1A10", "center"), text: "Disusun oleh" },
      { box: place(456, 261, 245, 12, white, "center"), text: "Konsultan BinaHub" },
    ],
  },
  5: {
    title: place(55, 193, 548, 69, white), summary: place(62, 165, 208, 10, forest),
    client: place(58, 449, 493, 16, white), date: place(737, 47, 167, 11, white, "right"),
    logo: [45, 52, 110, white],
  },
  6: {
    title: place(212, 151, 553, 60, "#3050AB", "center"), summary: place(316, 126, 318, 9, "#234C9D", "center"),
    client: place(252, 335, 465, 16, "#173557", "center"), date: place(760, 472, 146, 10, navy, "right"),
    logo: [65, 35, 98, white],
    badges: [
      { box: place(327, 387, 153, 11, "#2C5299", "center"), text: "Ringkasan kebutuhan" },
      { box: place(483, 387, 168, 11, white, "center"), text: "Rencana diskusi" },
    ],
  },
};

const sections: Record<Design, Record<"opening" | "detail", Section>> = {
  1: {
    opening: {
      title: place(521, 115, 375, 39, white, "right"), eyebrow: place(547, 89, 350, 10, white, "right"),
      body: [515, 224, 370, 265], ink: white, accent: "#CBDAFF", logo: [53, 43, 109, white],
      pageNumber: place(806, 495, 83, 9, white, "right"),
      badges: [place(71, 145, 365, 13, navy), place(84, 324, 96, 9, navy, "center"), place(210, 324, 96, 9, navy, "center"), place(330, 324, 99, 9, navy, "center")],
    },
    detail: {
      title: place(62, 123, 477, 43, white), eyebrow: place(64, 99, 365, 10, white),
      body: [65, 238, 455, 244], ink: white, accent: "#CCD9FF", logo: [62, 40, 109, white],
      pageNumber: place(111, 505, 90, 9, white),
      badges: [place(607, 143, 278, 13, navy), place(607, 266, 278, 13, navy), place(607, 391, 278, 13, navy)],
    },
  },
  2: {
    opening: {
      title: place(53, 102, 640, 49, mintInk), eyebrow: place(699, 54, 200, 10, mintInk, "right"),
      body: [57, 259, 562, 200], ink: mintInk, accent: "#285F48", logo: [54, 28, 111],
      pageNumber: place(792, 486, 100, 9, mintInk, "right"),
    },
    detail: {
      title: place(52, 134, 525, 43, mintInk), eyebrow: place(688, 55, 202, 10, mintInk, "right"),
      body: [53, 282, 492, 183], ink: mintInk, accent: "#285F48", logo: [56, 34, 110, lightGreen],
      pageNumber: place(802, 487, 93, 9, mintInk, "right"),
    },
  },
  3: {
    opening: {
      title: place(82, 115, 420, 37, navy), eyebrow: place(82, 93, 350, 10, "#805306"),
      body: [113, 250, 386, 228], ink: navy, accent: "#725016", logo: [67, 40, 105, paper],
      pageNumber: place(794, 490, 92, 9, navy, "right"),
    },
    detail: {
      title: place(77, 115, 323, 38, navy), eyebrow: place(80, 92, 316, 10, "#805306"),
      body: [80, 230, 325, 241], ink: navy, accent: "#725016", logo: [72, 40, 111, paper],
      pageNumber: place(805, 492, 81, 9, navy, "right"),
    },
  },
  4: {
    opening: {
      title: place(101, 109, 383, 54, "#291D13"), eyebrow: place(103, 87, 355, 10, "#593B13"),
      body: [575, 181, 304, 263], ink: "#35251C", accent: "#714700", logo: [66, 34, 110],
      pageNumber: place(766, 477, 102, 9, "#5F4432", "right"),
    },
    detail: {
      title: place(107, 95, 489, 47, "#291D13"), eyebrow: place(108, 74, 451, 10, "#593B13"),
      body: [109, 232, 420, 238], ink: "#35251C", accent: "#714700", logo: [53, 29, 98],
      pageNumber: place(774, 491, 110, 9, "#5F4432", "right"),
    },
  },
  5: {
    opening: {
      title: place(62, 99, 650, 47, white), eyebrow: place(712, 60, 193, 10, gold, "right"),
      body: [63, 222, 327, 235], ink: white, accent: "#FFD17A", logo: [48, 51, 108, white],
      pageNumber: place(213, 483, 80, 9, white, "right"),
    },
    detail: {
      title: place(52, 102, 418, 43, forest), eyebrow: place(53, 80, 391, 10, teal),
      body: [57, 204, 271, 253], ink: forest, accent: teal, logo: [38, 42, 110, paper],
      pageNumber: place(207, 493, 86, 9, forest),
    },
  },
  6: {
    opening: {
      title: place(491, 163, 383, 35, "#2448A2"), eyebrow: place(695, 59, 182, 9, white, "center"),
      body: [500, 356, 363, 113], ink: "#132F50", accent: "#2351A9", logo: [51, 41, 95, white],
      pageNumber: place(842, 497, 48, 8, "#1D376C", "center"),
      badges: [place(496, 329, 164, 11, white, "center"), place(667, 329, 165, 11, white, "center")],
    },
    detail: {
      title: place(80, 162, 435, 35, "#2348A2"), eyebrow: place(693, 59, 184, 9, white, "center"),
      body: [80, 239, 410, 229], ink: "#132F50", accent: "#2351A9", logo: [51, 41, 95, white],
      pageNumber: place(841, 497, 48, 8, "#1D376C", "center"),
    },
  },
};

const assets = new Map<string, { data: Buffer; format: "jpg" }>();
const wordmark = { data: readFileSync(path.join(process.cwd(), "public/brand/binahub-wordmark-tagline.png")), format: "png" as const };
function Backdrop({ design, kind }: { design: Design; kind: "cover" | "opening" | "detail" }) {
  const name = design + "-" + kind + ".jpg";
  let art = assets.get(name);
  if (!art) {
    art = { data: readFileSync(path.join(process.cwd(), "public/brand/proposal-templates", name)), format: "jpg" };
    assets.set(name, art);
  }
  return <PDFImage src={art} fixed style={{ position: "absolute", top: 0, left: 0, width: 960, height: 540 }}/>;
}

function Brand({ coordinate }: { coordinate: Logo }) {
  const [left, top, width, plate] = coordinate;
  return <View fixed style={{ position: "absolute", top, left, width, height: Math.round(width / 3.4), backgroundColor: plate, paddingHorizontal: plate ? 5 : 0, paddingVertical: plate ? 3 : 0 }}>
    <PDFImage src={wordmark} style={{ width: "100%", height: "100%", objectFit: "contain" }}/>
  </View>;
}

function positioned(box: Position) {
  return { position: "absolute" as const, top: box.y, left: box.x, width: box.w, fontSize: box.size, color: box.color, textAlign: box.align };
}

function Positioned({ box, children, light = false, maxLines = 2 }: { box?: Position; children?: React.ReactNode; light?: boolean; maxLines?: number }) {
  if (!box || !children) return null;
  return <Text fixed style={{ ...positioned(box), fontWeight: light ? 400 : 700, maxLines, textOverflow: "ellipsis" }}>{children}</Text>;
}

export function TemplateCover({ design, title, client, date, subtitle, sender, reference, status }: {
  design: Design; title: string[]; client: string; date: string; subtitle: string; sender?: string; reference?: string; status?: string;
}) {
  const frame = covers[design];
  return <Page size={presentationPage} wrap={false} style={{ fontFamily: proposalFont }}>
    <View style={{ height: 540 }}/>
    <Backdrop design={design} kind="cover"/>
    <Brand coordinate={frame.logo}/>
    <View style={{ position: "absolute", left: frame.title.x, top: frame.title.y, width: frame.title.w }}>
      {(design === 4 ? [title.join(" ")] : title).map((line, index) => <Text key={index} style={{ fontSize: frame.title.size, fontWeight: 700, color: design === 6 && index === 1 ? "#287D69" : frame.title.color, textAlign: frame.title.align, letterSpacing: -2.2, marginBottom: -8 }}>{line}</Text>)}
    </View>
    <Positioned box={frame.summary}>{subtitle}</Positioned>
    <Positioned box={frame.client}>{client}</Positioned>
    <Positioned box={frame.date} light>{date}</Positioned>
    {design === 3 && <View style={{ position: "absolute", top: 437, left: 498, width: 53, height: 53, borderRadius: 27, backgroundColor: "#E3E9F4", justifyContent: "center", alignItems: "center" }}>
      <Text style={{ color: navy, fontWeight: 700, fontSize: 14 }}>BH</Text>
    </View>}
    <Positioned box={frame.sender}>{sender}</Positioned>
    <Positioned box={frame.reference}>{reference}</Positioned>
    {status && <Positioned box={place(frame.client.x, frame.client.y + 40, frame.client.w, 9, frame.client.color, frame.client.align)}>{status}</Positioned>}
    {frame.badges?.map(({ box, text }) => <Positioned key={text} box={box} maxLines={1}>{text}</Positioned>)}
    <Positioned box={place(53, 505, 260, 7, frame.client.color)} light>People. Learning. Elevated.</Positioned>
  </Page>;
}

export type TemplateEntry = {
  label?: string;
  amount?: string;
  text?: string;
  bullets?: string[];
  link?: { title: string; url?: string };
};

const styles = StyleSheet.create({
  body: { fontFamily: proposalFont, fontSize: 12 },
  label: { fontWeight: 600, fontSize: 12, marginBottom: 4 },
  paragraph: { marginBottom: 5 },
  entry: { marginBottom: 7 },
  link: { fontWeight: 700, marginTop: 5, marginBottom: 6 },
  charge: { flexDirection: "row", alignItems: "flex-start", gap: 8, paddingBottom: 5, marginBottom: 4, borderBottomWidth: 0.6, borderBottomColor: "#ADBAC7" },
  chargeLabel: { flex: 1, fontSize: 12, fontWeight: 700 },
  chargeValue: { width: 105, textAlign: "right", fontSize: 12, fontWeight: 700 },
});

export function TemplateSection({ design, kind, eyebrow, title, entries, badges }: {
  design: Design; kind: "opening" | "detail"; eyebrow: string; title: string; entries: TemplateEntry[]; badges?: string[];
}) {
  const frame = sections[design][kind];
  const [x, y, width, height] = frame.body;
  const headingSize = title.length > 49 ? frame.title.size * .68 : title.length > 31 ? frame.title.size * .83 : frame.title.size;
  return <Page size={presentationPage} style={[styles.body, { color: frame.ink, paddingTop: y, paddingBottom: 540 - y - height, paddingLeft: x, paddingRight: 960 - x - width }]}>
    <Backdrop design={design} kind={kind}/>
    <Brand coordinate={frame.logo}/>
    <Positioned box={frame.eyebrow} maxLines={1}>{eyebrow}</Positioned>
    <Positioned box={{ ...frame.title, size: headingSize }} maxLines={2}>{title}</Positioned>
    {badges?.slice(0, frame.badges?.length || 0).map((badge, index) =>
      <Positioned key={index} box={frame.badges?.[index]} maxLines={2}>{badge}</Positioned>)}
    {entries.map((entry, index) => {
      const [first, ...rest] = entry.bullets || [];
      const shortCopy = entry.text && entry.text.length <= 200 ? entry.text : undefined;
      return <View key={index} style={styles.entry}>
        <View wrap={false}>
          {entry.amount ? <View style={styles.charge}>
            <Text style={styles.chargeLabel}>{entry.label}</Text>
            <Text style={[styles.chargeValue, { color: frame.accent }]}>{entry.amount}</Text>
          </View> : entry.label && <Text style={styles.label}>{entry.label}</Text>}
          {shortCopy && <Text style={styles.paragraph}>{shortCopy}</Text>}
          {first && <PDFListItem color={frame.accent}>{first}</PDFListItem>}
        </View>
        {entry.text && !shortCopy && <Text style={styles.paragraph} orphans={2} widows={2}>{entry.text}</Text>}
        {rest.map((bullet, point) => <PDFListItem key={point} color={frame.accent}>{bullet}</PDFListItem>)}
        {entry.link?.url && <Link src={entry.link.url} style={[styles.link, { color: frame.accent }]}>{entry.link.title}</Link>}
      </View>;
    })}
    <Text fixed render={({ pageNumber, totalPages }) => pageNumber + " / " + totalPages} style={{ ...positioned(frame.pageNumber), fontSize: pdfStyles.footerPage.fontSize }}/>
  </Page>;
}

export function proposalDate(issuedAt: string, locale: "id" | "en" = "id") {
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "id-ID", { dateStyle: "long", timeZone: "Asia/Jakarta" }).format(new Date(issuedAt));
}
