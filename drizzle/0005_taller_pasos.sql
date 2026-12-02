CREATE TABLE `taller_pasos` (
	`id` text PRIMARY KEY NOT NULL,
	`taller_id` text NOT NULL,
	`orden` integer NOT NULL,
	`titulo` text NOT NULL,
	`contenido` text DEFAULT '' NOT NULL,
	`contenido_html` text DEFAULT '' NOT NULL,
	`actualizado_en` integer NOT NULL,
	FOREIGN KEY (`taller_id`) REFERENCES `talleres`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `taller_pasos_taller_orden_idx` ON `taller_pasos` (`taller_id`,`orden`);--> statement-breakpoint
-- Cada taller existente conserva su contenido como paso 1 (antes de borrar las columnas)
INSERT INTO `taller_pasos` (`id`, `taller_id`, `orden`, `titulo`, `contenido`, `contenido_html`, `actualizado_en`)
SELECT lower(hex(randomblob(16))), `id`, 1, 'Contenido', `contenido`, `contenido_html`, `actualizado_en`
FROM `talleres` WHERE `contenido` <> '';--> statement-breakpoint
ALTER TABLE `talleres` DROP COLUMN `contenido`;--> statement-breakpoint
ALTER TABLE `talleres` DROP COLUMN `contenido_html`;