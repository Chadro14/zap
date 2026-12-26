// Isolated tests and explicit localhost development only.
export function memory(){
  const map=new Map();
  return {map,async read(key){return structuredClone(map.get(key)??null)},
    async update(key,fn){
      const value=fn(structuredClone(map.get(key)??null));
      map.set(key,structuredClone(value));return value;
    }};
}
