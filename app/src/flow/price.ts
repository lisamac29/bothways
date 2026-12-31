/** "A$79" or "A$12.99". Bothways charges the total price, so there is nothing to add. */
export function formatPrice({ amountCents, currency }: { amountCents: number; currency: string }): string {
  const symbol = currency === 'aud' ? 'A$' : `${currency.toUpperCase()} `;
  return symbol + (amountCents % 100 ? (amountCents / 100).toFixed(2) : String(amountCents / 100));
}

export function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' });
}
