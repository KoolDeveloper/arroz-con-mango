import { drizzle } from 'drizzle-orm/d1';
import { asc, eq } from 'drizzle-orm';
import { error, redirect } from '@sveltejs/kit';
import { tallerPasos, talleres } from '$lib/server/db/schema';
import { renderMarkdown } from '$lib/markdown';
import { compraDe } from '$lib/server/talleres';

export const load = async ({ params, platform, locals, url }) => {
	const d1 = platform?.env?.therapist_db;
	if (!d1) error(500, 'Base de datos no conectada');
	const db = drizzle(d1);
	const indice = `/aplicacion/talleres/${params.id}`;

	const [taller] = await db
		.select({
			id: talleres.id,
			nombre: talleres.nombre,
			precio: talleres.precio,
			publicado: talleres.publicado
		})
		.from(talleres)
		.where(eq(talleres.id, params.id));
	if (!taller) error(404, 'Taller no encontrado');

	// Gratis y publicado: lo ve cualquiera. Si no, hace falta sesión y compra aprobada;
	// si falta, se manda al taller (donde está el botón de compra).
	const gratis = taller.precio === 0 && taller.publicado;
	if (!gratis) {
		if (!locals.usuario) {
			redirect(303, `/auth/login?redirectTo=${encodeURIComponent(url.pathname)}`);
		}
		const compra = await compraDe(d1, locals.usuario.id, taller.id);
		if (compra?.estado !== 'aprobado') redirect(303, indice);
	}

	// Solo títulos: el índice y los botones anterior/siguiente no necesitan el texto
	const pasos = await db
		.select({ id: tallerPasos.id, titulo: tallerPasos.titulo })
		.from(tallerPasos)
		.where(eq(tallerPasos.tallerId, taller.id))
		.orderBy(asc(tallerPasos.orden), asc(tallerPasos.id));

	// El segmento de la URL es la posición del paso (1, 2, 3…)
	const n = /^[1-9]\d{0,3}$/.test(params.paso) ? Number(params.paso) : 0;
	const actual = pasos[n - 1];
	if (!actual) error(404, 'Paso no encontrado');

	const [fila] = await db
		.select({ html: tallerPasos.contenidoHtml, md: tallerPasos.contenido })
		.from(tallerPasos)
		.where(eq(tallerPasos.id, actual.id));

	// Pasos migrados sin HTML: se renderiza una sola vez y queda guardado
	let html = fila?.html ?? '';
	if (!html && fila?.md) {
		html = renderMarkdown(fila.md);
		await db.update(tallerPasos).set({ contenidoHtml: html }).where(eq(tallerPasos.id, actual.id));
	}

	return {
		usuario: locals.usuario,
		taller: { id: taller.id, nombre: taller.nombre },
		pasos,
		n,
		titulo: actual.titulo,
		html
	};
};
