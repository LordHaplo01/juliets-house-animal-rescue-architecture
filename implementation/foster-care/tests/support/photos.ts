import sharp from 'sharp';

/** Made-up places and names hidden in test photos. None of them may ever come back out. */
export const hidden = { latitude: '48/1 51/1 2981/100', longitude: '2/1 17/1 4042/100', text: 'HIDDEN-LOCATION-MARKER' };

const xmp = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="48,51.497N" exif:GPSLongitude="2,17.674E" exif:UserComment="${hidden.text}"/></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;

/** A photo like one from a phone: a location, a date, a color profile, and turned on its side. */
export async function phonePhoto(format: 'jpeg' | 'png' | 'webp', { taken = '2026:03:04 05:06:07', width = 1200, height = 800 } = {}) {
	// Red on the left, blue on the right. Turned upright, red is at the top.
	const half = { create: { width: width / 2, height, channels: 3 as const, background: '#2040e0' } };
	return sharp({ create: { width, height, channels: 3, background: '#e02020' } })
		.composite([{ input: half, left: width / 2, top: 0 }])
		.withIccProfile('p3')
		.withExif({
			IFD0: { Make: hidden.text, Orientation: '6' },
			IFD2: { DateTimeOriginal: taken, UserComment: hidden.text },
			IFD3: { GPSLatitudeRef: 'N', GPSLatitude: hidden.latitude, GPSLongitudeRef: 'E', GPSLongitude: hidden.longitude }
		})
		.withXmp(xmp)
		.withMetadata({ orientation: 6 })
		[format]()
		.toBuffer();
}

/** The start of a HEIC file. It is enough to recognize the format, which can't be shown. */
export const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic\0\0\0\0mif1heic'), Buffer.alloc(500, 7)]);

/** Text that would show that a location or other embedded information came through. */
export function findHidden(contents: Buffer): string[] {
	const text = contents.toString('latin1');
	return [hidden.text, 'xmpmeta', '48,51.497', '2,17.674', 'DateTimeOriginal'].filter((item) => text.includes(item));
}

/** The sections of a WebP file. EXIF, XMP, and ICCP would be the ones that hold embedded information. */
export function webpSections(contents: Buffer): string[] {
	const sections: string[] = [];
	for (let at = 12; at + 8 <= contents.length; ) {
		const size = contents.readUInt32LE(at + 4);
		sections.push(contents.toString('latin1', at, at + 4).trim());
		at += 8 + size + (size % 2);
	}
	return sections;
}

export const asFile = (contents: Buffer) => new File([new Uint8Array(contents)], 'a private file name.jpg');
