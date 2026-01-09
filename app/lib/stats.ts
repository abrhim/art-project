export function calculateMean(values: number[]): number {
  if (values.length === 0) return 0;
  const sum = values.reduce((acc, val) => acc + val, 0);
  return Math.round((sum / values.length) * 100) / 100;
}

export function calculateMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

export function calculateMode(values: number[]): number[] {
  if (values.length === 0) return [];

  const frequency: Record<number, number> = {};
  let maxFreq = 0;

  for (const val of values) {
    frequency[val] = (frequency[val] || 0) + 1;
    if (frequency[val] > maxFreq) {
      maxFreq = frequency[val];
    }
  }

  const modes: number[] = [];
  for (const [val, freq] of Object.entries(frequency)) {
    if (freq === maxFreq) {
      modes.push(Number(val));
    }
  }

  return modes.sort((a, b) => a - b);
}

export function aggregateBooleans(values: boolean[]): {
  trueCount: number;
  falseCount: number;
  total: number;
} {
  const trueCount = values.filter((v) => v === true).length;
  return {
    trueCount,
    falseCount: values.length - trueCount,
    total: values.length,
  };
}
