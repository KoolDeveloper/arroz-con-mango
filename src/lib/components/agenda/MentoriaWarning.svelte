<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import gsap from 'gsap';
	import { prefersReducedMotion } from '$lib/landing/motion';

	type Props = {
		oncontinuar: () => void;
		onfondoReanudar?: () => void;
	};

	let { oncontinuar, onfondoReanudar }: Props = $props();

	let velo: HTMLDivElement;
	let puertaIzq: HTMLDivElement;
	let puertaDer: HTMLDivElement;
	let panel: HTMLDivElement;
	let cinta: HTMLDivElement;
	let titulo: HTMLHeadingElement;
	let boton: HTMLButtonElement;

	let saliendo = false;

	const reducido = prefersReducedMotion();

	onMount(() => {
		if (reducido) {
			boton?.focus({ preventScroll: true });
			return;
		}

		const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

		tl.fromTo(velo, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 })
			.fromTo(
				puertaIzq,
				{ xPercent: -101 },
				{ xPercent: 0, duration: 0.9, ease: 'power3.inOut' },
				0
			)
			.fromTo(puertaDer, { xPercent: 101 }, { xPercent: 0, duration: 0.9, ease: 'power3.inOut' }, 0)
			.fromTo(
				panel,
				{ opacity: 0, y: 36, scale: 0.985 },
				{ opacity: 1, y: 0, scale: 1, duration: 0.8, ease: 'power3.out' },
				0.15
			)
			.fromTo(cinta, { y: -24, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.5 }, 0.55)
			.fromTo(titulo, { autoAlpha: 0, y: 22 }, { autoAlpha: 1, y: 0, duration: 0.7 }, 0.75)
			.fromTo(boton, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.5 }, 1.05);

		boton?.focus({ preventScroll: true });

		return () => tl.kill();
	});

	onDestroy(() => {
		gsap.killTweensOf([velo, puertaIzq, puertaDer, panel, cinta, titulo, boton]);
	});

	function manejarTeclado(evento: KeyboardEvent) {
		if (evento.key !== 'Tab' || !panel) return;

		const focables = Array.from(
			panel.querySelectorAll<HTMLElement>(
				'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'
			)
		);
		if (focables.length === 0) return;

		const primero = focables[0];
		const ultimo = focables[focables.length - 1];

		if (evento.shiftKey && document.activeElement === primero) {
			evento.preventDefault();
			ultimo.focus();
		} else if (!evento.shiftKey && document.activeElement === ultimo) {
			evento.preventDefault();
			primero.focus();
		}
	}

	function manejarContinuar() {
		if (saliendo) return;
		saliendo = true;

		if (reducido) {
			onfondoReanudar?.();
			oncontinuar();
			return;
		}

		gsap
			.timeline({ onComplete: oncontinuar })
			.to(puertaIzq, {
				scaleX: 0,
				transformOrigin: 'left center',
				duration: 0.9,
				ease: 'power3.inOut'
			})
			.to(
				puertaDer,
				{
					scaleX: 0,
					transformOrigin: 'right center',
					duration: 0.9,
					ease: 'power3.inOut'
				},
				0
			)
			.to(panel, { autoAlpha: 0, y: -18, duration: 0.5, ease: 'power2.in' }, 0.15)
			.to(velo, { autoAlpha: 0, duration: 0.6, ease: 'power2.in' }, 0.25)
			.call(() => onfondoReanudar?.(), [], 0.85);
	}
</script>

<div
	class="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6"
	role="dialog"
	aria-modal="true"
	aria-labelledby="titulo-aviso-mentoria"
	tabindex="-1"
	onkeydown={manejarTeclado}
