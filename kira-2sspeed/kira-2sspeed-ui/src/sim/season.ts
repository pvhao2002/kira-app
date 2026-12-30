/** Days since 1970 of the first day of the lunar year, as in Vietnam. After the last one there is no Tết here until somebody adds to it. */
const FIRST = ['2027-02-06', '2028-01-26', '2029-02-13', '2030-02-02', '2031-01-23'].map((d) => Date.parse(d) / 86_400_000);

/** `day` as from `dayOf`. */
export const tetOn = (day: number): boolean => FIRST.some((first) => day >= first - 28 && day <= first + 15);
