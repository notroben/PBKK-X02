/**
 * Every piece of user-facing text, in Bahasa Indonesia (decision D7). Keeping it in one place means
 * the copy, including its tone (informal "kamu"), can be revised without touching components.
 * There is deliberately no i18n library: the product speaks one language.
 */
export const id = {
  brand: 'FotoMpel',
  nav: {
    home: 'Beranda',
    login: 'Masuk',
    register: 'Daftar',
    logout: 'Keluar',
    staff: 'Area staf',
  },
  common: {
    loading: 'Memuat…',
  },
  home: {
    eyebrow: 'Booking photobooth untuk acaramu',
    title: 'Pesan photobooth tanpa chat bolak-balik',
    lead: 'Pilih paket, cek tanggal yang masih kosong, lalu kunci tanggalnya. Semuanya di satu tempat.',
    soon: 'Katalog paket dan kalender tanggal menyusul di fase berikutnya.',
    register: 'Daftar sekarang',
    login: 'Sudah punya akun? Masuk',
    greeting: (name: string) => `Halo, ${name}!`,
    signedIn: 'Kamu sudah masuk. Katalog dan pemesanan menyusul di fase berikutnya.',
  },
  auth: {
    loginTitle: 'Masuk ke FotoMpel',
    loginLead: 'Masuk untuk melihat dan mengelola pesananmu.',
    registerTitle: 'Buat akun FotoMpel',
    registerLead: 'Satu akun untuk memesan dan memantau pembayaranmu.',
    email: 'Email',
    password: 'Kata sandi',
    fullName: 'Nama lengkap',
    whatsapp: 'Nomor WhatsApp',
    whatsappHint: 'Contoh: 0812 3456 7890. Dipakai tim kami untuk menghubungimu soal pesanan.',
    passwordHint: 'Minimal 10 karakter, dengan huruf dan angka.',
    loginSubmit: 'Masuk',
    loginBusy: 'Masuk…',
    registerSubmit: 'Daftar',
    registerBusy: 'Mendaftar…',
    noAccount: 'Belum punya akun?',
    hasAccount: 'Sudah punya akun?',
  },
  staff: {
    title: 'Area staf',
    lead: 'Daftar pesanan dan antrean verifikasi pembayaran menyusul di fase berikutnya.',
    signedInAs: (name: string, role: string) => `Masuk sebagai ${name} (${role}).`,
  },
  roles: {
    customer: 'pelanggan',
    operator: 'operator',
    admin: 'admin',
  },
  forbidden: {
    title: 'Kamu tidak punya akses',
    body: 'Halaman ini khusus staf FotoMpel. Kalau menurutmu ini keliru, hubungi admin.',
    back: 'Kembali ke beranda',
  },
  notFound: {
    title: 'Halaman tidak ditemukan',
    body: 'Alamat yang kamu tuju tidak ada. Mungkin salah ketik, atau halamannya sudah pindah.',
    back: 'Kembali ke beranda',
    mascot: 'Ilustrasi Tompel menyusul',
  },
  apiStatus: {
    label: 'Status API',
    checking: 'memeriksa…',
    up: 'tersambung',
    down: 'tidak terjangkau',
  },
  footer: {
    copyright: '© 2026 FotoMpel',
  },
  /**
   * What each API error code means to a person. The API sends a stable `code` and an English
   * message for developers; this is where a code becomes a sentence for the customer.
   */
  errors: {
    /** Failures that concern the whole request. */
    codes: {
      INVALID_CREDENTIALS: 'Email atau kata sandi salah.',
      EMAIL_TAKEN: 'Email ini sudah terdaftar. Coba masuk, atau pakai email lain.',
      ACCOUNT_DISABLED: 'Akunmu sedang dinonaktifkan. Hubungi admin FotoMpel.',
      TOO_MANY_REQUESTS: 'Terlalu banyak percobaan. Tunggu sebentar, lalu coba lagi.',
      NETWORK_ERROR: 'Tidak bisa terhubung ke server. Periksa koneksimu, lalu coba lagi.',
      UNAUTHORIZED: 'Sesi loginmu sudah berakhir. Silakan masuk lagi.',
      FORBIDDEN: 'Kamu tidak punya izin untuk ini.',
      VALIDATION_FAILED: 'Ada isian yang belum benar. Periksa lagi, ya.',
      INTERNAL_ERROR: 'Ada gangguan di server kami. Coba lagi sebentar lagi.',
    },
    /** Used when the code is not in the table above. */
    unknown: 'Terjadi kesalahan. Coba lagi.',
    /** Failures of one field: field → code → sentence. */
    fields: {
      email: {
        IS_EMAIL: 'Format email belum benar.',
        MAX_LENGTH: 'Email terlalu panjang.',
        EMAIL_TAKEN: 'Email ini sudah terdaftar. Coba masuk, atau pakai email lain.',
      },
      password: {
        MIN_LENGTH: 'Kata sandi minimal 10 karakter.',
        MAX_LENGTH: 'Kata sandi maksimal 128 karakter.',
        NEEDS_LETTER: 'Kata sandi harus mengandung huruf.',
        NEEDS_DIGIT: 'Kata sandi harus mengandung angka.',
      },
      fullName: {
        MIN_LENGTH: 'Nama minimal 2 karakter.',
        MAX_LENGTH: 'Nama maksimal 100 karakter.',
      },
      whatsapp: {
        INVALID_WHATSAPP: 'Nomor WhatsApp belum benar. Contoh: 0812 3456 7890.',
      },
    },
  },
} as const
