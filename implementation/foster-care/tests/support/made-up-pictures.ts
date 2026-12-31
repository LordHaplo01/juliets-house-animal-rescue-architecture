import sharp from 'sharp';

/**
 * Original drawings of made-up cats, for tests only. They
 * are drawn by this code, so no real or downloaded photo is ever needed.
 */
export interface Coat {
	fur: string;
	/** Muzzle, chest, and paws. */
	light: string;
	/** Stripes and shading. */
	dark: string;
	eyes: string;
	pattern: 'tabby' | 'tuxedo' | 'plain' | 'calico';
}

export interface Picture {
	coat: Coat;
	pose: 'portrait' | 'sitting' | 'sleeping' | 'peeking';
	scene: 'window' | 'blanket' | 'garden' | 'evening';
	/** Taller than wide, as most phone photos are. */
	tall?: boolean;
}

const scenes = {
	window: { top: '#fbe3bd', bottom: '#f3b98a', floor: '#c98a5e', glow: '#fff3d6' },
	blanket: { top: '#dfe7ef', bottom: '#b9cbdc', floor: '#7f9cb8', glow: '#ffffff' },
	garden: { top: '#e4efc9', bottom: '#a9cc97', floor: '#6f9f68', glow: '#fbffe6' },
	evening: { top: '#54466f', bottom: '#a4657a', floor: '#5b3c50', glow: '#ffd9a0' }
};

function background(scene: Picture['scene'], width: number, height: number): string {
	const color = scenes[scene];
	const floor = height * 0.72;
	const extras = {
		window: `<g opacity=".75"><rect x="${width * 0.6}" y="${height * 0.05}" width="${width * 0.32}" height="${height * 0.42}" rx="14" fill="#fffaf0"/>
			<path d="M${width * 0.76} ${height * 0.05}v${height * 0.42}M${width * 0.6} ${height * 0.26}h${width * 0.32}" stroke="${color.bottom}" stroke-width="10"/></g>`,
		blanket: `<g stroke="#ffffff" stroke-width="7" opacity=".35">${[0.1, 0.3, 0.5, 0.7, 0.9]
			.map((x) => `<path d="M${width * x} ${floor}L${width * (x - 0.12)} ${height}"/>`)
			.join('')}</g>`,
		garden: [0.08, 0.2, 0.83, 0.94]
			.map(
				(x, index) => `<g transform="translate(${width * x} ${height * (0.62 + (index % 2) * 0.05)})">
				<path d="M0 0V${height * 0.16}" stroke="#4f7f4b" stroke-width="9" stroke-linecap="round"/>
				${[0, 72, 144, 216, 288].map((turn) => `<ellipse cy="-24" rx="14" ry="22" fill="${index % 2 ? '#fff' : '#f6b8c4'}" transform="rotate(${turn})"/>`).join('')}
				<circle r="12" fill="#f4c04f"/></g>`
			)
			.join(''),
		evening: [0.12, 0.27, 0.45, 0.64, 0.86]
			.map((x, index) => `<circle cx="${width * x}" cy="${height * (0.08 + (index % 3) * 0.07)}" r="${9 + index * 2}" fill="#ffe3a8" opacity=".8" filter="url(#soft)"/>`)
			.join('')
	};
	return `<rect width="${width}" height="${height}" fill="url(#wall)"/>
		<ellipse cx="${width * 0.42}" cy="${height * 0.36}" rx="${width * 0.7}" ry="${height * 0.5}" fill="url(#glow)"/>
		<path d="M0 ${floor}Q${width / 2} ${floor - 26} ${width} ${floor}V${height}H0z" fill="${color.floor}"/>${extras[scene]}`;
}

