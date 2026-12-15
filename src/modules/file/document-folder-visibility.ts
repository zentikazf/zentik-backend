/**
 * documentos-carpetas — rama visible del portal (DOC-R19).
 *
 * Una carpeta está en la rama visible cuando no está borrada, está marcada visible y su padre
 * también está en la rama visible; una carpeta raíz solo necesita su propia marca. Una carpeta
 * oculta esconde todo lo que tiene adentro, aunque sus hijas estén marcadas visibles.
 *
 * Falla cerrado: una carpeta cuyo padre no está en la lista (borrado, de otro árbol o
 * inexistente) o que forma parte de un ciclo queda fuera de la rama visible.
 */
export interface FolderVisibilityNode {
  id: string;
  parentId: string | null;
  clientVisible: boolean;
  deletedAt?: Date | null;
}

export function visibleFolderIds(folders: readonly FolderVisibilityNode[]): Set<string> {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const resolved = new Map<string, boolean>();

  for (const folder of folders) {
    // Sube hacia la raíz de forma iterativa (sin recursión) hasta encontrar una respuesta:
    // una carpeta ya resuelta, una que corta la rama, la raíz, un padre ausente o un ciclo.
    const chain: string[] = [];
    const seen = new Set<string>();
    let current: FolderVisibilityNode | undefined = folder;
    let visible = false;

    while (current) {
      const known = resolved.get(current.id);
      if (known !== undefined) {
        visible = known;
        break;
      }
      if (seen.has(current.id)) break; // ciclo
      seen.add(current.id);
      chain.push(current.id);
      if (current.deletedAt || !current.clientVisible) break;
      if (current.parentId === null) {
        visible = true;
        break;
      }
      current = byId.get(current.parentId); // padre ausente → sale del while con visible = false
    }

    for (const id of chain) resolved.set(id, visible);
  }

  return new Set([...resolved].filter(([, visible]) => visible).map(([id]) => id));
}
