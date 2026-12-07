import { redirect } from '@sveltejs/kit';

/** Organize is a group of pages; the first is where it opens. */
export const load = () => redirect(307, '/organize/projects');
