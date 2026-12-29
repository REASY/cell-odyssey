type RecordName = 'scene' | 'skip-intro' | 'r1.paired.v1';

// Use the current value first, even if it is invalid. A corrupt save must
// report its own error rather than silently restoring an older checkpoint.
export function readRecord(name: RecordName): string | null {
  const current = localStorage.getItem('innercosmos.' + name);
  if (current !== null) return current;

  // Earlier builds used a vita-prefixed namespace. Only read an unambiguous
  // match. Keep the original intact and let the caller validate the record.
  const previous = Object.keys(localStorage).filter(
    (key) => /^vita[a-z]+\./.test(key) && key.slice(key.indexOf('.') + 1) === name,
  );
  return previous.length === 1 ? localStorage.getItem(previous[0]!) : null;
}

export function writeRecord(name: RecordName, value: string) {
  localStorage.setItem('innercosmos.' + name, value);
}
