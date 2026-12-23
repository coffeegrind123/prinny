/** Which row a key moves to in a menu; undefined when it is not a key a menu takes. */
export const menuKeyTarget = (
  key: string,
  labels: string[],
  current: number,
): number | undefined => {
  const count = labels.length;
  if (count === 0) return undefined;
  switch (key) {
    case 'ArrowDown':
      return (current + 1) % count;
    case 'ArrowUp':
      return current <= 0 ? count - 1 : current - 1;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
  }
  if (key.length !== 1 || key === ' ') return undefined;

  // The next row that starts with the letter, going round.
  const letter = key.toLocaleLowerCase();
  const order = labels.map((_, i) => (current + 1 + i + count) % count);
  return order.find((i) => labels[i].trim().toLocaleLowerCase().startsWith(letter));
};
