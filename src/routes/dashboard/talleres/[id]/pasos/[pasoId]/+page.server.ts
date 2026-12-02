import { drizzle } from 'drizzle-orm/d1';
import { and, eq, sql } from 'drizzle-orm';
import { error, fail, redirect } from '@sveltejs/kit';
import { tallerPasos, talleres } from '$lib/server/db/schema';
import { renderMarkdown } from '$lib/markdown';
import { LIMITES_TALLER, validarPaso } from '$lib/talleres';

export const load = async ({ params, platform }) => {
	const d1 = platform?.env?.therapist_db;
	if (!d1) throw new Error('Base de datos no conectada');
	const db = drizzle(d1);

	const [taller] = await db
		.select({ id: talleres.id, nombre: talleres.nombre })
		.from(talleres)
		.where(eq(talleres.id, params.id));
	if (!taller) error(404, 'Taller no encontrado');
	if (params.pasoId === 'nuevo') return { taller, paso: null };

	const [paso] = await db
		.select({ id: tallerPasos.id, titulo: tallerPasos.titulo, contenido: tallerPasos.contenido })
		.from(tallerPasos)
		.where(and(eq(tallerPasos.id, params.pasoId), eq(tallerPasos.tallerId, taller.id)));
	if (!paso) error(404, 'Paso no encontrado');
	return { taller, paso };
};

export const actions = {
	guardar: async ({ params, request, platform }) => {
		const d1 = platform?.env?.therapist_db;
		if (!d1) return fail(500, { error: 'DB no conectada' });
		const db = drizzle(d1);

		const form = await request.formData();
		const titulo = form.get('titulo')?.toString().trim() ?? '';
		const contenido = form.get('contenido')?.toString() ?? '';

		// Antes de renderizar: es el render lo que revienta la CPU en contenidos largos
		const errorLimite = validarPaso({ titulo, contenido });
		if (errorLimite) return fail(400, { error: errorLimite });

		// Se renderiza una sola vez aquí y no en cada visita de los compradores
		const datos = {
			titulo,
			contenido,
			contenidoHtml: renderMarkdown(contenido),
			actualizadoEn: new Date()
		};

		if (params.pasoId === 'nuevo') {
			const [{ total, maximo }] = await db
				.select({
					total: sql<number>`count(*)`,
					maximo: sql<number>`coalesce(max(${tallerPasos.orden}), 0)`
				})
				.from(tallerPasos)
				.where(eq(tallerPasos.tallerId, params.id));
			if (total >= LIMITES_TALLER.pasos) {
				return fail(400, { error: `Un taller admite máximo ${LIMITES_TALLER.pasos} pasos.` });
			}
			const [nuevo] = await db
				.insert(tallerPasos)
				.values({ ...datos, tallerId: params.id, orden: maximo + 1 })
				.returning({ id: tallerPasos.id });
			await db
				.update(talleres)
				.set({ actualizadoEn: new Date() })
				.where(eq(talleres.id, params.id));
			redirect(303, `/dashboard/talleres/${params.id}/pasos/${nuevo.id}?guardado=1`);
		}

		const [actualizado] = await db
			.update(tallerPasos)
			.set(datos)
			.where(and(eq(tallerPasos.id, params.pasoId), eq(tallerPasos.tallerId, params.id)))
			.returning({ id: tallerPasos.id });
		if (!actualizado) return fail(404, { error: 'Paso no encontrado.' });
		await db.update(talleres).set({ actualizadoEn: new Date() }).where(eq(talleres.id, params.id));
		return { guardado: true };
	}
};
