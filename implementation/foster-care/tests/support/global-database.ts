import type { TestProject } from 'vitest/node';
import { removeTestCluster, startTestCluster, type TestCluster } from './temporary-cluster.ts';

declare module 'vitest' {
	interface ProvidedContext {
		cluster: TestCluster;
	}
}

export default async function setup(project: TestProject) {
	const cluster = await startTestCluster('unit');
	project.provide('cluster', cluster);
	return () => removeTestCluster(cluster.directory);
}
