import { beforeEach, expect, it, vi } from "vitest";
import { answerBinaHubChat, redactChatText } from "./chat-assistant";
import { chatDictionary, chatPrograms } from "./chat-knowledge";
import { SPIN_CATALOG } from "./spin/catalog";

const routed = vi.hoisted(() => vi.fn());
vi.mock("./ai-provider", () => ({ callRoutedAI: routed }));
beforeEach(() => { routed.mockReset(); });

it("uses all V7 programs and every V5.1 competency with no pricing data", async () => {
  expect(chatDictionary.sourceSha256).toBe(SPIN_CATALOG.dictionarySourceSha256);
  expect(chatDictionary.competencies).toHaveLength(34);
  expect(new Set(chatPrograms.flatMap(program => [...program.core, ...program.supporting])))
    .toEqual(new Set(chatDictionary.competencies.map(item => item.name)));
  expect(chatPrograms).toHaveLength(32);
  expect(JSON.stringify(chatPrograms)).not.toMatch(/dailyRateIdr|pricingModel|Rp\s*\d/i);
  const catalog = await answerBinaHubChat("Tampilkan daftar semua program");
  for (const program of chatPrograms) expect(catalog.response).toContain(program.id + " · " + program.name);
  const dictionary = await answerBinaHubChat("Tampilkan daftar kompetensi");
  for (const item of chatDictionary.competencies) expect(dictionary.response).toContain(item.name);
  expect(await answerBinaHubChat("Apa kompetensi inti dan pendukung SS-31?")).toMatchObject({
    response: expect.stringContaining("Risk Taking"),
  });
  expect((await answerBinaHubChat("What are the core competencies in SS-04?", [], "en")).response).toContain("Core competencies · Communication");
  expect((await answerBinaHubChat("Definisi integritas")).response).toContain("bertindak jujur");
  expect(routed).not.toHaveBeenCalled();
});

it.each([
  ["Bagaimana cara mulai diagnosis individu?", "https://app.binahub.id/insight/individual/packages", "Pressure Management"],
  ["Bagaimana cara mulai diagnosis tim?", "https://app.binahub.id/insight", "49 kriteria"],
  ["Bagaimana cara mendapatkan rekomendasi program?", "https://app.binahub.id/discovery", "situasi, masalah, dampak"],
  ["Apa beda diagnosis individu, diagnosis tim dan rekomendasi program?", "https://app.binahub.id/insight/individual/packages", "pengembangan diri"],
  ["Apa itu SLJ dan berapa lama?", "https://journey.binahub.id", "30/60/90 hari"],
  ["Saya mau kirim inquiry", "https://binahub.id/id/contact", "formulir kontak"],
  ["Bagaimana melihat hasil sebelumnya diagnosis individu?", "https://app.binahub.id/insight/individual/packages#hasil-sebelumnya", "verifikasi"],
  ["Berapa harga SS-11 untuk 35 orang?", "https://binahub.id/id/contact", "jumlah peserta"],
])("routes %s even when no model is available", async (question, href, fragment) => {
  const result = await answerBinaHubChat(question);
  expect(result.links).toEqual(expect.arrayContaining([expect.objectContaining({ href: expect.stringContaining(href) })]));
  expect(result.response).toContain(fragment);
  expect(routed).not.toHaveBeenCalled();
});

it.each(["BinaHub, tolong beri resep masakan untuk makan malam", "Explain the rules of Minecraft", "Cuaca hari ini?", "What is the price of Bitcoin?", "Berapa harga Honda Brio?"])
  ("politely declines %s without sending it to a provider", async question => {
    expect((await answerBinaHubChat(question)).response).toMatch(/Saya bisa membantu seputar/);
    expect(routed).not.toHaveBeenCalled();
  });

it("uses bounded catalog evidence and renders only verified program codes and official links", async () => {
  routed.mockImplementation(async input => {
    const fact = JSON.parse(input.messages[1].content);
    expect(fact.publicReferences.programs.map((program: { id: string }) => program.id)).toContain("SS-12");
    expect(fact.publicReferences.programs.map((program: { id: string }) => program.id)).not.toContain("SS-27");
    expect(input.budget.totalTimeoutMs).toBeLessThan(20_000);
    const content = JSON.stringify({
      status: "answer", text: "Fokus pada kepercayaan dan keberanian menyampaikan masukan sebagai arah awal.",
      sources: ["SS-12"], programs: ["SS-12"],
    });
    input.validateContent(content);
    return { content };
  });
  const answer = await answerBinaHubChat("Program apa untuk membangun kepercayaan dan keamanan psikologis di tim saya?");
  expect(answer.response).toContain("SS-12 · Trust & Psychological Safety");
  expect(answer.links[0].href).toBe("https://binahub.id/id/pricing");
});

it("grounds follow-up questions without passing private URLs or contacts to a model", async () => {
  routed.mockImplementation(async input => {
    const prompt = JSON.stringify(input.messages);
    expect(prompt).toContain("SS-31");
    expect(prompt).not.toMatch(/testing@example|token=secret|0812-3456-7890/i);
    const content = JSON.stringify({ status: "answer", text: "Latihan membahas prioritas dan mitigasi risiko.", sources: ["SS-31"], programs: ["SS-31"] });
    input.validateContent(content);
    return { content };
  });
  const result = await answerBinaHubChat("Apa hasilnya tadi? 0812-3456-7890", [
    { role: "user", content: "Jelaskan SS-31 testing@example.invalid https://example.invalid/private?token=secret" },
  ]);
  expect(result.response).toContain("SS-31 · Risk Intelligence & Management");
  expect(redactChatText("testing@example.invalid")).toBe("[private detail removed]");
});

it.each([
  { status: "answer", text: "Klik https://example.invalid", sources: ["SS-12"], programs: ["SS-12"] },
  { status: "answer", text: "Pilihan baru.", sources: ["SS-99"], programs: ["SS-99"] },
  { status: "answer", text: "Harganya Rp20.000.000.", sources: ["SS-12"], programs: ["SS-12"] },
  { status: "answer", text: "Saya akan menyimpannya.", sources: [], programs: [] },
])("falls back when the model invents links, program codes, pricing, or an unsourced response", async result => {
  routed.mockImplementation(async input => {
    expect(() => input.validateContent(JSON.stringify(result))).toThrow();
    return { content: JSON.stringify(result) };
  });
  const answer = await answerBinaHubChat("Program apa untuk keamanan psikologis dan membangun kepercayaan tim?");
  expect(answer.response).toContain("sumber publik BinaHub");
  expect(answer.response).not.toMatch(/example\.invalid|SS-99|20.000.000/);
});
