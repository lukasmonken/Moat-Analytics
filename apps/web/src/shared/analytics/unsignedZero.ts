/** Evita "-0,00" quando o valor arredonda para zero na precisão exibida. */
export function unsignedZero(value: number, precision = 0.01) {
  return Math.abs(value) < precision / 2 ? 0 : value;
}
