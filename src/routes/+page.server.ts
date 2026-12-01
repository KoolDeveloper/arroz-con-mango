import { drizzle } from 'drizzle-orm/d1';
import { eq, and, or, isNull, lt, gt, inArray, asc, desc, sql } from 'drizzle-orm';
import { franjas, tiposCita, usuarios, citas, talleres } from '$lib/server/db/schema';
import { fail, redirect } from '@sveltejs/kit';
import { emailValido, normalizarEmail } from '$lib/server/auth';
import {
	crearOrdenPayPal,
	crearPreferenciaMercadoPago,
	getBaseUrl,
	liberarCita,
	PagoError,
	paypalDisponible,
	type MetodoPago
} from '$lib/server/payments';

const BLOQUEO_MS = 15 * 60 * 1000; // tiempo para pagar antes de liberar el horario
const MAX_FRANJAS = 12; // tope defensivo: ningún servicio dura tanto
const MAX_NOMBRE = 100;
const MAX_NOTAS = 1000;

/** Fecha ('YYYY-MM-DD') y hora ('HH:mm') actuales en Colombia. */
function ahoraEnBogota() {
	const ahora = new Date();
	return {
		fecha: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(ahora),
		hora: new Intl.DateTimeFormat('en-GB', {
			timeZone: 'America/Bogota',
			hour: '2-digit',
			minute: '2-digit',
			hour12: false
		}).format(ahora)
	};
}

/** Franjas reservables: libres, sin bloqueo vigente y en el futuro. */
function franjaReservable(ahoraMs: number) {
	const { fecha, hora } = ahoraEnBogota();
	return and(
		eq(franjas.available, true),
		or(isNull(franjas.lockedUntil), lt(franjas.lockedUntil, ahoraMs)),
		or(gt(franjas.date, fecha), and(eq(franjas.date, fecha), gt(franjas.startTime, hora)))
	);
}

export const load = async ({ platform }) => {
	const d1 = platform?.env?.therapist_db;
	if (!d1) throw new Error('Base de datos no conectada');

	const db = drizzle(d1);

	// Un solo viaje a D1 y solo las columnas que se muestran (nada de citaId ni bloqueos)
	const [franjasDisponibles, serviciosActivos, talleresDestacados] = await db.batch([
		db
			.select({
				id: franjas.id,
				date: franjas.date,
				startTime: franjas.startTime,
				endTime: franjas.endTime,
				available: franjas.available
			})
			.from(franjas)
			.where(franjaReservable(Date.now()))
			.orderBy(asc(franjas.date), asc(franjas.startTime)),
		db.select().from(tiposCita).where(eq(tiposCita.activo, true)),
		// Vitrina de la landing: solo 3 filas y las columnas que se muestran (nunca el contenido)
		db
			.select({
				id: talleres.id,
				nombre: talleres.nombre,
				precio: talleres.precio,
				descripcion: talleres.descripcion
			})
			.from(talleres)
			.where(eq(talleres.publicado, true))
			.orderBy(desc(talleres.creadoEn))
			.limit(3)
	]);

	return {
		franjas: franjasDisponibles,
		tiposCita: serviciosActivos,
		talleres: talleresDestacados,
		paypalHabilitado: paypalDisponible(platform?.env)
	};
};

/** IDs de franjas enviados por el cliente: un arreglo corto de strings sin repetir. */
function parsearFranjasIds(raw: string | undefined): string[] | null {
	try {
		const valor: unknown = JSON.parse(raw ?? '');
		if (
			Array.isArray(valor) &&
			valor.length > 0 &&
			valor.length <= MAX_FRANJAS &&
			valor.every((v) => typeof v === 'string' && v.length <= 64) &&
			new Set(valor).size === valor.length
		) {
			return valor;
		}
	} catch {
		/* JSON inválido */
	}
	return null;
}

/** Las franjas forman un bloque continuo del mismo día. */
function sonConsecutivas(lista: { date: string; startTime: string; endTime: string }[]) {
	const orden = [...lista].sort((a, b) => a.startTime.localeCompare(b.startTime));
	return orden.every(
		(f, i) => i === 0 || (f.date === orden[0].date && orden[i - 1].endTime === f.startTime)
	);
}

