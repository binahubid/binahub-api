import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase";
import { getAuthoritativeUserRole, getUserFromBearer } from "@/lib/auth-role";
import { spinBody, spinOrigin } from "@/lib/spin/http";
import { SpinError } from "@/lib/spin/intake";
import { assertActiveConsultantMembership, ConsultantMembershipError } from "./membership";

export const consultantHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
};
export const consultantJson = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: consultantHeaders });

export class ConsultantError extends Error {
  constructor(
    public code: string,
    public status = 400,
  ) {
    super(code);
  }
}

export async function consultantRPC<T = unknown>(
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const { data, error } = await createServerSupabase().rpc(name, args);
  if (error) {
    if (["42883", "42P01", "PGRST202", "PGRST205"].includes(error.code || ""))
      throw new ConsultantError(name === "consultant_ams_roster" ? "CONSULTANT_AMS_SETUP_REQUIRED" : "CONSULTANT_SETUP_REQUIRED", 503);
    const code = /CONSULTANT_[A-Z_]+/.exec(error.message)?.[0];
    if (!code) throw new ConsultantError("CONSULTANT_UNAVAILABLE", 503);
    throw new ConsultantError(
      code,
      code.includes("FORBIDDEN") ||
        code.includes("ASSIGNED") ||
        code.includes("ADMIN_REQUIRED")
        ? 403
        : code.includes("NOT_FOUND")
          ? 404
          : 409,
    );
  }
  return data as T;
}

export async function requireConsultant(req: NextRequest) {
  const auth = await getUserFromBearer(req);
  if ("error" in auth)
    throw new ConsultantError("CONSULTANT_SIGN_IN", auth.status);
  const [role, admin] = await Promise.all([
    getAuthoritativeUserRole(auth.user),
    consultantRPC<boolean>("consultant_actor", { p_actor: auth.user.id }),
  ]);
  if (role !== "admin" && role !== "consultant" && role !== "facilitator")
    throw new ConsultantError("CONSULTANT_FORBIDDEN", 403);
  if (!admin) await assertActiveConsultantMembership(auth.user.id);
  return {
    id: auth.user.id,
    role,
    isAdmin: admin,
    name: String(auth.user.user_metadata?.full_name || auth.user.email || ""),
  };
}

export async function consultantBody(req: NextRequest) {
  spinOrigin(req);
  return spinBody(req);
}

