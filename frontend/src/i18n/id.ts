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
  },
  home: {
    eyebrow: 'Booking photobooth untuk acaramu',
    title: 'Pesan photobooth tanpa chat bolak-balik',
    lead: 'Pilih paket, cek tanggal yang masih kosong, lalu kunci tanggalnya. Semuanya di satu tempat.',
    soon: 'Katalog paket dan kalender tanggal menyusul di fase berikutnya.',
    register: 'Daftar sekarang',
    login: 'Sudah punya akun? Masuk',
  },
  auth: {
    loginTitle: 'Masuk ke FotoMpel',
    registerTitle: 'Buat akun FotoMpel',
    comingSoon: 'Formulirnya menyusul di fase berikutnya.',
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
} as const