export const actions = {
	reservar: async ({ request, platform, url, locals }) => {
		const d1 = platform?.env?.therapist_db;
		if (!d1) return fail(500, { error: 'Base de datos no conectada.' });
		const db = drizzle(d1);

		const formData = await request.formData();
		const texto = (k: string) => formData.get(k)?.toString().trim() ?? '';

		const franjasIds = parsearFranjasIds(formData.get('franjasIds')?.toString());
		const tipoCitaId = texto('tipoCitaId');
		const nombre = texto('nombre').slice(0, MAX_NOMBRE);
		const email = normalizarEmail(texto('email'));
		const indicativo = texto('indicativo') || '+57';
		const telefono = indicativo + texto('telefono');
		const notasCliente = texto('notasCliente').slice(0, MAX_NOTAS) || null;
		const metodoPago: MetodoPago = texto('metodoPago') === 'paypal' ? 'paypal' : 'mercadopago';

		if (!/^\+\d{1,4}$/.test(indicativo) || !/^\+?[0-9\s-]{7,20}$/.test(telefono)) {
			return fail(400, { error: 'Por favor ingresa un número de teléfono válido.' });
		}
		if (!tipoCitaId || !nombre || !emailValido(email)) {
			return fail(400, { error: 'Por favor completa todos tus datos de contacto.' });
		}
		if (!franjasIds) {
			return fail(400, { error: 'Debes seleccionar un horario válido.' });
		}

		const ahora = Date.now();
		const bloqueoHasta = ahora + BLOQUEO_MS;

		try {
			// 1. Servicio activo y duración (el precio siempre sale de la DB, nunca del cliente)
			const [servicio] = await db
				.select({
					id: tiposCita.id,
					nombre: tiposCita.nombre,
					precio: tiposCita.precio,
					duracionFranjas: tiposCita.duracionFranjas
				})
				.from(tiposCita)
				.where(and(eq(tiposCita.id, tipoCitaId), eq(tiposCita.activo, true)));

			if (!servicio || franjasIds.length !== servicio.duracionFranjas) {
				return fail(400, { error: 'El tipo de cita seleccionado no coincide con los bloques.' });
			}

			// 2. Usuario por email. La reserva no exige login, así que a una cuenta existente
			// solo se le completan datos vacíos; nombre y teléfono de esta reserva van en la cita.
			const esElMismoUsuario = locals.usuario?.email === email;
			const [usuario] = await db
				.insert(usuarios)
				.values({ nombre, email, telefono })
				.onConflictDoUpdate({
					target: usuarios.email,
					set: esElMismoUsuario
						? { nombre, telefono }
						: { telefono: sql`coalesce(${usuarios.telefono}, excluded.telefono)` }
				})
				.returning({ id: usuarios.id });

			// 3. Cita + bloqueo atómico: el UPDATE solo toma franjas que sigan libres, así dos
			// personas no pueden quedarse con el mismo horario aunque reserven al mismo tiempo.
			const citaId = crypto.randomUUID();
			const [, bloqueadas] = await db.batch([
				db.insert(citas).values({
					id: citaId,
					usuarioId: usuario.id,
					tipoCitaId: servicio.id,
					estadoCita: 'pendiente',
					estadoPago: 'pendiente',
					notasCliente,
					nombreContacto: nombre,
					telefonoContacto: telefono
				}),
				db
					.update(franjas)
					.set({ lockedUntil: bloqueoHasta, citaId })
					.where(and(inArray(franjas.id, franjasIds), franjaReservable(ahora)))
					.returning({ date: franjas.date, startTime: franjas.startTime, endTime: franjas.endTime })
			]);

			const completas = bloqueadas.length === franjasIds.length;
			if (!completas || !sonConsecutivas(bloqueadas)) {
				await db.batch([
					db
						.update(franjas)
						.set({ lockedUntil: null, citaId: null })
						.where(eq(franjas.citaId, citaId)),
					db.delete(citas).where(eq(citas.id, citaId))
				]);
				return completas
					? fail(400, { error: 'Debes seleccionar un horario válido.' })
					: fail(409, { error: 'Este horario acaba de ser ocupado. Elige otro.' });
			}

			// 4. Crear el pago con la pasarela elegida
			const inicio = [...bloqueadas].sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
			const baseUrl = getBaseUrl(url.origin, platform?.env);
			const item = {
				id: servicio.id,
				titulo: `${servicio.nombre} (${inicio.date} ${inicio.startTime})`,
				precioCop: servicio.precio,
				tipo: 'cita' as const,
				referencia: citaId,
				nombre,
				email,
				desde: ahora,
				hasta: bloqueoHasta
			};

			let checkoutUrl: string;
			try {
				checkoutUrl =
					metodoPago === 'paypal'
						? await crearOrdenPayPal(item, baseUrl, platform?.env)
						: await crearPreferenciaMercadoPago(item, baseUrl, platform?.env);
			} catch (err) {
				// Revertir bloqueo si la pasarela falla
				await liberarCita(d1, citaId);
				console.error('Error creando pago:', err);
				const msg = err instanceof PagoError ? err.message : 'Error con la pasarela de pagos.';
				return fail(502, { error: msg });
			}

			// 5. Redirección oficial
			redirect(303, checkoutUrl);
		} catch (err) {
			// Evita que un error inesperado cuelgue la UI sin dar respuesta
			if (err && typeof err === 'object' && 'status' in err && err.status === 303) {
				throw err; // Deja pasar la redirección de SvelteKit
			}
			console.error('Excepción en reservar:', err);
			return fail(500, { error: 'Ocurrió un error interno al procesar tu reserva.' });
		}
	}
};