>
	<!-- Velo y puertas: las puertas cubren la pantalla y se abren hacia los lados.
	     Sin backdrop-filter (caro en móvil); el velo más opaco compensa. -->
	<div bind:this={velo} class="absolute inset-0 bg-black/80"></div>

	<div
		bind:this={puertaIzq}
		class="absolute inset-y-0 left-0 z-30 w-1/2 overflow-hidden bg-[linear-gradient(90deg,#101013_0%,#08080a_55%,#050506_100%)]"
	>
		<div class="absolute inset-y-0 right-0 w-px bg-accent/40"></div>
		<div
			class="absolute inset-y-0 right-2 w-5 bg-[repeating-linear-gradient(135deg,rgba(255,45,45,0.9)_0_4px,rgba(255,212,0,0.9)_4px_8px)] opacity-60"
		></div>
	</div>

	<div
		bind:this={puertaDer}
		class="absolute inset-y-0 right-0 z-30 w-1/2 overflow-hidden bg-[linear-gradient(270deg,#101013_0%,#08080a_55%,#050506_100%)]"
	>
		<div class="absolute inset-y-0 left-0 w-px bg-accent/40"></div>
		<div
			class="absolute inset-y-0 left-2 w-5 bg-[repeating-linear-gradient(135deg,rgba(255,45,45,0.9)_0_4px,rgba(255,212,0,0.9)_4px_8px)] opacity-60"
		></div>
	</div>

	<!-- Panel -->
	<div
		bind:this={panel}
		class="relative z-40 flex max-h-[calc(100dvh-1.5rem)] w-full max-w-4xl [scrollbar-width:none] flex-col overflow-y-auto rounded-[1.5rem] border border-white/10 bg-[#0a0a0b] shadow-[0_40px_140px_-30px_rgba(0,0,0,0.95)] [&::-webkit-scrollbar]:hidden"
	>
		<!-- Lista de cornes HUD -->
		<div
			class="pointer-events-none absolute inset-0 z-10 rounded-[1.5rem] ring-1 ring-white/5 ring-inset"
		></div>
		<div
			class="pointer-events-none absolute top-4 left-4 h-5 w-5 border-t-2 border-l-2 border-accent/60"
		></div>
		<div
			class="pointer-events-none absolute top-4 right-4 h-5 w-5 border-t-2 border-r-2 border-accent/60"
		></div>
		<div
			class="pointer-events-none absolute bottom-4 left-4 h-5 w-5 border-b-2 border-l-2 border-accent/60"
		></div>
		<div
			class="pointer-events-none absolute right-4 bottom-4 h-5 w-5 border-r-2 border-b-2 border-accent/60"
		></div>

		<!-- Cinta -->
		<div
			bind:this={cinta}
			class="relative flex h-16 items-center justify-center bg-[repeating-linear-gradient(135deg,#ff2d2d_0_18px,#ffd400_18px_36px)]"
		>
			<span
				class="grid h-12 w-12 place-items-center rounded-[4px] border border-white/25 bg-[#0a0a0b] shadow-lg"
			>
				<svg class="h-8 w-8" viewBox="0 0 100 100" aria-hidden="true">
					<path d="M50 7 94 88H6Z" fill="#ffac1f" />
					<line
						x1="50"
						y1="36"
						x2="50"
						y2="62"
						stroke="#0a0a0b"
						stroke-width="10"
						stroke-linecap="round"
					/>
					<circle cx="50" cy="74" r="5.5" fill="#0a0a0b" />
				</svg>
			</span>
		</div>
		<div class="h-px bg-accent/40"></div>

		<div class="relative flex flex-col px-5 py-7 sm:px-10 sm:py-9">
			<div class="flex items-center justify-between gap-4">
				<p class="text-[10px] font-semibold tracking-[0.3em] text-white/40 uppercase">
					Mentoria · acompañamiento
				</p>
				<p class="text-[10px] tracking-[0.3em] text-white/20">01</p>
			</div>

			<h2
				bind:this={titulo}
				id="titulo-aviso-mentoria"
				class="mt-6 text-center font-title text-[clamp(2.25rem,5.5vw,5rem)] leading-[0.95] text-balance text-white"
			>
				<span class="block">Este espacio de mentoria</span>
				<span>
					y acompañamiento <span class="text-accent italic">no sustituye</span> la terapia psicológica.
				</span>
			</h2>

			<p class="mx-auto mt-6 max-w-xl text-center text-sm leading-relaxed text-white/50">
				Al continuar, asumimos que has leído y comprendido la información.
			</p>

			<div class="mt-8 flex flex-col items-center gap-3">
				<span class="group relative inline-block w-full sm:w-auto">
					<span
						aria-hidden="true"
						class="pointer-events-none absolute -inset-3 rounded-full bg-accent/25 opacity-0 blur-2xl transition-opacity duration-300 group-hover:opacity-100"
					></span>
					<span
						class="relative block [clip-path:polygon(18px_0,100%_0,100%_calc(100%_-_18px),calc(100%_-_18px)_100%,0_100%,0_18px,18px_0)]"
					>
						<span
							aria-hidden="true"
							class="absolute -inset-px bg-gradient-to-r from-accent to-yellow-200"
						></span>
						<button
							bind:this={boton}
							type="button"
							onclick={manejarContinuar}
							class="relative flex w-full items-center justify-center gap-3 bg-[#0a0a0b] px-8 py-4 text-sm font-bold tracking-[0.22em] text-accent uppercase transition-colors duration-200 group-hover:bg-accent group-hover:text-black focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-inset sm:w-auto"
						>
							Continuar
							<svg
								class="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								aria-hidden="true"
							>
								<path d="M5 12h14M13 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round" />
							</svg>
						</button>
					</span>
				</span>
			</div>
		</div>
	</div>
</div>
