/** One color per take, everywhere it shows. All are light enough for black text. */
const COLORS = ['#a3e635', '#fb923c', '#38bdf8', '#f472b6', '#facc15', '#c4b5fd', '#2dd4bf', '#fca5a5']

export const takeColor = (index: number) => COLORS[(((index < 0 ? 0 : index) % COLORS.length) + COLORS.length) % COLORS.length]
