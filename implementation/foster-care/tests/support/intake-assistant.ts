import { createServer, type IncomingHttpHeaders, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

type Answer = (body: any, response: ServerResponse) => void | Promise<void>;

/** What the workflow answers for one new kitten */
export const draftOf = (animal: object = {}, report: object = {}) => ({
	report: { where: null, when: null, date: null, notes: null, ...report },
	animals: [{ number: null, species: null, age: null, sex: null, breed: null, markings: null, condition: null, behavior: null, notes: null, ...animal }]
});

export const answerWith = (answer: unknown, status = 200): Answer => (_, response) => {
	response.writeHead(status, { 'content-type': 'application/json' }).end(typeof answer === 'string' ? answer : JSON.stringify(answer));
};

/** Takes the place of the workflow. There is no model. */
export class TestAssistant {
	readonly secret = 'made-up-assistant-secret';
	readonly requests: { headers: IncomingHttpHeaders; body: any }[] = [];
	answer: Answer = answerWith(draftOf());
	#server: Server = createServer(async (request, response) => {
		const parts: Buffer[] = [];
		for await (const part of request) parts.push(part);
		const body = JSON.parse(Buffer.concat(parts).toString('utf8'));
		this.requests.push({ headers: request.headers, body });
		await this.answer(body, response);
	});

	get address(): string {
		return `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}/draft`;
	}

	start(): Promise<void> {
		return new Promise((done) => this.#server.listen(0, '127.0.0.1', done));
	}

	async stop(): Promise<void> {
		this.#server.closeAllConnections();
		await new Promise((done) => this.#server.close(done));
	}
}
