import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';

/**
 * Makes the copies of one photo that people see. It runs as its own process, with no
 * secrets or database access, so a harmful or enormous file can't affect Foster Care.
 *
 * Arguments: the original, the start of the new file names, and the most pixels allowed.
 */
const [original = '', target = '', maximumPixels = ''] = process.argv.slice(2);
const sizes = { large: 2048, medium: 960, small: 320 };

// A normal photo needs far less. The process ends itself instead of using up the server's memory.
const memoryLimit = 1024 ** 3;
setInterval(() => process.memoryUsage.rss() > memoryLimit && process.exit(3), 25).unref();

sharp.cache(false);
sharp.concurrency(1);
// Only the three formats that are accepted can be read, whatever a file contains.
sharp.block({ operation: ['VipsForeignLoad'] });
sharp.unblock({ operation: ['VipsForeignLoadJpeg', 'VipsForeignLoadPng', 'VipsForeignLoadWebp'] });

try {
	// Turned upright and converted to standard color. Nothing here may call keepMetadata,
	// keepExif, or withMetadata: without them, location and all other embedded information is left out.
	const upright = await sharp(original, { limitInputPixels: Number(maximumPixels), failOn: 'error' })
		.autoOrient()
		.resize({ width: sizes.large, height: sizes.large, fit: 'inside', withoutEnlargement: true })
		.toColourspace('srgb')
		.raw()
		.toBuffer({ resolveWithObject: true });
	const { width, height, channels } = upright.info;

	const versions = [];
	for (const [size, longest] of Object.entries(sizes)) {
		const { data, info } = await sharp(upright.data, { raw: { width, height, channels } })
			.resize({ width: longest, height: longest, fit: 'inside', withoutEnlargement: true })
			.webp({ quality: 82 })
			.toBuffer({ resolveWithObject: true });
		await writeFile(`${target}-${size}.webp`, data);
		versions.push({
			size,
			width: info.width,
			height: info.height,
			checksum: createHash('sha256').update(data).digest('hex')
		});
	}
	process.stdout.write(JSON.stringify(versions));
} catch {
	// The message could describe the photo, so only the outcome is reported.
	process.exitCode = 2;
}
