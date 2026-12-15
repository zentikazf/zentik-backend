import { FolderVisibilityNode, visibleFolderIds } from '../document-folder-visibility';

/**
 * documentos-carpetas T5 — `visibleFolderIds`: qué carpetas forman la rama visible del portal.
 *
 * Una carpeta está en la rama visible cuando no está borrada, está marcada visible y su padre
 * también está en la rama visible (una carpeta raíz solo necesita su propia marca). Una carpeta
 * oculta esconde todo lo que tiene adentro (DOC-R19).
 */
describe('visibleFolderIds', () => {
  const folder = (
    id: string,
    parentId: string | null,
    clientVisible = true,
    deletedAt: Date | null = null,
  ): FolderVisibilityNode => ({ id, parentId, clientVisible, deletedAt });

  const sorted = (ids: Set<string>) => [...ids].sort();

  it('[DOC-R19] una carpeta raíz visible y sus hijas visibles están en la rama visible', () => {
    const result = visibleFolderIds([folder('root', null), folder('child', 'root'), folder('grandchild', 'child')]);

    expect(sorted(result)).toEqual(['child', 'grandchild', 'root']);
  });

  it('[DOC-R19] una carpeta raíz oculta esconde todo su subárbol', () => {
    const result = visibleFolderIds([
      folder('hidden', null, false),
      folder('child', 'hidden'),
      folder('grandchild', 'child'),
      folder('other', null),
    ]);

    expect(sorted(result)).toEqual(['other']);
  });

  it('[DOC-R19] una carpeta visible dentro de una carpeta oculta sigue oculta, aunque la oculta esté en el medio', () => {
    const result = visibleFolderIds([
      folder('root', null),
      folder('hidden', 'root', false),
      folder('visibleUnderHidden', 'hidden'),
      folder('deep', 'visibleUnderHidden'),
    ]);

    expect(sorted(result)).toEqual(['root']);
  });

  it('[DOC-R19] una carpeta borrada no está en la rama visible y esconde a sus hijas', () => {
    const result = visibleFolderIds([
      folder('deleted', null, true, new Date('2026-12-01T12:00:00Z')),
      folder('child', 'deleted'),
      folder('other', null),
    ]);

    expect(sorted(result)).toEqual(['other']);
  });

  it('[DOC-R19] una carpeta cuyo padre no está en la lista queda fuera de la rama visible', () => {
    const result = visibleFolderIds([folder('orphan', 'missing'), folder('orphanChild', 'orphan'), folder('ok', null)]);

    expect(sorted(result)).toEqual(['ok']);
  });

  it('[DOC-R19] un ciclo entre carpetas no cuelga y deja fuera a todas las del ciclo', () => {
    const result = visibleFolderIds([folder('a', 'b'), folder('b', 'a'), folder('c', 'a'), folder('self', 'self')]);

    expect(sorted(result)).toEqual([]);
  });

  it('[DOC-R19] una cadena muy profunda se resuelve sin desbordar la pila', () => {
    const chain = [folder('f0', null)];
    for (let i = 1; i < 20000; i++) chain.push(folder(`f${i}`, `f${i - 1}`));

    const result = visibleFolderIds(chain.reverse());

    expect(result.size).toBe(20000);
  });
});
