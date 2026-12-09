import { m } from './paraglide/messages.js';
import { data } from './state/data.svelte.js';
import { fold } from './search.js';
import { labelName } from './labels.js';

/**
 * The cards on the Settings page, as the searches see them: an id (the card's `set-<id>` anchor), its
 * title, and everything it can be found by, folded: its headings and help text, a few words people
 * would type for it, and your own project and calendar names. Both the box on Settings and the app-wide
 * search read this, so they always agree.
 */
export function settingsSections(): { id: string; title: string; hay: string }[] {
	const section = (id: string, title: string, rest: string[]) => ({ id, title, hay: fold([title, ...rest].join(' ')) });
	return [
		section('hours', m.set_weekly_hours(), [m.set_weekly_help(), m.set_every_day(), m.set_kw_hours()]),
		section('off', m.set_days_off(), [m.set_days_off_help(), m.set_kw_off()]),
		section('cal', m.cal_your_calendars(), [m.set_kw_cal(), ...data.calendars.map((c) => c.name)]),
		section('vault', m.set_vault_title(), [
			m.set_kw_vault(),
			m.set_vault_on_help(),
			m.set_vault_off_help(),
			m.set_vault_turn_on(),
			m.set_vault_row_pass(),
			m.set_vault_row_pass_d(),
			m.set_vault_row_recovery(),
			m.set_vault_row_recovery_d(),
			m.set_vault_passkeys(),
			m.set_vault_passkeys_help(),
			m.set_vault_row_browser(),
			m.set_vault_row_browser_d(),
			m.set_vault_row_backup(),
			m.set_vault_row_backup_d(),
			m.set_vault_lost(),
			m.set_vault_row_lost_d(),
			m.set_vault_row_off(),
			m.set_vault_row_off_d()
		]),
		section('devices', m.set_devices_title(), [m.set_devices_help(), m.set_kw_devices(), m.set_devices_all()]),
		section('apps', m.set_apps_title(), [m.set_apps_help(), m.set_kw_apps(), m.set_apps_copy(), m.set_apps_disconnect()]),
		section('export', m.set_export_title(), [m.set_export_help(), m.set_kw_export()]),
		section('delete', m.set_delete_account(), [m.set_delete_account_help(), m.set_kw_delete()]),
		section('keys', m.set_keys_title(), [m.set_keys_single(), m.set_keys_help(), m.set_kw_keys()]),
		section('account', m.set_account(), [m.nav_light_mode(), m.nav_dark_mode(), m.set_sign_out(), m.set_kw_account()])
	];
}

/** The cards on the Organize page, found the same way (anchor `org-<id>`). */
export function organizeSections(): { id: string; title: string; hay: string }[] {
	const section = (id: string, title: string, rest: string[]) => ({ id, title, hay: fold([title, ...rest].join(' ')) });
	return [
		section('projects', m.projects_title(), [m.set_projects_help(), m.set_kw_projects(), ...data.projects.flatMap((c) => [c.code, c.name])]),
		section('labels', m.labels_title(), [m.labels_help(), m.set_kw_labels(), ...data.labels.map(labelName)])
	];
}
