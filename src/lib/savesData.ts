/** Whether the visitor has asked the browser to load less. Not every browser tells. */
export const savesData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
