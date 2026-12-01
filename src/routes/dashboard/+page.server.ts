import { drizzle } from 'drizzle-orm/d1';
import { count, desc, eq, inArray, sum } from 'drizzle-orm';
import { citas, franjas, usuarios, pagos } from '$lib/server/db/schema';

export const load = async ({ platform }) => {
	const d1 = platform?.env?.therapist_db;
	if (!d1) throw new Error('Base de datos no conectada');

	const db = drizzle(d1);

	// Un solo viaje a D1: los totales se calculan en SQL en vez de traer todas las filas
	const [citasRecientes, [franjasLibres], [pacientes], [ingresos], pagosRecientes] = await db.batch(
		[
			db
				.select({
					id: citas.id,
					usuarioId: citas.usuarioId,
					estadoCita: citas.estadoCita,
					estadoPago: citas.estadoPago
				})
				.from(citas)
				.orderBy(desc(citas.creadoEn))
				.limit(5),
			db.select({ n: count() }).from(franjas).where(eq(franjas.available, true)),
			db.select({ n: count() }).from(usuarios),
			db
				.select({ total: sum(pagos.amount) })
				.from(pagos)
				.where(inArray(pagos.status, ['approved', 'aprobado'])),
			db
				.select({
					id: pagos.id,
					mercadoPagoId: pagos.mercadoPagoId,
					amount: pagos.amount,
					status: pagos.status
				})
				.from(pagos)
				.orderBy(desc(pagos.creadoEn))
				.limit(10)
		]
	);

	return {
		metricas: {
			citasRecientes,
			totalFranjasLibres: franjasLibres.n,
			totalPacientes: pacientes.n,
			pagosRecientes,
			ingresosTotales: Number(ingresos.total ?? 0)
		}
	};
};
