/** Geometry for display only. Exact decimal strings remain the source.
 * A composition view is available only for nonnegative, nonzero series. */
export function assistantChartGeometry(values: readonly string[]) {
  if (!values.length || values.length > 20 || values.some(v => !/^-?(?:0|[1-9]\d{0,11})(?:\.\d{1,8})?$/.test(v))) return null;
  const nums = values.map(Number);
  const min = Math.min(0, ...nums), max = Math.max(0, ...nums);
  const range = max - min || 1;
  const points = nums.map((n, i) => ({ x: nums.length === 1 ? 160 : 20 + i * 280 / (nums.length - 1), y: 20 + (max - n) / range * 120 }));
  const sum = nums.reduce((a,b)=>a+b,0);
  let offset = 0;
  const slices = nums.every(n=>n>=0) && sum>0 ? nums.map(n=>{const portion=n/sum*100;const result={portion,offset};offset+=portion;return result;}) : null;
  return { points, zero:20+max/range*120, slices };
}
