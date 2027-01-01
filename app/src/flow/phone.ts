/** Turn a typed number into E.164. Assumes Australia for local numbers (04xx xxx xxx). */
export function normalisePhone(input: string): string {
  const digits = input.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  if (digits.startsWith('0')) return '+61' + digits.slice(1);
  if (digits.startsWith('61')) return '+' + digits;
  return '+' + digits;
}
