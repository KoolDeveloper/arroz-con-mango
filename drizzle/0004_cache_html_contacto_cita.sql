ALTER TABLE `citas` ADD `nombre_contacto` text;--> statement-breakpoint
ALTER TABLE `citas` ADD `telefono_contacto` text;--> statement-breakpoint
ALTER TABLE `talleres` ADD `contenido_html` text DEFAULT '' NOT NULL;