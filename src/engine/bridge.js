// Live bindings shared between modules (getters/setters keep reassignment working).
export function share(bindings){
  const props = Object.getOwnPropertyDescriptors(bindings);
  Object.defineProperties(globalThis, props);
}
