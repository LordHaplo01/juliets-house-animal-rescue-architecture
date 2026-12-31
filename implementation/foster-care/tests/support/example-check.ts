/** Finds text in a public example that looks like a real phone number or email address. */
export function findContactDetails(text: string): string[] {
	const email = /[^\s@"'<>]+@[^\s@"'<>]+\.[a-z]{2,}/gi;
	const phone = /(?:\+|\b)\d(?:[\s().-]*\d){6,14}\b/g;
	return [...(text.match(email) ?? []), ...(text.match(phone) ?? [])];
}
