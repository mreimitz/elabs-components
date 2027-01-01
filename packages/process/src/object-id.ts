/** Stable per-object numbers, so a `drawSignature` can name "this data" cheaply. */
const objectIds = new WeakMap<object, number>();
let nextObjectId = 1;
export function objectId(value: object): number {
  let id = objectIds.get(value);
  if (id === undefined) {
    id = nextObjectId;
    nextObjectId += 1;
    objectIds.set(value, id);
  }
  return id;
}
