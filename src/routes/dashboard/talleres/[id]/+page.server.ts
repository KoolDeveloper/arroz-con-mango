import { drizzle } from 'drizzle-orm/d1';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { error, fail, redirect } from '@sveltejs/kit';
import { talleres, tallerPasos, usuarios, usuariosTalleres } from '$lib/server/db/schema';
import { emailValido, normalizarEmail } from '$lib/server/auth';
import { CONFIRMACION_GRATIS, validarTaller } from '$lib/talleres';

export const load = async ({ params, platform }) => {
	const d1 = platform?.env?.therapist_db;
	if (!d1) throw new Error('Base de datos no conectada');
	if (params.id === 'nuevo') return { taller: null, pasos: [], accesos: [] };

	const db = drizzle(d1);
	const [taller] = await db
		.select({
			id: talleres.id,
			nombre: talleres.nombre,
			precio: talleres.precio,
			descripcion: talleres.descripcion,
			publicado: talleres.publicado
		})
		.from(talleres)
		.where(eq(talleres.id, params.id));
	if (!taller) error(404, 'Taller no encontrado');

	const pasos = await db
		.select({
			id: tallerPasos.id,
			titulo: tallerPasos.titulo,
			largo: sql<number>`length(${tallerPasos.contenido})`
		})
		.from(tallerPasos)
		.where(eq(tallerPasos.tallerId, taller.id))
		.orderBy(asc(tallerPasos.orden));

	const accesos = await db
		.select({
			usuarioId: usuarios.id,
			nombre: usuarios.nombre,
			email: usuarios.email,
			estado: usuariosTalleres.estado,
			creadoEn: usuariosTalleres.creadoEn,
			aprobadoEn: usuariosTalleres.aprobadoEn
		})
		.from(usuariosTalleres)
		.innerJoin(usuarios, eq(usuariosTalleres.usuarioId, usuarios.id))
		.where(eq(usuariosTalleres.tallerId, taller.id))
		.orderBy(desc(usuariosTalleres.creadoEn));

	return { taller, pasos, accesos };
};

