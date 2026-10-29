const rupiah = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
})

/** Whole rupiah the way Indonesians write it: `Rp 1.400.000`. */
export function formatRupiah(amount: number): string {
  return rupiah.format(amount)
}
