// Un contrato puede ser de varias personas: el cliente titular y sus
// copropietarios (CoOwner). Durante meses solo se mostraban en el PDF del
// contrato, así que quien capturaba a la segunda persona creía que no se
// había guardado (V469: Melissa Cepeda Rosas y Servando Purata Cruz).

interface Persona { firstName: string; lastName: string }

const nombre = (p: Persona) => `${p.firstName} ${p.lastName}`.trim();

/** "Ana", "Ana y Luis", "Ana, Luis y Eva". */
export function unirNombres(personas: Persona[]): string {
  const n = personas.map(nombre).filter(Boolean);
  if (n.length <= 1) return n[0] ?? '';
  return `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}`;
}

/** Titular y copropietarios en una sola línea, para listas y encabezados. */
export function titularesDelContrato(client: Persona | null | undefined, coOwners: Persona[] = []): string {
  return unirNombres([...(client ? [client] : []), ...coOwners]);
}
