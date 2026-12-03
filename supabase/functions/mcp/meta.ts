// Display titles for the assistant tools. Directories and clients show these instead of the
// snake_case names. Pure data (no imports) so a unit test can check it against the tools.
export const TITLES: Record<string, string> = {
	get_today: 'What to work on today',
	get_plan: 'Day-by-day plan',
	list_items: 'Courses and items',
	get_settings: 'Planning settings',
	add_items: 'Add courses and items',
	update_item: 'Change an item',
	log_work: 'Log time worked',
	set_availability: 'Set weekly hours',
	set_day_override: 'Change the hours of one day',
	set_study_method: 'Set the study timer',
	update_course: 'Change a course',
	toggle_calendar: 'Turn a calendar on or off',
	set_layout: 'Arrange the Today page'
};
