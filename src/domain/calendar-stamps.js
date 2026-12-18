/**
 * Pure calendar, holiday, and special-time calculations for Sudoku Shift Stamps.
 * Includes exact Gregorian Easter calculation (Meeus/Jones/Butcher) and Advent Sundays.
 */

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Compute Gregorian Easter Sunday for any year using the Meeus/Jones/Butcher algorithm.
 * @param {number} year
 * @returns {{ month: number, day: number }}
 */
export function computeEasterSunday(year) {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return { month, day };
}

/**
 * True if (year, month, day) is Easter Sunday or Easter Monday.
 */
export function isEasterHoliday(year, month, day) {
    const sunday = computeEasterSunday(year);
    if (month === sunday.month && day === sunday.day) return true;
    const mondayDate = new Date(Date.UTC(year, sunday.month - 1, sunday.day + 1));
    return mondayDate.getUTCMonth() + 1 === month && mondayDate.getUTCDate() === day;
}

/**
 * Compute which Advent Sunday (1..4) falls on (year, month, day), or null.
 * The 4th Advent is the last Sunday before December 25 (Dec 18..24).
 */
export function getAdventSundayNumber(year, month, day) {
    if (month !== 11 && month !== 12) return null;
    const dec24Weekday = new Date(Date.UTC(year, 11, 24)).getUTCDay(); // 0 = Sunday
    const fourthAdventUtc = Date.UTC(year, 11, 24 - dec24Weekday);
    const currentUtc = Date.UTC(year, month - 1, day);
    const diffDays = Math.round((fourthAdventUtc - currentUtc) / 86_400_000);
    if (diffDays === 0) return 4;
    if (diffDays === 7) return 3;
    if (diffDays === 14) return 2;
    if (diffDays === 21) return 1;
    return null;
}

/**
 * True if (year, month, day) is Friday the 13th.
 */
export function isFridayThe13th(year, month, day) {
    if (day !== 13) return false;
    return new Date(Date.UTC(year, month - 1, 13)).getUTCDay() === 5;
}

const FIXED_DATE_STAMPS = {
    '01-01': 'new_year',
    '02-14': 'valentines',
    '02-29': 'leap_day',
    '03-14': 'pi_day',
    '06-21': 'summer_solstice',
    '10-31': 'halloween',
    '12-21': 'winter_solstice',
    '12-24': 'christmas_eve',
    '12-25': 'christmas_days',
    '12-26': 'christmas_days',
    '12-31': 'new_year',
};

function collectDateStamps(localDateKey) {
    if (typeof localDateKey !== 'string' || !DATE_KEY_PATTERN.test(localDateKey)) return [];
    const ids = [];
    const year = Number(localDateKey.slice(0, 4));
    const month = Number(localDateKey.slice(5, 7));
    const day = Number(localDateKey.slice(8, 10));
    const fixed = FIXED_DATE_STAMPS[localDateKey.slice(5, 10)];
    if (fixed) ids.push(fixed);
    if (isEasterHoliday(year, month, day)) ids.push('easter');
    const advent = getAdventSundayNumber(year, month, day);
    if (advent) ids.push(`advent_${advent}`);
    if (isFridayThe13th(year, month, day)) ids.push('friday_13th');
    return ids;
}

/**
 * Resolve all special calendar, holiday, and clock-time stamp IDs for a solve moment.
 */
export function getSpecialCalendarStampIds({ localDateKey, localHour = -1, localMinute = -1 }) {
    const ids = collectDateStamps(localDateKey);
    const isWishTime = (localHour === 11 && localMinute === 11) || (localHour === 22 && localMinute === 22);
    if (isWishTime) ids.push('wish_time');
    if (localHour === 13 && localMinute === 37) ids.push('leet_time');
    return ids;
}
