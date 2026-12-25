// EVE_TODAY=YYYY-MM-DD runs a drive as if it were that day: the clock of this process and of the page moved by the same
// amount, still running. Imported before anything reads the date.
export const shift = (ms) => {
  const Real = Date;
  globalThis.Date = class extends Real {
    constructor(...a) { super(...(a.length ? a : [Real.now() + ms])); }
    static now() { return Real.now() + ms; }
  };
};
process.env.TZ ??= 'Asia/Seoul';
const day = process.env.EVE_TODAY?.split('-').map(Number);
export const offset = day ? new Date().setFullYear(day[0], day[1] - 1, day[2]) - Date.now() : 0;
if (offset) shift(offset);
