import { createInterface } from 'node:readline/promises';
import { CommandError } from './environment.ts';

type Question = string | ((answers: string[]) => string);

/**
 * Asks questions in the terminal. Names and codes are typed here instead of on
 * the command line, so they don't stay in the terminal's saved history.
 */
export async function ask(questions: Question[]): Promise<string[]> {
	const terminal = createInterface({ input: process.stdin });
	const lines = terminal[Symbol.asyncIterator]();
	const answers: string[] = [];
	try {
		for (const question of questions) {
			process.stdout.write(typeof question === 'string' ? question : question(answers));
			const line = await lines.next();
			if (line.done) throw new CommandError('\nCanceled. Nothing was changed.');
			answers.push(line.value.trim());
		}
	} finally {
		terminal.close();
	}
	return answers;
}

/** The name earlier versions used without asking. */
export const madeUpName = 'Sunny Example';

/** Asks until there is a usable name. Answers go only into the private files and the database. */
export async function askForName(question: string, most: number): Promise<string> {
	for (;;) {
		const [answer = ''] = await ask([`\n${question} `]);
		const name = answer.replace(/\s+/g, ' ');
		if (name && name.length <= most) return name;
		process.stdout.write(`Type a name of up to ${most} characters, then press Enter.\n`);
	}
}

export function numbered(items: string[]): string {
	return items.map((item, index) => `  ${index + 1}. ${item}`).join('\n');
}

export function pick<T>(items: readonly T[], answer: string | undefined): T {
	const item = /^\d+$/.test(answer ?? '') ? items[Number(answer) - 1] : undefined;
	if (item === undefined) throw new CommandError('That number is not on the list. Nothing was changed.');
	return item;
}
