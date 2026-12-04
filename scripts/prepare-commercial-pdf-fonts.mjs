import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

// Install the original Core Fonts Arial on the build machine. Only font subsets
// are distributed to readers in PDFs. Keep the installed font files private.
// Microsoft Core Fonts EULA: https://corefonts.sourceforge.net/eula.htm
const archiveUrl = "https://downloads.sourceforge.net/corefonts/arial32.exe";
const archiveHash = "85297a4d146e9c87ac6f74822734bdee5f4b2a722d7eaa584b7f2cbf76f478f6";
const fonts = [
  { member: "Arial.TTF", name: "arial.ttf", sha256: "35c0f3559d8db569e36c31095b8a60d441643d95f59139de40e23fada819b833" },
  { member: "Arialbd.TTF", name: "arialbd.ttf", sha256: "4044aa6b5bebbc36980206b45b0aaaaa5681552a48bcadb41746d5d1d71fd7b4" },
];
const sevenZipReleases = {
  "linux-x64": ["7z2606-linux-x64.tar.xz", "2b539cf067b2ad48e1baa5093dbaa8818b73542d1222a0ffde9dc5f2922ea62e"],
  "linux-arm64": ["7z2606-linux-arm64.tar.xz", "edcc408aacce77da5223728f2eceb5e9f6dc713b8a9df934ad21e2a7f7560627"],
  "darwin-x64": ["7z2606-mac-x64.tar.xz", "3af68b124052da7fc2a246c96b0bea6a68bfee389baa788f4cead1a133445586"],
  "darwin-arm64": ["7z2606-mac.tar.xz", "b6f17920b4240940461dac8ef4009891881ac44d2a5ead625ede2ec8472185dd"],
};
const hash = data => createHash("sha256").update(data).digest("hex");
const fontDirectory = resolve("private/pdf-fonts");
const installed = await Promise.all(fonts.map(async font => {
  const data = await readFile(join(fontDirectory, font.name)).catch(() => null);
  return data && hash(data) === font.sha256;
}));

async function download(url, expectedHash) {
  const response = await fetch(url, { signal: AbortSignal.timeout(25_000) });
  if (!response.ok) throw new Error(`Asset PDF tidak tersedia (HTTP ${response.status}).`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (hash(bytes) !== expectedHash) throw new Error("Checksum aset PDF tidak sesuai.");
  return bytes;
}

if (!installed.every(Boolean)) {
  const scratchBase = resolve(tmpdir());
  const scratch = await mkdtemp(join(scratchBase, "binahub-arial-"));
  const unpack = (command, args) => execFileSync(command, args, { cwd: scratch, timeout: 25_000 });
  try {
    const archive = await download(archiveUrl, archiveHash);
    // This verified Microsoft installer contains one CAB at this fixed offset.
    // Extract the cabinet as data and never execute the installer.
    const cabOffset = 67104;
    const cabinet = archive.subarray(cabOffset, cabOffset + archive.readUInt32LE(cabOffset + 8));
    await writeFile(join(scratch, "arial.cab"), cabinet);
    if (process.platform === "win32") {
      for (const { member } of fonts) unpack("expand.exe", [`-F:${member}`, "arial.cab", "."]);
    } else {
      const release = sevenZipReleases[`${process.platform}-${process.arch}`];
      if (!release) throw new Error("Build ini belum mendukung ekstraksi Arial pada platform ini.");
      const [filename, checksum] = release;
      const binaryArchive = await download(`https://github.com/ip7z/7zip/releases/download/26.06/${filename}`, checksum);
      await writeFile(join(scratch, filename), binaryArchive);
      unpack("tar", ["-xf", filename, "7zz"]);
      const binary = join(scratch, "7zz");
      await chmod(binary, 0o700);
      unpack(binary, ["e", "-y", "arial.cab", ...fonts.map(font => font.member)]);
    }
    const extracted = await Promise.all(fonts.map(async font => {
      const data = await readFile(join(scratch, font.member));
      if (hash(data) !== font.sha256) throw new Error(`Checksum Arial ${font.name} tidak sesuai.`);
      return data;
    }));
    await mkdir(fontDirectory, { recursive: true });
    for (const [index, font] of fonts.entries()) {
      const temporaryFont = join(fontDirectory, `${font.name}.${process.pid}.tmp`);
      await writeFile(temporaryFont, extracted[index]);
      await rename(temporaryFont, join(fontDirectory, font.name));
    }
    console.log("Arial siap untuk PDF SKP, Invoice, dan BAP.");
  } finally {
    if (dirname(resolve(scratch)) === scratchBase) await rm(scratch, { recursive: true, force: true });
  }
}