/** Drawn around 0,0. About 400 wide and 360 tall. */
function head(coat: Coat, asleep: boolean): string {
	const mask = {
		tabby: `<g stroke="${coat.dark}" stroke-width="15" stroke-linecap="round" fill="none">
			<path d="M0-148v58M-40-138l9 48M40-138l-9 48M-176 6l48 10M-172 48l46-2M176 6l-48 10M172 48l-46-2"/></g>`,
		tuxedo: `<path d="M0-120C-22-50-92 20-104 92-70 148 70 148 104 92 92 20 22-50 0-120z" fill="${coat.light}"/>`,
		calico: `<path d="M-188-20C-190-120-100-160-10-150-20-80-70-10-150 30z" fill="${coat.dark}"/>
			<path d="M60-146c70 10 120 60 128 130-50 10-110-30-128-130z" fill="#3b302c"/>`,
		plain: ''
	}[coat.pattern];
	const eye = (x: number) =>
		asleep
			? `<path d="M${x - 34} 8q34 32 68 0" fill="none" stroke="#33241d" stroke-width="10" stroke-linecap="round"/>`
			: `<ellipse cx="${x}" cy="4" rx="37" ry="40" fill="${coat.eyes}"/><ellipse cx="${x}" cy="6" rx="20" ry="33" fill="#1d1512"/>
				<circle cx="${x + 10}" cy="-10" r="9.5" fill="#fff"/><circle cx="${x - 9}" cy="19" r="4.5" fill="#fff" opacity=".8"/>`;
	const ear = (side: number) => `<g transform="scale(${side} 1)">
		<path d="M62-128C92-196 132-232 158-234c20 28 34 100 24 172z" fill="${coat.pattern === 'calico' && side < 0 ? coat.dark : coat.fur}"/>
		<path d="M98-132c14-36 32-58 46-64 10 22 16 60 12 96z" fill="#eeaaa0"/></g>`;
	return `${ear(-1)}${ear(1)}
		<path d="M0-160C116-160 192-92 192 4c0 104-86 160-192 160S-192 108-192 4c0-96 76-164 192-164z" fill="${coat.fur}"/>
		<g clip-path="url(#face)">${mask}</g>
		<ellipse cx="0" cy="88" rx="86" ry="58" fill="${coat.light}"/>
		<ellipse cx="-122" cy="68" rx="30" ry="18" fill="#ee9d8e" opacity=".4"/><ellipse cx="122" cy="68" rx="30" ry="18" fill="#ee9d8e" opacity=".4"/>
		${eye(-78)}${eye(78)}
		<path d="M-19 50h38q4 0 1 5L4 72q-4 4-8 0L-20 55q-3-5 1-5z" fill="#d9776f"/>
		<path d="M0 74v12M0 86q-20 26-42 10M0 86q20 26 42 10" fill="none" stroke="#5b4035" stroke-width="6" stroke-linecap="round"/>
		<g stroke="#fff" stroke-width="4" opacity=".85" stroke-linecap="round"><path d="M-74 78l-126-20M-74 92l-128 6M74 78l126-20M74 92l128 6"/></g>`;
}

