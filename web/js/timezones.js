// The time zones the browser knows (with UTC, which some leave out of the list).
export function timeZones() {
  const list = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : ['Australia/Perth', 'Australia/Adelaide', 'Australia/Darwin', 'Australia/Brisbane', 'Australia/Sydney', 'Australia/Hobart', 'Pacific/Auckland', 'Europe/London', 'America/New_York'];
  return list.includes('UTC') ? list : [...list, 'UTC'];
}
