// Each displayed profile receives equal weight. Missing values are not zeros.
export function summarizeAttributes(attributes, profiles) {
  return attributes.map((attribute) => {
    const values = profiles.map((profile) => profile.attributes.find((a) => a.id === attribute.id)?.importance)
      .filter(Number.isFinite).sort((a, b) => a - b);
    const n = values.length;
    if (!n) return { ...attribute, n, mean: null, median: null, sd: null };
    const mean = values.reduce((sum, value) => sum + value, 0) / n;
    const middle = Math.floor(n / 2);
    const median = n % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
    const sd = n > 1 ? Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (n - 1)) : null;
    return { ...attribute, n, mean, median, sd };
  });
}