function figure({ coat, pose }: Picture): string {
	const stripes = coat.pattern === 'tabby';
	switch (pose) {
		case 'portrait':
			return `<path d="M-270 900C-260 260-150 110 0 110s260 150 270 790z" fill="${coat.fur}"/>
				<path d="M-110 900C-118 290-64 160 0 160s118 130 110 740z" fill="${coat.light}"/>${head(coat, false)}`;
		case 'sitting':
			return `<g transform="scale(.8)"><path d="M190 480c150 10 190-110 120-190" fill="none" stroke="${coat.fur}" stroke-width="58" stroke-linecap="round"/>
				<path d="M-230 520C-250 260-130 100 0 100s250 160 230 420z" fill="${coat.fur}"/>
				${stripes ? `<g stroke="${coat.dark}" stroke-width="20" stroke-linecap="round"><path d="M-206 300l66 24M-214 380l70 10M206 300l-66 24M214 380l-70 10"/></g>` : ''}
				<path d="M-88 470C-110 290-60 150 0 150s110 140 88 320z" fill="${coat.light}"/>
				<ellipse cx="-86" cy="512" rx="74" ry="42" fill="${coat.light}"/><ellipse cx="86" cy="512" rx="74" ry="42" fill="${coat.light}"/>${head(coat, false)}</g>`;
		case 'sleeping':
			return `<g transform="translate(0 130)"><ellipse cx="40" cy="70" rx="380" ry="190" fill="${coat.fur}"/>
				${stripes ? `<g stroke="${coat.dark}" stroke-width="22" stroke-linecap="round" fill="none"><path d="M120-98q36 60 22 120M210-72q34 50 18 110M294-24q24 40 8 84"/></g>` : ''}
				${coat.pattern === 'calico' ? `<path d="M120-112c110 0 230 60 270 150-90 40-240-20-270-150z" fill="${coat.dark}"/>` : ''}
				<path d="M400 110C380 270 60 300-190 236" fill="none" stroke="${coat.pattern === 'calico' ? coat.dark : coat.fur}" stroke-width="70" stroke-linecap="round"/>
				<path d="M400 110C380 270 60 300-190 236" fill="none" stroke="#2a1a10" stroke-opacity=".1" stroke-width="70" stroke-linecap="round"/>
				<g transform="translate(-170 60) rotate(-8) scale(.86)">${head(coat, true)}</g></g>`;
		case 'peeking':
			return `<g transform="translate(0 40)">${head(coat, false)}
				<path d="M-900 190Q0 58 900 190V900H-900z" fill="#d9785a"/><path d="M-900 190Q0 58 900 190v44Q0 102-900 234z" fill="#f0a184"/>
				<g fill="${coat.light}" stroke="${coat.dark}" stroke-opacity=".25" stroke-width="5"><ellipse cx="-126" cy="146" rx="54" ry="40"/><ellipse cx="126" cy="146" rx="54" ry="40"/></g></g>`;
	}
}

/** Draws one picture as a JPEG, like a photo from a phone. */
export function drawPicture(picture: Picture): Promise<Buffer> {
	const [width, height] = picture.tall ? [1200, 1500] : [1600, 1200];
	const color = scenes[picture.scene];
	const middle = { portrait: 0.5, sitting: 0.38, sleeping: 0.52, peeking: 0.44 }[picture.pose];
	const scale = picture.tall ? 1.35 : { portrait: 1.5, sitting: 1.25, sleeping: 1.35, peeking: 1.5 }[picture.pose];
	// The shadow meets a sitting cat's paws.
	const ground = picture.pose === 'sitting' ? height * middle + 430 * scale : height * 0.9;
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
		<defs>
			<linearGradient id="wall" x2="0" y2="1"><stop stop-color="${color.top}"/><stop offset="1" stop-color="${color.bottom}"/></linearGradient>
			<radialGradient id="glow"><stop stop-color="${color.glow}" stop-opacity=".55"/><stop offset="1" stop-color="${color.glow}" stop-opacity="0"/></radialGradient>
			<filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>
			<filter id="shade" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="16"/></filter>
			<radialGradient id="edge" cx=".5" cy=".45" r=".75"><stop offset=".6" stop-color="#2a1408" stop-opacity="0"/><stop offset="1" stop-color="#2a1408" stop-opacity=".28"/></radialGradient>
			<clipPath id="face"><path d="M0-160C116-160 192-92 192 4c0 104-86 160-192 160S-192 108-192 4c0-96 76-164 192-164z"/></clipPath>
		</defs>
		${background(picture.scene, width, height)}
		<ellipse cx="${width / 2}" cy="${ground}" rx="${width * 0.34}" ry="${height * 0.05}" fill="#2a1408" opacity=".25" filter="url(#shade)"/>
		<g transform="translate(${width / 2} ${height * middle}) scale(${scale})">${figure(picture)}</g>
		<rect width="${width}" height="${height}" fill="url(#edge)"/>
	</svg>`;
	return sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer();
}
