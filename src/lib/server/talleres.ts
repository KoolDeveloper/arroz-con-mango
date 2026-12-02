import { drizzle } from 'drizzle-orm/d1';
import { and, eq } from 'drizzle-orm';
import { usuariosTalleres } from '$lib/server/db/schema';

export type D1 = App.Platform['env']['therapist_db'];

/** Compra de un usuario para un taller (null si nunca intentó comprarlo). */
export async function compraDe(d1: D1, usuarioId: string, tallerId: string) {
	const [compra] = await drizzle(d1)
		.select({ estado: usuariosTalleres.estado })
		.from(usuariosTalleres)
		.where(and(eq(usuariosTalleres.usuarioId, usuarioId), eq(usuariosTalleres.tallerId, tallerId)));
	return compra ?? null;
}