export const actions = {
	guardar: async ({ params, request, platform }) => {
		const d1 = platform?.env?.therapist_db;
		if (!d1) return fail(500, { error: 'DB no conectada' });
		const db = drizzle(d1);

		const form = await request.formData();
		const nombre = form.get('nombre')?.toString().trim() ?? '';
		const precioTexto = form.get('precio')?.toString().trim() ?? '';
		const precio = precioTexto === '' ? NaN : Number(precioTexto); // vacío no es 0 (gratis)
		const descripcion = form.get('descripcion')?.toString().trim() ?? '';
		const publicado = form.get('publicado') === 'on';

		if (!nombre) return fail(400, { error: 'El nombre es obligatorio.' });
		if (!Number.isInteger(precio) || precio < 0) {
			return fail(400, { error: 'El precio debe ser un número entero (COP). Usa 0 para gratis.' });
		}

		// Gratis + publicado = contenido abierto a cualquiera, sin login. Se pide confirmar al
		// publicarlo así (no en cada guardado). Se valida aquí: el aviso del navegador no basta.
		if (precio === 0 && publicado) {
			const [previo] =
				params.id === 'nuevo'
					? []
					: await db
							.select({ precio: talleres.precio, publicado: talleres.publicado })
							.from(talleres)
							.where(eq(talleres.id, params.id));
			const yaEraPublicoGratis = previo?.precio === 0 && previo.publicado;
			if (!yaEraPublicoGratis && form.get('confirmarGratis')?.toString() !== CONFIRMACION_GRATIS) {
				return fail(400, {
					error: `Un taller gratis y publicado lo ve cualquiera sin iniciar sesión. Para confirmarlo escribe ${CONFIRMACION_GRATIS} cuando se te pida.`
				});
			}
		}

		const errorLimite = validarTaller({ nombre, descripcion });
		if (errorLimite) return fail(400, { error: errorLimite });

		const datos = {
			nombre,
			precio,
			descripcion,
			publicado,
			actualizadoEn: new Date()
		};

		if (params.id === 'nuevo') {
			const [nuevo] = await db.insert(talleres).values(datos).returning({ id: talleres.id });
			// Un taller nuevo empieza sin pasos: se agregan desde su página
			redirect(303, `/dashboard/talleres/${nuevo.id}?guardado=1`);
		}

		await db.update(talleres).set(datos).where(eq(talleres.id, params.id));
		return { guardado: true };
	},

	/** Sube o baja un paso intercambiando su `orden` con el vecino. */
	moverPaso: async ({ params, request, platform }) => {
		const d1 = platform?.env?.therapist_db;
		if (!d1) return fail(500, { error: 'DB no conectada' });
		const db = drizzle(d1);
		const form = await request.formData();
		const pasoId = form.get('pasoId')?.toString();
		const dir = form.get('dir') === 'arriba' ? -1 : 1;

		const lista = await db
			.select({ id: tallerPasos.id, orden: tallerPasos.orden })
			.from(tallerPasos)
			.where(eq(tallerPasos.tallerId, params.id))
			.orderBy(asc(tallerPasos.orden), asc(tallerPasos.id));
		const i = lista.findIndex((p) => p.id === pasoId);
		const j = i + dir;
		if (i < 0 || j < 0 || j >= lista.length) return { success: true };

		// Se renumera toda la lista (máx. 60): evita empates si dos pasos comparten `orden`
		const nueva = [...lista];
		[nueva[i], nueva[j]] = [nueva[j], nueva[i]];
		await d1.batch(
			nueva.map((p, k) =>
				d1.prepare('UPDATE taller_pasos SET orden = ? WHERE id = ?').bind(k + 1, p.id)
			)
		);
		return { success: true };
	},

	eliminarPaso: async ({ params, request, platform }) => {
		const d1 = platform?.env?.therapist_db;
		if (!d1) return fail(500, { error: 'DB no conectada' });
		const pasoId = (await request.formData()).get('pasoId')?.toString();
		if (!pasoId) return fail(400, { error: 'Paso requerido.' });
		await drizzle(d1)
			.delete(tallerPasos)
			.where(and(eq(tallerPasos.id, pasoId), eq(tallerPasos.tallerId, params.id)));
		return { success: true };
	},

	/** Da acceso manual (cortesía, transferencia, etc.). Crea el usuario si no existe:
	 *  al registrarse con ese correo heredará el acceso. */
	darAcceso: async ({ params, request, platform }) => {
		const d1 = platform?.env?.therapist_db;
		if (!d1) return fail(500, { error: 'DB no conectada' });
		const db = drizzle(d1);

		const email = normalizarEmail((await request.formData()).get('email')?.toString());
		if (!emailValido(email)) return fail(400, { errorAcceso: 'Correo inválido.' });

		const [usuario] = await db
			.insert(usuarios)
			.values({ nombre: email.split('@')[0], email })
			.onConflictDoUpdate({ target: usuarios.email, set: { email } })
			.returning({ id: usuarios.id });

		await db
			.insert(usuariosTalleres)
			.values({
				usuarioId: usuario.id,
				tallerId: params.id,
				estado: 'aprobado',
				aprobadoEn: new Date()
			})
			.onConflictDoUpdate({
				target: [usuariosTalleres.usuarioId, usuariosTalleres.tallerId],
				set: { estado: 'aprobado', aprobadoEn: new Date() }
			});

		return { accesoOk: `Acceso otorgado a ${email}.` };
	},

	quitarAcceso: async ({ params, request, platform }) => {
		const d1 = platform?.env?.therapist_db;
		if (!d1) return fail(500, { error: 'DB no conectada' });
		const usuarioId = (await request.formData()).get('usuarioId')?.toString();
		if (!usuarioId) return fail(400, { errorAcceso: 'Usuario requerido.' });

		await drizzle(d1)
			.update(usuariosTalleres)
			.set({ estado: 'rechazado', aprobadoEn: null })
			.where(
				and(eq(usuariosTalleres.usuarioId, usuarioId), eq(usuariosTalleres.tallerId, params.id))
			);
		return { accesoOk: 'Acceso revocado.' };
	}
};
