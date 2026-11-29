// Dates are calendar dates in the club's time zone ('yyyy-mm-dd'), shown without any further time zone conversion.
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function ordinal(n) {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

// "Fri 13th Jan" (and the year when asked for).
export function formatDate(date, { year = false } = {}) {
  const [y, m, d] = date.split('-').map(Number);
  return `${DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${ordinal(d)} ${MONTHS[m - 1]}${year ? ` ${y}` : ''}`;
}

// When a programme is swum, from its day / month / year fields: "Day 5", "5 Mar", "5 Mar 2027", "Any day".
export function programmeWhen({ day, month, year }) {
  const m = month === '*' ? '' : ` ${MONTHS[month - 1]}`;
  const y = year === '*' ? '' : ` ${year}`;
  if (day === '*') return `Any day${m || y ? ` in${m}${y}` : ''}`;
  return m ? `${day}${m}${y}` : `Day ${day}${y}`;
}

export const metres = (n) => (n === null || n === undefined || n === '' ? '' : `${Number(n).toLocaleString('en-AU')} m`);