export function consultantFailure(error: unknown) {
  if (error instanceof ConsultantMembershipError)
    return consultantFailure(new ConsultantError(error.code, error.code === "CONSULTANT_FORBIDDEN" ? 403 : 503));
  if (error instanceof SpinError) {
    const status =
      error.code === "SPIN_FORBIDDEN"
        ? 403
        : error.code === "SPIN_TOO_LARGE"
          ? 413
          : 422;
    return consultantJson(
      {
        success: false,
        error: "Periksa kelengkapan jawaban dan isian Anda.",
        code: error.code,
      },
      status,
    );
  }
  if (error instanceof z.ZodError)
    return consultantJson(
      {
        success: false,
        error: "Periksa kembali isian yang diperlukan.",
        code: "CONSULTANT_INVALID",
      },
      400,
    );
  const code =
    error instanceof ConsultantError ? error.code : "CONSULTANT_UNAVAILABLE";
  const messages: Record<string, string> = {
    CONSULTANT_REFERRAL_REQUIRED: "Aktifkan kode referral dan pastikan keanggotaan konsultan sudah terverifikasi.",
    CONSULTANT_CAMPAIGN_STEP_ORDER: "Jadwal harus tetap berurutan dari email pertama hingga follow-up terakhir.",
    CONSULTANT_NO_PENDING: "Tidak ada pesan yang masih menunggu pada langkah ini.",
    CONSULTANT_NO_RECIPIENTS: "Tidak ada prospek yang memenuhi syarat. Catat izin email di Prospek Saya.",
    CONSULTANT_CONSENT_INVALID: "Periksa alamat email, tanggal persetujuan, dan riwayat berhenti berlangganan.",
    CONSULTANT_CAMPAIGN_PAST: "Pilih jadwal email pertama setelah waktu sekarang.",
    CONSULTANT_DUPLICATE_EMAIL: "Alamat email ini sudah tersimpan di Prospek Saya.",
    CONSULTANT_DUPLICATE_ADS: "CSV memuat tanggal, platform, dan kampanye yang sama lebih dari sekali.",
    CONSULTANT_SETUP_REQUIRED:
      "Portal memerlukan pembaruan database. Hubungi penanggung jawab sistem.",
    CONSULTANT_SIGN_IN: "Silakan masuk kembali untuk melanjutkan.",
    CONSULTANT_FORBIDDEN: "Akun ini belum memiliki akses konsultan yang aktif.",
    CONSULTANT_NOT_ASSIGNED:
      "Pekerjaan ini hanya dapat diubah oleh penanggung jawabnya.",
    CONSULTANT_ADMIN_REQUIRED: "Tindakan ini memerlukan admin.",
    CONSULTANT_MANAGE_IN_AMS: "Kelola keanggotaan dan persetujuan konsultan melalui AMS.",
    CONSULTANT_NOT_FOUND: "Pekerjaan tidak ditemukan.",
    CONSULTANT_RECOMMENDATION_UNAVAILABLE: "Rekomendasi awal belum dapat diperiksa. Coba lagi beberapa saat.",
    CONSULTANT_CLIENT_ANSWERS_REQUIRED: "Tinjau jawaban klien di checklist sebelum menyiapkan proposal.",
    CONSULTANT_CONFLICT:
      "Pekerjaan telah berubah. Muat versi terbaru sebelum melanjutkan.",
    CONSULTANT_SOURCE_LOCKED:
      "Jawaban konsultasi sudah dilengkapi. Hubungi admin untuk mengganti sumber.",
    CONSULTANT_INVALID_SOURCE:
      "Pengisian klien tidak sesuai dengan konsultasi ini.",
    CONSULTANT_CHECKLIST_REQUIRED:
      "Lengkapi dan selesaikan kebutuhan sebelum menyusun proposal.",
    CONSULTANT_STALE_PROPOSAL:
      "Kebutuhan telah berubah. Buat revisi proposal sebelum mengirim.",
    CONSULTANT_PROPOSAL_PRICE_REFRESH: "Buat draf baru dengan nominal lengkap dan tarif terbaru.",
    CONSULTANT_PROPOSAL_PRICE_REQUIRED: "Isi harga semua program dan komponen yang dipilih sebelum membuat draf.",
    CONSULTANT_MANUAL_PRICE_UNEXPECTED: "Perbarui pilihan program. Harga manual hanya berlaku untuk program yang perlu dihitung manual.",
    CONSULTANT_MANUAL_BASE_CHANGED: "Harga acuan program kustom sudah tercatat untuk durasi dan jumlah peserta ini. Ubah harga penawaran pada revisi.",
    CONSULTANT_OFFER_PRICE_INVALID: "Harga penawaran harus lebih dari Rp0 dan tidak boleh melebihi harga acuan program.",
    CONSULTANT_DISCOUNT_REVIEW_UNNECESSARY: "Diskon pada revisi ini masih dalam batas kewenangan konsultan.",
    CONSULTANT_DISCOUNT_APPROVAL_REQUIRED: "Diskon di atas 20% harus disetujui CEO sebelum proposal dapat diunduh dan dikirim.",
    CONSULTANT_DISCOUNT_ALREADY_REQUESTED: "Revisi ini sudah diajukan. Pantau statusnya di riwayat proposal.",
    CONSULTANT_DISCOUNT_ALREADY_DECIDED: "Keputusan revisi ini sudah tercatat.",
    CONSULTANT_DISCOUNT_APPROVER_FORBIDDEN: "Keputusan ini hanya dapat dicatat oleh akun CEO yang ditetapkan.",
    CONSULTANT_DOCUMENT_AGREEMENT_REQUIRED: "Konfirmasi proposal dan jadwal di tab Kesepakatan sebelum membuat dokumen.",
    CONSULTANT_DOCUMENT_SKP_REQUIRED: "Simpan SKP dan termin pembayaran sebelum membuat dokumen ini.",
    CONSULTANT_DOCUMENT_TERM_UNAVAILABLE: "Termin ini tidak tersedia untuk dokumen yang dipilih.",
    CONSULTANT_DOCUMENT_TERM_TOTAL: "Jumlah semua termin harus sama dengan nilai proposal yang disepakati.",
    CONSULTANT_DOCUMENT_INVOICE_TOTAL: "Jumlah seluruh baris tagihan harus sama dengan nilai termin di SKP.",
    CONSULTANT_DOCUMENT_INVOICE_DATE: "Tanggal invoice tidak boleh setelah jatuh tempo termin.",
    CONSULTANT_DOCUMENT_BANK_REQUIRED: "Lengkapi nama bank, nomor rekening, dan nama pemilik rekening.",
    CONSULTANT_DOCUMENT_SIGNATURE_REQUIRED: "Ajukan SKP dan tunggu tanda tangan admin sebelum mengirim.",
    CONSULTANT_DOCUMENT_SIGNER_FORBIDDEN: "Tanda tangan SKP tersedia untuk akun admin yang ditunjuk BinaHub.",
    CONSULTANT_DOCUMENT_RETURNED_SKP_REQUIRED: "Unggah SKP yang sudah ditandatangani klien sebelum mengirim dokumen berikutnya.",
    CONSULTANT_DOCUMENT_RETURNED_BAP_REQUIRED: "Unggah BAP yang sudah ditandatangani untuk termin ini sebelum mengirim Invoice.",
    CONSULTANT_DOCUMENT_SEND_REQUIRED: "Kirim dokumen ke klien sebelum mengunggah PDF yang dikembalikan.",
    CONSULTANT_DOCUMENT_RECIPIENT_CHANGED: "Alamat email klien atau konsultan belum sesuai. Periksa kontak dan tinjau ulang pengiriman.",
    CONSULTANT_DOCUMENT_LOCKED: "Dokumen ini sudah diajukan atau diterbitkan. Muat ulang untuk melihat statusnya.",
    CONSULTANT_DOCUMENT_STORAGE: "Penyimpanan dokumen sedang tidak tersedia. Coba lagi.",
    CONSULTANT_DOCUMENT_PDF_TOO_LARGE: "Ukuran PDF maksimal 4 MB.",
    CONSULTANT_DOCUMENT_SOURCE_CHANGED: "SKP berubah. Muat ulang dan tinjau draf berdasarkan SKP terbaru.",
    CONSULTANT_DOCUMENT_PLACEHOLDER: "Pertahankan penanda nilai dan termin masing-masing sekali agar angka tercetak dari data yang benar.",
    CONSULTANT_DOCUMENT_NUMBER_TAKEN: "Nomor ini sudah dipakai untuk dokumen lain.",
    CONSULTANT_DELIVERY_AGREEMENT_REQUIRED: "Simpan kesepakatan pelaksanaan dan tanggal untuk proposal terbaru sebelum serah terima.",
    CONSULTANT_PROPOSAL_REQUIRED:
      "Siapkan proposal yang sesuai sebelum melanjutkan.",
    CONSULTANT_PROGRAM_UNAVAILABLE:
      "Program tidak tersedia untuk kebutuhan ini. Khusus SS-27, pastikan klien sudah memilih pendekatan spiritual pada checklist.",
    CONSULTANT_CLOSED:
      "Peluang sudah ditutup. Tinjau tahapnya sebelum menjadwalkan pesan.",
    CONSULTANT_SEND_IN_FLIGHT:
      "Pengiriman sedang diproses. Coba lagi setelah hasilnya tercatat.",
    CONSULTANT_INVALID_MEMBER:
      "Pilih konsultan dengan akun dan akses yang sesuai.",
    CONSULTANT_AMS_REQUIRED:
      "Akun ini belum tercatat sebagai associate aktif di AMS dengan email yang sama.",
    CONSULTANT_AMS_UNAVAILABLE:
      "Daftar akun AMS belum dapat diperiksa. Coba lagi beberapa saat.",
    CONSULTANT_AMS_SETUP_REQUIRED:
      "Daftar konsultan belum siap. Hubungi admin BinaHub untuk melengkapi integrasi AMS.",
    CONSULTANT_EMAIL_SETUP:
      "Pengiriman email bisnis belum siap. Hubungi admin untuk memeriksa koneksinya.",
    CONSULTANT_MATERIAL_UNAVAILABLE:
      "Dokumen ini belum diunggah. Hubungi admin BinaHub.",
    CONSULTANT_MATERIAL_PAGE_NOT_FOUND: "Halaman dokumen tidak ditemukan.",
    CONSULTANT_MATERIAL_READ_ONLY:
      "Dokumen ini tersedia untuk dibaca di portal.",
    CONSULTANT_INVALID_PDF:
      "Pilih dokumen PDF yang valid dengan ukuran maksimal 4 MB.",
  };
  return consultantJson(
    {
      success: false,
      code,
      error:
        messages[code] ||
        "Pekerjaan belum dapat diproses. Coba lagi setelah memperbarui data.",
    },
    error instanceof ConsultantError ? error.status : 503,
  );
}
