import { run } from './environment.ts';
import { createPrivateFiles } from './private-files.ts';

await run(() => {
	for (const { file, created } of createPrivateFiles()) console.log(`${created ? 'Created' : 'Kept   '} ${file}`);
});
