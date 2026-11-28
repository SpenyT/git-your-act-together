/** Local calendar date as "YYYY-MM-DD", the format the engine works in. */
export function localDate(d: Date | string = new Date()): string {
	const x = new Date(d);
	const mm = String(x.getMonth() + 1).padStart(2, '0');
	const dd = String(x.getDate()).padStart(2, '0');
	return `${x.getFullYear()}-${mm}-${dd}`;
}
