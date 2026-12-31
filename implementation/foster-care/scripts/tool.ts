import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { appDirectory } from './environment.ts';

/**
 * Runs an installed tool from this folder. VS Code terminals can use "c:\" where
 * Windows uses "C:\", and Vitest then loads the same file twice and fails.
 */
const directory = appDirectory.replace(/^[a-z]:/, (drive) => drive.toUpperCase());
const [tool = '', ...args] = process.argv.slice(2);
const packageDirectory = join(directory, 'node_modules', tool === 'playwright' ? '@playwright/test' : tool);
const manifest = join(packageDirectory, 'package.json');
if (!existsSync(manifest)) {
	console.error(`${tool} is not installed. Run: npm ci`);
	process.exit(1);
}
const { bin } = JSON.parse(readFileSync(manifest, 'utf8'));
const program = join(packageDirectory, typeof bin === 'string' ? bin : bin[tool]);
const result = spawnSync(process.execPath, [program, ...args], { cwd: directory, stdio: 'inherit' });
process.exitCode = result.status ?? 1;
